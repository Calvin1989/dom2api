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

  // 3. Well-known window hydration globals
  const globalKeys = [
    '__INITIAL_STATE__',
    '__NUXT__',
    '__APOLLO_STATE__',
    '__PRELOADED_STATE__',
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

  return results;
}
