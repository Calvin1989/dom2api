import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  generateMswHandlers,
  generatePlaywrightRoutes,
  urlPatternToMatcher,
} from '../src/core/mockExport';
import type { MockRule } from '../src/core/types';

function makeRule(overrides: Partial<MockRule>): MockRule {
  return {
    id: 'rule-1',
    enabled: true,
    urlPattern: '/api/jobs',
    jsonPath: '$.data.list[*].salary',
    valueJson: '"99k"',
    createdAt: 1700000000000,
    ...overrides,
  };
}

function compileAndExtractPatchFn(tsSource: string): (data: unknown, path: string, val: unknown) => unknown {
  const { outputText, diagnostics } = ts.transpileModule(tsSource, {
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  });
  expect(diagnostics ?? []).toHaveLength(0);
  const helperOnly = outputText
    .replace(/^import[\s\S]*?;\s*/gm, '')
    .split(/export\s+const\s+handlers\s*=/)[0];
  const factory = new Function(`${helperOnly}; return patchJsonPath;`);
  return factory() as (data: unknown, path: string, val: unknown) => unknown;
}

describe('mockExport', () => {
  it('returns valid empty modules when rules array is empty', () => {
    const msw = generateMswHandlers([]);
    expect(msw).toBe("import { http } from 'msw';\n\nexport const handlers = [];");

    const pw = generatePlaywrightRoutes([]);
    expect(pw).toContain("import type { Page } from '@playwright/test';");
    expect(pw).toContain('export async function applyDom2ApiMocks(_page: Page): Promise<void> {}');
  });

  it('converts substrings and /regex/ patterns safely into JS regex matchers', () => {
    expect(urlPatternToMatcher('/api/v1/jobs?city=bj')).toBe('/\\/api\\/v1\\/jobs\\?city=bj/');
    expect(urlPatternToMatcher('/^https:\\/\\/api\\.example\\.com\\/v\\d+\\/jobs$/')).toBe(
      '/^https:\\/\\/api\\.example\\.com\\/v\\d+\\/jobs$/',
    );
    // ReDoS-prone nested quantifier falls back to literal matching
    expect(urlPatternToMatcher('/(a+)+/')).toBe('/\\/\\(a\\+\\)\\+\\//');
    expect(urlPatternToMatcher('   ')).toBe('/.*/');
  });

  it('generates MSW v2 & Playwright handlers for wildcard [*] field patches and executes patchJsonPath safely', () => {
    const rule = makeRule({
      method: 'GET',
      jsonPath: '$.data.list[*].salary',
      valueJson: '"99k"',
      statusOverride: 201,
    });

    const msw = generateMswHandlers([rule]);
    expect(msw).toContain("import { http, HttpResponse, bypass } from 'msw';");
    expect(msw).not.toContain('delay,');
    expect(msw).toContain('http.get(/\\/api\\/jobs/, async ({ request }) => {');
    expect(msw).toContain('const original = await fetch(bypass(request));');
    expect(msw).toContain('patchJsonPath(data, "$.data.list[*].salary", "99k")');
    expect(msw).toContain('{ status: 201 }');

    const pw = generatePlaywrightRoutes([rule]);
    expect(pw).toContain("import type { Page } from '@playwright/test';");
    expect(pw).toContain('await page.route(/\\/api\\/jobs/, async (route) => {');
    expect(pw).toContain("if (route.request().method().toUpperCase() !== \"GET\") return route.fallback();");
    expect(pw).toContain('await route.fulfill({ response, status: 201, json: patched });');

    // Execute generated patchJsonPath helper from TypeScript output
    const patchJsonPath = compileAndExtractPatchFn(msw);
    const input = {
      data: {
        list: [
          { title: 'A', salary: '15k' },
          { title: 'B', salary: '20k' },
        ],
        meta: { page: 1 },
      },
    };
    expect(patchJsonPath(input, '$.data.list[*].salary', '99k')).toEqual({
      data: {
        list: [
          { title: 'A', salary: '99k' },
          { title: 'B', salary: '99k' },
        ],
        meta: { page: 1 },
      },
    });
    expect(patchJsonPath(input, '$.data.list[0].title', 'Senior')).toEqual({
      data: {
        list: [
          { title: 'Senior', salary: '15k' },
          { title: 'B', salary: '20k' },
        ],
        meta: { page: 1 },
      },
    });
    // Prototype-pollution guard ignores __proto__/constructor
    const afterProto = patchJsonPath(input, '$.__proto__.polluted', true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(afterProto).toEqual(input);
  });

  it('generates offline bypass & delayed whole-body mocks without upstream fetch or patchJsonPath helper', () => {
    const rule = makeRule({
      urlPattern: '/api/jobs',
      jsonPath: '$',
      valueJson: '{"code":0,"data":{"total":0,"list":[]}}',
      bypassNetwork: true,
      delayMs: 350,
      statusOverride: 200,
    });

    const msw = generateMswHandlers([rule]);
    expect(msw).toContain("import { http, HttpResponse, delay } from 'msw';");
    expect(msw).not.toContain('bypass');
    expect(msw).not.toContain('function patchJsonPath');
    expect(msw).toContain('http.all(/\\/api\\/jobs/, async ({ request }) => {');
    expect(msw).toContain('await delay(350);');
    expect(msw).toContain('return HttpResponse.json({');
    expect(msw).toContain('{ status: 200 }');

    const pw = generatePlaywrightRoutes([rule]);
    expect(pw).not.toContain('route.fetch()');
    expect(pw).not.toContain('function patchJsonPath');
    expect(pw).toContain('await new Promise((resolve) => setTimeout(resolve, 350));');
    expect(pw).toContain('await route.fulfill({');
    expect(pw).toContain("contentType: 'application/json'");
  });

  it('supports GraphQL operationName guards, non-bypass whole-body mocks, and network-only overrides', () => {
    const gqlWholeRule = makeRule({
      id: 'r-gql',
      method: 'POST',
      urlPattern: '/graphql',
      operationName: 'GetJobs',
      jsonPath: '$',
      valueJson: '{"data":{"jobs":[]}}',
      bypassNetwork: false,
    });
    const delayOnlyRule = makeRule({
      id: 'r-delay',
      enabled: false,
      urlPattern: '/api/slow',
      jsonPath: '',
      valueJson: '',
      delayMs: 800,
    });
    const statusOnlyRule = makeRule({
      id: 'r-status',
      urlPattern: '/api/flaky',
      jsonPath: '',
      valueJson: '',
      statusOverride: 503,
    });

    const msw = generateMswHandlers([gqlWholeRule, delayOnlyRule, statusOnlyRule]);
    expect(msw).toContain("import { http, HttpResponse, delay, bypass, passthrough } from 'msw';");
    expect(msw).toContain('.operationName === "GetJobs"');
    expect(msw).toContain('if (!matchedOp) return passthrough();');
    expect(msw).toContain('[disabled in DOM2API]');
    expect(msw).toContain('await delay(800);\n    return passthrough();');
    expect(msw).toContain('new HttpResponse(original.body, { status: 503, headers: original.headers })');

    const pw = generatePlaywrightRoutes([gqlWholeRule, delayOnlyRule, statusOnlyRule]);
    expect(pw).toContain('route.request().postDataJSON()');
    expect(pw).toContain('if (!matchedOp) return route.fallback();');
    expect(pw).toContain('await route.continue();');
    expect(pw).toContain('await route.fulfill({ response, status: 503 });');
  });
});
