import type { MockRule } from './types';

export type PathToken =
  | { kind: 'prop'; key: string }
  | { kind: 'index'; index: number }
  | { kind: 'wildcard' };

export const MAX_MOCK_DELAY_MS = 30_000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_REGEX_PATTERN_LEN = 256;
const NESTED_QUANTIFIER_RE =
  /(?:\([^)]*[+*][^)]*\)\s*(?:[+*?]|\{\d+,?\d*\})|(?:[+*]|\{\d+,?\d*\})\s*\)\s*(?:[+*]|\{\d+,?\d*\}))/;

export interface ApplyMockResult {
  patchedData: unknown;
  appliedRuleIds: string[];
  delayMs: number;
  statusOverride?: number;
  dataModified: boolean;
}

/**
 * Parses a JSONPath subset:
 *   $.data.items[0].salary
 *   $.data.items[*].salary
 *   $['x-key'][2].name
 */
export function parseJsonPath(path: string): PathToken[] {
  const trimmed = path.trim();
  if (!trimmed.startsWith('$')) {
    throw new Error(`JSONPath 必须以 $ 开头: ${path}`);
  }

  const tokens: PathToken[] = [];
  let i = 1;

  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (ch === '.') {
      i++;
      const start = i;
      while (i < trimmed.length && trimmed[i] !== '.' && trimmed[i] !== '[') {
        i++;
      }
      const key = trimmed.slice(start, i);
      if (!key) {
        throw new Error(`无效的 JSONPath 属性段: ${path}`);
      }
      tokens.push({ kind: 'prop', key });
      continue;
    }

    if (ch === '[') {
      const closeIdx = trimmed.indexOf(']', i + 1);
      if (closeIdx === -1) {
        throw new Error(`JSONPath 缺少右括号 ]: ${path}`);
      }
      const inner = trimmed.slice(i + 1, closeIdx).trim();
      if (inner === '*') {
        tokens.push({ kind: 'wildcard' });
      } else if (/^\d+$/.test(inner)) {
        tokens.push({ kind: 'index', index: Number(inner) });
      } else if (
        (inner.startsWith("'") && inner.endsWith("'")) ||
        (inner.startsWith('"') && inner.endsWith('"'))
      ) {
        const unquoted = inner
          .slice(1, -1)
          .replace(/\\'/g, "'")
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, '\\');
        tokens.push({ kind: 'prop', key: unquoted });
      } else {
        throw new Error(`不支持的 JSONPath 索引 [${inner}]`);
      }
      i = closeIdx + 1;
      continue;
    }

    throw new Error(`无法解析的 JSONPath 字符 '${ch}' in ${path}`);
  }

  return tokens;
}

export function parseMockValue(valueJson: string): unknown {
  const trimmed = valueJson.trim();
  if (trimmed === '') return '';
  try {
    return JSON.parse(trimmed);
  } catch {
    return valueJson;
  }
}

export function applySinglePatch(
  data: unknown,
  jsonPath: string,
  replacementValue: unknown,
): { nextData: unknown; modified: boolean } {
  const tokens = parseJsonPath(jsonPath);
  if (tokens.length === 0) {
    return { nextData: replacementValue, modified: true };
  }

  function patchAt(
    node: unknown,
    depth: number,
  ): { value: unknown; changed: boolean } {
    if (depth === tokens.length) {
      return { value: replacementValue, changed: true };
    }

    const token = tokens[depth];
    if (!token) return { value: node, changed: false };

    if (token.kind === 'wildcard') {
      if (!Array.isArray(node)) return { value: node, changed: false };
      let anyChanged = false;
      const nextArr = node.map((item) => {
        const res = patchAt(item, depth + 1);
        if (res.changed) anyChanged = true;
        return res.value;
      });
      return { value: anyChanged ? nextArr : node, changed: anyChanged };
    }

    if (token.kind === 'index') {
      if (!Array.isArray(node) || token.index < 0 || token.index >= node.length) {
        return { value: node, changed: false };
      }
      const res = patchAt(node[token.index], depth + 1);
      if (!res.changed) return { value: node, changed: false };
      const nextArr = [...node];
      nextArr[token.index] = res.value;
      return { value: nextArr, changed: true };
    }

    if (node === null || typeof node !== 'object' || Array.isArray(node)) {
      return { value: node, changed: false };
    }
    if (FORBIDDEN_KEYS.has(token.key)) {
      return { value: node, changed: false };
    }
    const obj = node as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(obj, token.key)) {
      return { value: node, changed: false };
    }
    const res = patchAt(obj[token.key], depth + 1);
    if (!res.changed) return { value: node, changed: false };
    return {
      value: {
        ...obj,
        [token.key]: res.value,
      },
      changed: true,
    };
  }

  const result = patchAt(data, 0);
  return { nextData: result.value, modified: result.changed };
}

function isSafeRegexPattern(pattern: string): boolean {
  if (pattern.length > MAX_REGEX_PATTERN_LEN) return false;
  if (NESTED_QUANTIFIER_RE.test(pattern)) return false;
  return true;
}

export function matchesUrlPattern(url: string, pattern: string): boolean {
  const cleanPattern = pattern.trim();
  if (!cleanPattern) return false;

  if (cleanPattern.startsWith('/') && cleanPattern.endsWith('/') && cleanPattern.length > 2) {
    const body = cleanPattern.slice(1, -1);
    if (!isSafeRegexPattern(body)) {
      return url.includes(cleanPattern);
    }
    try {
      const regex = new RegExp(body);
      return regex.test(url);
    } catch {
      return url.includes(cleanPattern);
    }
  }

  return url.includes(cleanPattern);
}

/**
 * A rule's `scopeOrigin` is the site (page origin) the rule was created on.
 * It is compared with the page that issues the request, not with the request
 * URL, because most sites call APIs on another host (www.x.com -> api.x.com).
 */
function ruleVisibleToPage(rule: MockRule, pageOrigin?: string): boolean {
  if (!rule.enabled) return false;
  const scope = rule.scopeOrigin?.trim();
  if (!scope) return true;
  return scope === pageOrigin;
}

/** `operationName` may be a batch label such as "A, B (+2)". */
function operationMatches(rule: MockRule, operationName?: string): boolean {
  const wanted = rule.operationName?.trim();
  if (!wanted) return true;
  if (!operationName) return false;
  return operationName
    .replace(/\s*\(\+\d+\)$/, '')
    .split(',')
    .some((name) => name.trim() === wanted);
}

function ruleMatchesRequest(
  rule: MockRule,
  url: string,
  upperMethod: string,
  pageOrigin?: string,
  operationName?: string,
): boolean {
  if (!ruleVisibleToPage(rule, pageOrigin)) return false;
  if (!operationMatches(rule, operationName)) return false;
  if (rule.method && rule.method.trim() !== '' && rule.method.toUpperCase() !== upperMethod) {
    return false;
  }
  return matchesUrlPattern(url, rule.urlPattern);
}

export function isWholeBodyRule(rule: Pick<MockRule, 'jsonPath'>): boolean {
  return rule.jsonPath.trim() === '$';
}

/** Rules a given page is allowed to see. Never hand other sites' rules to a page. */
export function filterRulesForPage(rules: MockRule[], pageOrigin: string): MockRule[] {
  return rules.filter((rule) => ruleVisibleToPage(rule, pageOrigin));
}

/** A whole-body rule that answers the request locally, skipping the real network call. */
export function findBypassRule(
  url: string,
  method: string,
  rules: MockRule[],
  pageOrigin?: string,
  operationName?: string,
): MockRule | undefined {
  const upperMethod = method.toUpperCase();
  return rules.find(
    (rule) =>
      rule.bypassNetwork === true &&
      isWholeBodyRule(rule) &&
      ruleMatchesRequest(rule, url, upperMethod, pageOrigin, operationName),
  );
}

export function hasCandidateMock(
  url: string,
  method: string,
  rules: MockRule[],
  pageOrigin?: string,
  operationName?: string,
): boolean {
  const upperMethod = method.toUpperCase();
  return rules.some((rule) => ruleMatchesRequest(rule, url, upperMethod, pageOrigin, operationName));
}

export function getMatchingDelayMs(
  url: string,
  method: string,
  rules: MockRule[],
  pageOrigin?: string,
  operationName?: string,
): number {
  const upperMethod = method.toUpperCase();
  let delayMs = 0;
  for (const rule of rules) {
    if (!ruleMatchesRequest(rule, url, upperMethod, pageOrigin, operationName)) continue;
    if (typeof rule.delayMs === 'number' && Number.isFinite(rule.delayMs) && rule.delayMs > 0) {
      delayMs = Math.min(MAX_MOCK_DELAY_MS, Math.max(delayMs, Math.round(rule.delayMs)));
    }
  }
  return delayMs;
}

export function applyMockRules(
  url: string,
  method: string,
  data: unknown,
  rules: MockRule[],
  pageOrigin?: string,
  operationName?: string,
): ApplyMockResult {
  let current = data;
  const appliedSet = new Set<string>();
  const upperMethod = method.toUpperCase();
  let delayMs = 0;
  let statusOverride: number | undefined;
  let dataModified = false;

  // Whole-body replacements go first so field patches can refine them.
  const ordered = [
    ...rules.filter((r) => isWholeBodyRule(r)),
    ...rules.filter((r) => !isWholeBodyRule(r)),
  ];

  for (const rule of ordered) {
    if (!ruleMatchesRequest(rule, url, upperMethod, pageOrigin, operationName)) continue;

    if (typeof rule.delayMs === 'number' && Number.isFinite(rule.delayMs) && rule.delayMs > 0) {
      delayMs = Math.min(MAX_MOCK_DELAY_MS, Math.max(delayMs, Math.round(rule.delayMs)));
      appliedSet.add(rule.id);
    }

    if (
      typeof rule.statusOverride === 'number' &&
      Number.isFinite(rule.statusOverride) &&
      rule.statusOverride >= 200 &&
      rule.statusOverride <= 599
    ) {
      statusOverride = Math.round(rule.statusOverride);
      appliedSet.add(rule.id);
    }

    if (rule.jsonPath && rule.jsonPath.trim() !== '') {
      try {
        const replacement = parseMockValue(rule.valueJson);
        const { nextData, modified } = applySinglePatch(current, rule.jsonPath, replacement);
        if (modified) {
          current = nextData;
          dataModified = true;
          appliedSet.add(rule.id);
        }
      } catch {
        // Ignore malformed user JSONPath safely
      }
    }
  }

  return {
    patchedData: current,
    appliedRuleIds: Array.from(appliedSet),
    delayMs,
    statusOverride,
    dataModified,
  };
}

/**
 * `$.data.list[0].name` -> [{key:'data'}, {key:'list', index:'[0]'}, {key:'name'}]:
 * one segment per object key, with array indexes attached to the key before them.
 * Shared by every place that shows a path to people.
 */
export function splitJsonPath(path: string): Array<{ key: string; index: string }> {
  try {
    const out: Array<{ key: string; index: string }> = [];
    for (const t of parseJsonPath(path)) {
      if (t.kind === 'prop') {
        out.push({ key: t.key, index: '' });
        continue;
      }
      const suffix = t.kind === 'index' ? `[${t.index}]` : '[*]';
      const last = out[out.length - 1];
      if (last) last.index += suffix;
      else out.push({ key: '', index: suffix });
    }
    return out;
  } catch {
    return [{ key: path, index: '' }];
  }
}
