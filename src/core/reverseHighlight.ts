import {
  extractDateWindows,
  extractNumericCandidates,
  isGenericValue,
  normalizeText,
  normalizeUrlForMatch,
  parseBackendTimestamp,
} from './normalizer';
import { OVERLAY_ROOT_ID, type JsonLeafEntry } from './types';

export interface DomHighlightMatch {
  element: Element;
  jsonPath: string;
  rawValue: string | number | boolean;
  textPreview: string;
}

const MAYBE_DATE_RE =
  /\d|yesterday|today|last\s+(?:week|month|year)|刚刚|昨天|前天|今天|上周|上个月|去年/i;

export function findMatchingDomNodes(
  root: Document | Element,
  leaves: JsonLeafEntry[],
  maxMatches = 120,
  nowMs = Date.now(),
): DomHighlightMatch[] {
  const exactLookup = new Map<string, JsonLeafEntry>();
  const numericLookup = new Map<number, JsonLeafEntry>();
  const numericLeaves: JsonLeafEntry[] = [];
  const urlLookup = new Map<string, JsonLeafEntry>();
  const timestampLeaves: JsonLeafEntry[] = [];

  for (const leaf of leaves) {
    if (!isGenericValue(leaf.normalizedValue) && leaf.normalizedValue.length >= 2) {
      if (!exactLookup.has(leaf.normalizedValue)) {
        exactLookup.set(leaf.normalizedValue, leaf);
      }
    }
    if (leaf.numericValue !== null && !isGenericValue(leaf.normalizedValue)) {
      const key = Math.round(leaf.numericValue * 10000) / 10000;
      if (!numericLookup.has(key)) {
        numericLookup.set(key, leaf);
      }
      numericLeaves.push(leaf);
    }
    if (leaf.timestampMs !== null) {
      timestampLeaves.push(leaf);
    }
    if (leaf.urlClean && !urlLookup.has(leaf.urlClean)) {
      urlLookup.set(leaf.urlClean, leaf);
    }
    if (leaf.urlPathname && leaf.urlPathname !== '/' && !urlLookup.has(leaf.urlPathname)) {
      urlLookup.set(leaf.urlPathname, leaf);
    }
  }

  if (
    exactLookup.size === 0 &&
    numericLookup.size === 0 &&
    urlLookup.size === 0 &&
    timestampLeaves.length === 0
  ) {
    return [];
  }

  const isDocument = (root as Node).nodeType === 9;
  const doc = isDocument ? (root as Document) : root.ownerDocument;
  const startNode = isDocument ? (root as Document).body : root;
  if (!startNode || !doc) return [];

  const results: DomHighlightMatch[] = [];
  const seenElements = new Set<Element>();
  const fallbackMatchCache = new Map<string, JsonLeafEntry | null>();

  function walkRoot(rootNode: Node, ownerDoc: Document): void {
    const walker = ownerDoc.createTreeWalker(rootNode, NodeFilter.SHOW_ELEMENT);
    let current = walker.nextNode();

    while (current && results.length < maxMatches) {
      const el = current as Element;
      const tag = el.tagName;

      if (
        el.id === OVERLAY_ROOT_ID ||
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'NOSCRIPT' ||
        tag === 'SVG' ||
        tag === 'PATH'
      ) {
        current = walker.nextNode();
        continue;
      }

      if (!seenElements.has(el)) {
        let directText = '';
        for (const child of el.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) {
            directText += child.textContent ?? '';
          }
        }
        const rawTextBase =
          el.childElementCount === 0
            ? el.textContent ||
              (el.shadowRoot && el.shadowRoot.childElementCount === 0
                ? el.shadowRoot.textContent || ''
                : '')
            : directText;
        const rawDisplay = rawTextBase.replace(/\s+/g, ' ').trim();
        const normFull = normalizeText(rawDisplay);

        let matchedLeaf: JsonLeafEntry | undefined;
        let preview = '';

        const dtAttr =
          tag === 'TIME' || tag === 'RELATIVE-TIME' || tag === 'LOCAL-TIME'
            ? el.getAttribute('datetime')?.trim()
            : undefined;

        if (dtAttr && timestampLeaves.length > 0) {
          const dtMs = parseBackendTimestamp(dtAttr);
          if (dtMs !== null) {
            matchedLeaf = timestampLeaves.find(
              (leaf) => leaf.timestampMs !== null && Math.abs(leaf.timestampMs - dtMs) <= 60_000,
            );
            if (matchedLeaf) {
              preview = rawDisplay || dtAttr;
            }
          }
        }

        if (!matchedLeaf && normFull && exactLookup.has(normFull)) {
          matchedLeaf = exactLookup.get(normFull);
          preview = rawDisplay;
        } else if (!matchedLeaf && tag === 'IMG') {
          const src = (el as HTMLImageElement).currentSrc || el.getAttribute('src') || '';
          const urlInfo = normalizeUrlForMatch(src);
          if (urlInfo) {
            matchedLeaf = urlLookup.get(urlInfo.fullClean) ?? urlLookup.get(urlInfo.pathname);
            preview = src;
          }
        } else if (!matchedLeaf && tag === 'A') {
          const href = el.getAttribute('href') || '';
          const urlInfo = normalizeUrlForMatch(href);
          if (urlInfo) {
            matchedLeaf = urlLookup.get(urlInfo.fullClean) ?? urlLookup.get(urlInfo.pathname);
            preview = href;
          }
        }

        // Fallback: normalized numbers/currency/percentages & date/relative-time on compact leaf text
        if (!matchedLeaf && normFull && normFull.length <= 80 && el.childElementCount === 0) {
          if (fallbackMatchCache.has(rawDisplay)) {
            const cached = fallbackMatchCache.get(rawDisplay);
            if (cached) {
              matchedLeaf = cached;
              preview = rawDisplay;
            }
          } else {
            let computedHit: JsonLeafEntry | undefined;

            if (numericLookup.size > 0 && /\d/.test(rawDisplay)) {
              const candidates = extractNumericCandidates(rawDisplay);
              for (const cand of candidates) {
                if (
                  cand.kind === 'exact-num' &&
                  Math.abs(cand.value) <= 10 &&
                  !/[¥$€£,.]/.test(rawDisplay)
                ) {
                  continue;
                }
                const key = Math.round(cand.value * 10000) / 10000;
                let hit = numericLookup.get(key);
                if (
                  !hit &&
                  cand.kind === 'scaled' &&
                  cand.rangeMin !== undefined &&
                  cand.rangeMax !== undefined
                ) {
                  hit = numericLeaves.find(
                    (leaf) =>
                      leaf.numericValue !== null &&
                      leaf.numericValue >= cand.rangeMin! &&
                      leaf.numericValue <= cand.rangeMax!,
                  );
                }
                if (hit) {
                  computedHit = hit;
                  break;
                }
              }
            }

            if (!computedHit && timestampLeaves.length > 0 && MAYBE_DATE_RE.test(rawDisplay)) {
              const windows = extractDateWindows(rawDisplay, nowMs);
              if (windows.length > 0) {
                for (const leaf of timestampLeaves) {
                  if (leaf.timestampMs === null) continue;
                  const hit = windows.some(
                    (win) => leaf.timestampMs! >= win.startMs && leaf.timestampMs! <= win.endMs,
                  );
                  if (hit) {
                    computedHit = leaf;
                    break;
                  }
                }
              }
            }

            fallbackMatchCache.set(rawDisplay, computedHit ?? null);
            if (computedHit) {
              matchedLeaf = computedHit;
              preview = rawDisplay;
            }
          }
        }

        if (matchedLeaf) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            seenElements.add(el);
            results.push({
              element: el,
              jsonPath: matchedLeaf.path,
              rawValue: matchedLeaf.rawValue,
              textPreview: preview.slice(0, 40),
            });
          }
        }
      }

      if (el.shadowRoot && results.length < maxMatches) {
        walkRoot(el.shadowRoot, ownerDoc);
      }

      if (tag === 'IFRAME' && results.length < maxMatches) {
        try {
          const childDoc = (el as HTMLIFrameElement).contentDocument;
          if (childDoc?.body) {
            walkRoot(childDoc.body, childDoc);
          }
        } catch {
          // Cross-origin iframe: skip safely
        }
      }

      current = walker.nextNode();
    }
  }

  walkRoot(startNode, doc);

  return results;
}

/** `$.data.list[2].salary` -> `$.data.list[*].salary` */
export function toFieldPattern(jsonPath: string): string {
  return jsonPath.replace(/\[\d+\]/g, '[*]');
}

/** Leaves of the same field across every array item (e.g. the whole "salary" column). */
export function filterLeavesByField(leaves: JsonLeafEntry[], jsonPath: string): JsonLeafEntry[] {
  const pattern = toFieldPattern(jsonPath);
  return leaves.filter((leaf) => toFieldPattern(leaf.path) === pattern);
}
