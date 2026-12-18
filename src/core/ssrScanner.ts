export interface SsrPayloadItem {
  sourceName: string;
  data: unknown;
}

const MAX_SERIALIZED_BYTES = 1.5 * 1024 * 1024;

function isDomOrWindow(value: unknown, win: Window): boolean {
  if (!value || typeof value !== 'object') return false;
  if (value === win) return true;
  if (typeof Node !== 'undefined' && value instanceof Node) return true;
  if (typeof Window !== 'undefined' && value instanceof Window) return true;
  return false;
}

/**
 * Clones arbitrary JS values into pure structured-cloneable JSON objects/arrays,
 * stripping functions, DOM nodes, Window refs, and circular references safely.
 */
export function safeClonePlainJson(
  value: unknown,
  maxDepth = 12,
  maxNodes = 8000,
): unknown {
  const seen = new WeakSet<object>();
  let nodeCount = 0;

  function clone(val: unknown, depth: number): unknown {
    if (nodeCount >= maxNodes || depth > maxDepth) return undefined;
    if (val === null) return null;

    const t = typeof val;
    if (t === 'string' || t === 'boolean') return val;
    if (t === 'number') return Number.isFinite(val) ? val : null;
    if (t === 'undefined' || t === 'function' || t === 'symbol' || t === 'bigint') {
      return undefined;
    }

    if (typeof val !== 'object') return undefined;
    const obj = val as object;

    if (seen.has(obj)) return undefined;
    if (typeof Node !== 'undefined' && val instanceof Node) return undefined;
    if (typeof Window !== 'undefined' && val instanceof Window) return undefined;
    if (val instanceof Date) return val.toISOString();
    if (val instanceof RegExp || val instanceof Error) return undefined;

    seen.add(obj);
    nodeCount++;

    if (Array.isArray(val)) {
      const outArr: unknown[] = [];
      for (let i = 0; i < val.length; i++) {
        if (nodeCount >= maxNodes) break;
        const item = clone(val[i], depth + 1);
        outArr.push(item === undefined ? null : item);
      }
      return outArr;
    }

    // Handle Map/Set gracefully if present in hydration state
    if (val instanceof Map || val instanceof Set) return undefined;

    const outObj: Record<string, unknown> = {};
    let keys: string[];
    try {
      keys = Object.keys(val);
    } catch {
      return undefined;
    }

    for (const key of keys) {
      if (nodeCount >= maxNodes) break;
      try {
        const rawChild = (val as Record<string, unknown>)[key];
        const cloned = clone(rawChild, depth + 1);
        if (cloned !== undefined) {
          outObj[key] = cloned;
        }
      } catch {
        // Ignore getter errors on host objects
      }
    }

    return outObj;
  }

  return clone(value, 0);
}

function isNonEmptyContainer(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  if (Array.isArray(data)) return data.length > 0;
  return Object.keys(data).length > 0;
}

function fitsSizeLimit(data: unknown): boolean {
  try {
    const str = JSON.stringify(data);
    return Boolean(str) && str.length <= MAX_SERIALIZED_BYTES;
  } catch {
    return false;
  }
}

function extractNextFlightPayload(win: Window): Record<string, unknown> | null {
  try {
    const raw = (win as unknown as Record<string, unknown>).__next_f;
    if (!Array.isArray(raw) || raw.length === 0) return null;

    const out: Record<string, unknown> = {};
    let totalChars = 0;
    const maxEntries = 120;

    for (let i = 0; i < raw.length && i < maxEntries; i++) {
      const entry = raw[i];
      if (!Array.isArray(entry) || typeof entry[1] !== 'string') continue;
      const lines = entry[1].split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        const match = trimmed.match(/^([0-9a-fA-F]+):(\{[\s\S]*\}|\[[\s\S]*\])$/);
        if (!match?.[1] || !match[2]) continue;
        totalChars += match[2].length;
        if (totalChars > MAX_SERIALIZED_BYTES) break;
        try {
          const parsed: unknown = JSON.parse(match[2]);
          const cleaned = safeClonePlainJson(parsed);
          if (isNonEmptyContainer(cleaned)) {
            out[match[1]] = cleaned;
          }
        } catch {
          // Ignore non-JSON flight chunks (e.g. module refs / React trees)
        }
      }
      if (totalChars > MAX_SERIALIZED_BYTES) break;
    }

    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function scanSsrPayloads(win: Window, doc: Document): SsrPayloadItem[] {
  const results: SsrPayloadItem[] = [];

  // 1. Well-known SSR JSON <script> tags
  const scriptById: Array<{ selector: string; sourceName: string }> = [
    { selector: 'script#__NEXT_DATA__', sourceName: 'script#__NEXT_DATA__' },
    { selector: 'script#__NUXT_DATA__', sourceName: 'script#__NUXT_DATA__' },
    { selector: 'script#js-initialData', sourceName: 'script#js-initialData' },
  ];

  for (const item of scriptById) {
    try {
      const el = doc.querySelector(item.selector);
      const raw = el?.textContent?.trim();
      if (!raw || raw.length > MAX_SERIALIZED_BYTES) continue;
      const parsed: unknown = JSON.parse(raw);
      if (isNonEmptyContainer(parsed)) {
        results.push({ sourceName: item.sourceName, data: parsed });
      }
    } catch {
      // Ignore malformed JSON script
    }
  }

  // 2. JSON-LD structured data blocks
  try {
    const ldScripts = doc.querySelectorAll('script[type="application/ld+json"]');
    ldScripts.forEach((el, idx) => {
      try {
        const raw = el.textContent?.trim();
        if (!raw || raw.length > MAX_SERIALIZED_BYTES) return;
        const parsed: unknown = JSON.parse(raw);
        if (isNonEmptyContainer(parsed)) {
          results.push({ sourceName: `script[ld+json]#${idx}`, data: parsed });
        }
      } catch {
        // Ignore malformed ld+json
      }
    });
  } catch {
    // Ignore querySelectorAll issues
  }

  // 2b. Embedded React app / partial JSON blocks (e.g. GitHub react-app.embeddedData)
  try {
    const embeddedScripts = doc.querySelectorAll(
      'script[type="application/json"][data-target$=".embeddedData"]',
    );
    const targetCounts = new Map<string, number>();
    let scanned = 0;
    for (const el of embeddedScripts) {
      if (scanned >= 12) break;
      scanned++;
      try {
        const raw = el.textContent?.trim();
        if (!raw || raw.length < 20 || raw.length > MAX_SERIALIZED_BYTES) continue;
        const parsed: unknown = JSON.parse(raw);
        if (!isNonEmptyContainer(parsed)) continue;
        const target = el.getAttribute('data-target') || 'embeddedData';
        const seenIdx = targetCounts.get(target) ?? 0;
        targetCounts.set(target, seenIdx + 1);
        const sourceName =
          seenIdx === 0
            ? `script[data-target="${target}"]`
            : `script[data-target="${target}"]#${seenIdx}`;
        results.push({ sourceName, data: parsed });
      } catch {
        // Ignore malformed embedded JSON script
      }
    }
  } catch {
    // Ignore querySelectorAll issues
  }

  // 3. Well-known window hydration globals
  const globalKeys = [
    '__INITIAL_STATE__',
    '__NUXT__',
    '__APOLLO_STATE__',
    '__PRELOADED_STATE__',
    '__remixContext',
    '__reactRouterContext',
    '__pinia',
  ];

  const winRecord = win as unknown as Record<string, unknown>;
  for (const key of globalKeys) {
    try {
      const rawVal = winRecord[key];
      if (!rawVal || typeof rawVal !== 'object' || isDomOrWindow(rawVal, win)) {
        continue;
      }
      const cleaned = safeClonePlainJson(rawVal);
      if (isNonEmptyContainer(cleaned) && fitsSizeLimit(cleaned)) {
        results.push({ sourceName: `window.${key}`, data: cleaned });
      }
    } catch {
      // Ignore getter errors on restricted globals
    }
  }

  // 4. Next.js App Router RSC Flight stream (self.__next_f)
  const nextFlight = extractNextFlightPayload(win);
  if (nextFlight && fitsSizeLimit(nextFlight)) {
    results.push({ sourceName: 'window.__next_f', data: nextFlight });
  }

  return results;
}
