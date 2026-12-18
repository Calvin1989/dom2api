import { isWholeBodyRule, parseMockValue } from './mockEngine';
import type { MockRule } from './types';

export type MockExportFormat = 'msw' | 'playwright';

const MAX_REGEX_PATTERN_LEN = 256;
const NESTED_QUANTIFIER_RE =
  /(?:\([^)]*[+*][^)]*\)\s*(?:[+*?]|\{\d+,?\d*\})|(?:[+*]|\{\d+,?\d*\})\s*\)\s*(?:[+*]|\{\d+,?\d*\}))/;

const MSW_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

function escapeRegexLiteralBody(raw: string): string {
  let out = '';
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      out += ch;
      escaped = true;
      continue;
    }
    if (ch === '/') {
      out += '\\/';
      continue;
    }
    out += ch;
  }
  return out || '.*';
}

export function urlPatternToMatcher(pattern: string): string {
  const clean = pattern.trim();
  if (!clean) return '/.*/';

  if (clean.startsWith('/') && clean.endsWith('/') && clean.length > 2) {
    const body = clean.slice(1, -1);
    if (body.length <= MAX_REGEX_PATTERN_LEN && !NESTED_QUANTIFIER_RE.test(body)) {
      try {
        new RegExp(body);
        return `/${escapeRegexLiteralBody(body)}/`;
      } catch {
        // Fall through to literal substring escaping
      }
    }
  }

  const literal = clean.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  return `/${literal}/`;
}

function formatMethodForMsw(method?: string): string {
  const upper = method?.trim().toUpperCase() ?? '';
  return MSW_METHODS.has(upper) ? upper.toLowerCase() : 'all';
}

function indentMultiline(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line, idx) => (idx === 0 ? line : `${pad}${line}`))
    .join('\n');
}

function formatJsonLiteral(value: unknown, indentSpaces: number): string {
  const json = JSON.stringify(value, null, 2);
  return indentMultiline(json ?? 'null', indentSpaces);
}

type RuleKind = 'whole-bypass' | 'whole-upstream' | 'field-patch' | 'network-only';

function classifyRule(rule: MockRule): RuleKind {
  if (isWholeBodyRule(rule)) {
    return rule.bypassNetwork ? 'whole-bypass' : 'whole-upstream';
  }
  if (rule.jsonPath.trim() !== '') {
    return 'field-patch';
  }
  return 'network-only';
}

function hasFieldPatchRules(rules: MockRule[]): boolean {
  return rules.some((rule) => classifyRule(rule) === 'field-patch');
}

function describeRuleComment(rule: MockRule, idx: number): string {
  const method = rule.method?.trim().toUpperCase() || 'ALL';
  const cleanUrl = rule.urlPattern.replace(/[\r\n]+/g, ' ').trim() || '*';
  const parts = [`// Rule ${idx + 1}: ${method} ${cleanUrl}`];
  if (rule.operationName?.trim()) {
    parts.push(`(op: ${rule.operationName.replace(/[\r\n]+/g, ' ').trim()})`);
  }
  if (!rule.enabled) {
    parts.push('[disabled in DOM2API]');
  }
  return parts.join(' ');
}

const PATCH_HELPER_TS = `const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

type PathToken =
  | { kind: 'prop'; key: string }
  | { kind: 'index'; index: number }
  | { kind: 'wildcard' };

function parseJsonPath(path: string): PathToken[] {
  const trimmed = path.trim();
  const tokens: PathToken[] = [];
  let i = trimmed.startsWith('$') ? 1 : 0;
  while (i < trimmed.length) {
    if (trimmed[i] === '.') {
      i++;
      const start = i;
      while (i < trimmed.length && trimmed[i] !== '.' && trimmed[i] !== '[') i++;
      if (i > start) tokens.push({ kind: 'prop', key: trimmed.slice(start, i) });
    } else if (trimmed[i] === '[') {
      const close = trimmed.indexOf(']', i + 1);
      if (close === -1) break;
      const inner = trimmed.slice(i + 1, close).trim();
      if (inner === '*') {
        tokens.push({ kind: 'wildcard' });
      } else if (/^\\d+$/.test(inner)) {
        tokens.push({ kind: 'index', index: Number(inner) });
      } else if (
        (inner.startsWith("'") && inner.endsWith("'")) ||
        (inner.startsWith('"') && inner.endsWith('"'))
      ) {
        tokens.push({ kind: 'prop', key: inner.slice(1, -1) });
      }
      i = close + 1;
    } else {
      i++;
    }
  }
  return tokens;
}

function patchJsonPath(data: unknown, jsonPath: string, replacement: unknown): unknown {
  const tokens = parseJsonPath(jsonPath);
  if (tokens.length === 0) return replacement;
  const patchAt = (node: unknown, depth: number): unknown => {
    if (depth === tokens.length) return replacement;
    const token = tokens[depth];
    if (!token) return node;
    if (token.kind === 'wildcard') {
      return Array.isArray(node) ? node.map((item) => patchAt(item, depth + 1)) : node;
    }
    if (token.kind === 'index') {
      if (!Array.isArray(node) || token.index < 0 || token.index >= node.length) return node;
      const next = [...node];
      next[token.index] = patchAt(node[token.index], depth + 1);
      return next;
    }
    if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
    if (FORBIDDEN_KEYS.has(token.key) || !Object.prototype.hasOwnProperty.call(node, token.key)) {
      return node;
    }
    const obj = node as Record<string, unknown>;
    return { ...obj, [token.key]: patchAt(obj[token.key], depth + 1) };
  };
  return patchAt(data, 0);
}`;

function buildMswRuleBlock(rule: MockRule, idx: number): string {
  const kind = classifyRule(rule);
  const mswMethod = formatMethodForMsw(rule.method);
  const matcher = urlPatternToMatcher(rule.urlPattern);
  const lines: string[] = [
    `  ${describeRuleComment(rule, idx)}`,
    `  http.${mswMethod}(${matcher}, async ({ request }) => {`,
  ];

  const op = rule.operationName?.trim();
  if (op) {
    lines.push('    let matchedOp = false;');
    lines.push('    try {');
    lines.push('      const reqJson: unknown = await request.clone().json();');
    lines.push('      const ops = Array.isArray(reqJson) ? reqJson : [reqJson];');
    lines.push(
      `      matchedOp = ops.some((item) => Boolean(item && typeof item === 'object' && (item as Record<string, unknown>).operationName === ${JSON.stringify(op)}));`,
    );
    lines.push('    } catch {');
    lines.push('      matchedOp = false;');
    lines.push('    }');
    lines.push('    if (!matchedOp) return passthrough();');
  }

  if (rule.delayMs && rule.delayMs > 0) {
    lines.push(`    await delay(${Math.round(rule.delayMs)});`);
  }

  const hasStatus = typeof rule.statusOverride === 'number';
  const statusVal = rule.statusOverride;

  if (kind === 'whole-bypass') {
    const bodyLiteral = formatJsonLiteral(parseMockValue(rule.valueJson), 4);
    if (hasStatus) {
      lines.push(`    return HttpResponse.json(${bodyLiteral}, { status: ${statusVal} });`);
    } else {
      lines.push(`    return HttpResponse.json(${bodyLiteral});`);
    }
  } else if (kind === 'whole-upstream') {
    const bodyLiteral = formatJsonLiteral(parseMockValue(rule.valueJson), 4);
    lines.push('    const original = await fetch(bypass(request));');
    lines.push(
      `    return HttpResponse.json(${bodyLiteral}, { status: ${hasStatus ? statusVal : 'original.status'} });`,
    );
  } else if (kind === 'field-patch') {
    const valLiteral = formatJsonLiteral(parseMockValue(rule.valueJson), 4);
    lines.push('    const original = await fetch(bypass(request));');
    lines.push('    const data: unknown = await original.json();');
    lines.push(`    const patched = patchJsonPath(data, ${JSON.stringify(rule.jsonPath)}, ${valLiteral});`);
    lines.push(
      `    return HttpResponse.json(patched, { status: ${hasStatus ? statusVal : 'original.status'} });`,
    );
  } else if (hasStatus) {
    lines.push('    const original = await fetch(bypass(request));');
    lines.push(
      `    return new HttpResponse(original.body, { status: ${statusVal}, headers: original.headers });`,
    );
  } else {
    lines.push('    return passthrough();');
  }

  lines.push('  }),');
  return lines.join('\n');
}

/** Generate clean MSW v2 TypeScript request handlers from DOM2API Mock rules. */
export function generateMswHandlers(rules: MockRule[]): string {
  if (rules.length === 0) {
    return ["import { http } from 'msw';", '', 'export const handlers = [];'].join('\n');
  }

  const imports = ['http'];
  const needsResponse = rules.some((r) => {
    const kind = classifyRule(r);
    return kind !== 'network-only' || typeof r.statusOverride === 'number';
  });
  const needsDelay = rules.some((r) => Boolean(r.delayMs && r.delayMs > 0));
  const needsBypass = rules.some((r) => {
    const kind = classifyRule(r);
    return (
      kind === 'field-patch' ||
      kind === 'whole-upstream' ||
      (kind === 'network-only' && typeof r.statusOverride === 'number')
    );
  });
  const needsPassthrough = rules.some((r) => {
    const kind = classifyRule(r);
    return Boolean(r.operationName?.trim()) || (kind === 'network-only' && typeof r.statusOverride !== 'number');
  });

  if (needsResponse) imports.push('HttpResponse');
  if (needsDelay) imports.push('delay');
  if (needsBypass) imports.push('bypass');
  if (needsPassthrough) imports.push('passthrough');

  const sections: string[] = [`import { ${imports.join(', ')} } from 'msw';`];

  if (hasFieldPatchRules(rules)) {
    sections.push('', PATCH_HELPER_TS);
  }

  sections.push('', 'export const handlers = [');
  rules.forEach((rule, idx) => {
    sections.push(buildMswRuleBlock(rule, idx));
  });
  sections.push('];');

  return sections.join('\n');
}

function buildPlaywrightRuleBlock(rule: MockRule, idx: number): string {
  const kind = classifyRule(rule);
  const matcher = urlPatternToMatcher(rule.urlPattern);
  const lines: string[] = [
    `  ${describeRuleComment(rule, idx)}`,
    `  await page.route(${matcher}, async (route) => {`,
  ];

  const upperMethod = rule.method?.trim().toUpperCase();
  if (upperMethod) {
    lines.push(
      `    if (route.request().method().toUpperCase() !== ${JSON.stringify(upperMethod)}) return route.fallback();`,
    );
  }

  const op = rule.operationName?.trim();
  if (op) {
    lines.push('    let matchedOp = false;');
    lines.push('    try {');
    lines.push('      const reqJson: unknown = route.request().postDataJSON();');
    lines.push('      const ops = Array.isArray(reqJson) ? reqJson : [reqJson];');
    lines.push(
      `      matchedOp = ops.some((item) => Boolean(item && typeof item === 'object' && (item as Record<string, unknown>).operationName === ${JSON.stringify(op)}));`,
    );
    lines.push('    } catch {');
    lines.push('      matchedOp = false;');
    lines.push('    }');
    lines.push('    if (!matchedOp) return route.fallback();');
  }

  if (rule.delayMs && rule.delayMs > 0) {
    lines.push(`    await new Promise((resolve) => setTimeout(resolve, ${Math.round(rule.delayMs)}));`);
  }

  const hasStatus = typeof rule.statusOverride === 'number';
  const statusProp = hasStatus ? `, status: ${rule.statusOverride}` : '';

  if (kind === 'whole-bypass') {
    const bodyLiteral = formatJsonLiteral(parseMockValue(rule.valueJson), 6);
    lines.push('    await route.fulfill({');
    lines.push(`      status: ${rule.statusOverride ?? 200},`);
    lines.push("      contentType: 'application/json',");
    lines.push(`      body: JSON.stringify(${bodyLiteral}),`);
    lines.push('    });');
  } else if (kind === 'whole-upstream') {
    const bodyLiteral = formatJsonLiteral(parseMockValue(rule.valueJson), 6);
    lines.push('    const response = await route.fetch();');
    lines.push(`    await route.fulfill({ response${statusProp}, json: ${bodyLiteral} });`);
  } else if (kind === 'field-patch') {
    const valLiteral = formatJsonLiteral(parseMockValue(rule.valueJson), 4);
    lines.push('    const response = await route.fetch();');
    lines.push('    const data: unknown = await response.json();');
    lines.push(`    const patched = patchJsonPath(data, ${JSON.stringify(rule.jsonPath)}, ${valLiteral});`);
    lines.push(`    await route.fulfill({ response${statusProp}, json: patched });`);
  } else if (hasStatus) {
    lines.push('    const response = await route.fetch();');
    lines.push(`    await route.fulfill({ response, status: ${rule.statusOverride} });`);
  } else {
    lines.push('    await route.continue();');
  }

  lines.push('  });');
  return lines.join('\n');
}

/** Generate Playwright page.route() TypeScript mock helper from DOM2API Mock rules. */
export function generatePlaywrightRoutes(rules: MockRule[]): string {
  if (rules.length === 0) {
    return [
      "import type { Page } from '@playwright/test';",
      '',
      'export async function applyDom2ApiMocks(_page: Page): Promise<void> {}',
    ].join('\n');
  }

  const sections: string[] = ["import type { Page } from '@playwright/test';"];

  if (hasFieldPatchRules(rules)) {
    sections.push('', PATCH_HELPER_TS);
  }

  sections.push('', 'export async function applyDom2ApiMocks(page: Page): Promise<void> {');
  rules.forEach((rule, idx) => {
    sections.push(buildPlaywrightRuleBlock(rule, idx));
  });
  sections.push('}');

  return sections.join('\n');
}
