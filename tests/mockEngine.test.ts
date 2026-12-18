import { describe, expect, it } from 'vitest';
import {
  applyMockRules,
  applySinglePatch,
  getMatchingDelayMs,
  hasCandidateMock,
  filterRulesForPage,
  findBypassRule,
  matchesUrlPattern,
  parseJsonPath,
  splitJsonPath,
} from '../src/core/mockEngine';
import type { MockRule } from '../src/core/types';

describe('mockEngine', () => {
  it('parses dot, bracket, quoted, and wildcard JSONPath tokens', () => {
    expect(parseJsonPath("$.data.items[*]['x-salary'][0]")).toEqual([
      { kind: 'prop', key: 'data' },
      { kind: 'prop', key: 'items' },
      { kind: 'wildcard' },
      { kind: 'prop', key: 'x-salary' },
      { kind: 'index', index: 0 },
    ]);
  });

  it('patches nested objects and arrays immutably including wildcard [*]', () => {
    const original = {
      data: {
        items: [
          { title: 'Frontend', salary: 15000 },
          { title: 'Backend', salary: 20000 },
        ],
      },
    };

    const { nextData, modified } = applySinglePatch(
      original,
      '$.data.items[*].salary',
      99999,
    );

    expect(modified).toBe(true);
    expect(original.data.items[0]?.salary).toBe(15000);
    expect(nextData).toEqual({
      data: {
        items: [
          { title: 'Frontend', salary: 99999 },
          { title: 'Backend', salary: 99999 },
        ],
      },
    });
  });

  it('applies enabled mock rules matching URL pattern and method', () => {
    const rules: MockRule[] = [
      {
        id: 'r1',
        enabled: true,
        urlPattern: '/api/user',
        method: 'GET',
        jsonPath: '$.name',
        valueJson: '"测试超长用户名用来检查前端布局会不会换行溢出"',
        createdAt: 1,
      },
      {
        id: 'r2',
        enabled: false,
        urlPattern: '/api/user',
        jsonPath: '$.balanceCents',
        valueJson: '0',
        createdAt: 2,
      },
    ];

    const res = applyMockRules(
      'http://localhost:4173/api/user?t=1',
      'GET',
      { name: '张三', balanceCents: 258000 },
      rules,
    );

    expect(res.appliedRuleIds).toEqual(['r1']);
    expect(res.dataModified).toBe(true);
    expect(res.patchedData).toEqual({
      name: '测试超长用户名用来检查前端布局会不会换行溢出',
      balanceCents: 258000,
    });
  });

  it('supports delayMs and statusOverride even without jsonPath patch', () => {
    const rules: MockRule[] = [
      {
        id: 'd1',
        enabled: true,
        urlPattern: '/api/jobs',
        method: 'GET',
        jsonPath: '',
        valueJson: '',
        delayMs: 2000,
        statusOverride: 500,
        createdAt: 1,
      },
    ];

    expect(hasCandidateMock('http://localhost:4173/api/jobs', 'GET', rules)).toBe(true);
    expect(getMatchingDelayMs('http://localhost:4173/api/jobs', 'GET', rules)).toBe(2000);

    const res = applyMockRules(
      'http://localhost:4173/api/jobs',
      'GET',
      { code: 0, data: { list: [{ id: 1 }] } },
      rules,
    );
    expect(res.appliedRuleIds).toEqual(['d1']);
    expect(res.delayMs).toBe(2000);
    expect(res.statusOverride).toBe(500);
    expect(res.dataModified).toBe(false);
    expect(res.patchedData).toEqual({ code: 0, data: { list: [{ id: 1 }] } });
  });

  it('enforces scopeOrigin so site-specific mock rules do not misfire on other origins', () => {
    const rules: MockRule[] = [
      {
        id: 'scoped',
        enabled: true,
        scopeOrigin: 'http://127.0.0.1:4173',
        urlPattern: '/api/user',
        method: 'GET',
        jsonPath: '$.name',
        valueJson: '"仅本地站点"',
        createdAt: 1,
      },
      {
        id: 'global',
        enabled: true,
        urlPattern: '/api/user',
        method: 'GET',
        jsonPath: '$.role',
        valueJson: '"全局规则"',
        createdAt: 2,
      },
    ];

    const localRes = applyMockRules(
      'http://127.0.0.1:4173/api/user',
      'GET',
      { name: '原名', role: '用户' },
      rules,
      'http://127.0.0.1:4173',
    );
    expect(localRes.appliedRuleIds).toEqual(['scoped', 'global']);
    expect(localRes.patchedData).toEqual({ name: '仅本地站点', role: '全局规则' });

    const otherSiteRes = applyMockRules(
      'https://other-site.example.com/api/user',
      'GET',
      { name: '原名', role: '用户' },
      rules,
      'https://other-site.example.com',
    );
    expect(otherSiteRes.appliedRuleIds).toEqual(['global']);
    expect(otherSiteRes.patchedData).toEqual({ name: '原名', role: '全局规则' });
  });
});

describe('mockEngine — page-scoped rules & whole-body replacement', () => {
  it('applies a site-scoped rule to cross-origin API calls made by that page', () => {
    const rules: MockRule[] = [
      {
        id: 'scoped',
        enabled: true,
        scopeOrigin: 'https://www.example.com',
        urlPattern: '/v1/jobs',
        jsonPath: '$.total',
        valueJson: '0',
        createdAt: 1,
      },
    ];
    const res = applyMockRules(
      'https://api.example.com/v1/jobs',
      'GET',
      { total: 3 },
      rules,
      'https://www.example.com',
    );
    expect(res.appliedRuleIds).toEqual(['scoped']);
    expect(res.patchedData).toEqual({ total: 0 });
  });

  it('filterRulesForPage keeps only enabled rules visible to the page origin', () => {
    const rules: MockRule[] = [
      { id: 'a', enabled: true, scopeOrigin: 'https://a.com', urlPattern: '/x', jsonPath: '', valueJson: '', createdAt: 1 },
      { id: 'b', enabled: true, scopeOrigin: 'https://b.com', urlPattern: '/x', jsonPath: '', valueJson: '', createdAt: 1 },
      { id: 'g', enabled: true, urlPattern: '/x', jsonPath: '', valueJson: '', createdAt: 1 },
      { id: 'off', enabled: false, urlPattern: '/x', jsonPath: '', valueJson: '', createdAt: 1 },
    ];
    expect(filterRulesForPage(rules, 'https://a.com').map((r) => r.id)).toEqual(['a', 'g']);
  });

  it('applies whole-body ($) replacement before field patches regardless of order', () => {
    const rules: MockRule[] = [
      { id: 'field', enabled: true, urlPattern: '/api', jsonPath: '$.name', valueJson: '"改过"', createdAt: 2 },
      { id: 'whole', enabled: true, urlPattern: '/api', jsonPath: '$', valueJson: '{"name":"整份","n":1}', createdAt: 1 },
    ];
    const res = applyMockRules('https://x.com/api', 'GET', { name: '原始' }, rules);
    expect(res.patchedData).toEqual({ name: '改过', n: 1 });
  });

  it('findBypassRule only returns enabled whole-body rules marked bypassNetwork', () => {
    const rules: MockRule[] = [
      { id: 'field', enabled: true, bypassNetwork: true, urlPattern: '/api', jsonPath: '$.a', valueJson: '1', createdAt: 1 },
      { id: 'whole', enabled: true, bypassNetwork: true, urlPattern: '/api', jsonPath: '$', valueJson: '{"a":1}', createdAt: 1 },
    ];
    expect(findBypassRule('https://x.com/api', 'POST', rules)?.id).toBe('whole');
    expect(findBypassRule('https://x.com/other', 'POST', rules)).toBeUndefined();
    expect(findBypassRule('https://x.com/api', 'GET', [{ ...rules[1]!, bypassNetwork: false }])).toBeUndefined();
  });

  it('ignores 1xx statusOverride while applying valid 200..599 overrides', () => {
    const rules: MockRule[] = [
      { id: 's1xx', enabled: true, urlPattern: '/api', jsonPath: '', valueJson: '', statusOverride: 101, createdAt: 1 },
      { id: 's500', enabled: true, urlPattern: '/err', jsonPath: '', valueJson: '', statusOverride: 500, createdAt: 2 },
    ];
    const ignored = applyMockRules('https://x.com/api', 'GET', { ok: true }, rules);
    expect(ignored.statusOverride).toBeUndefined();
    expect(ignored.appliedRuleIds).toEqual([]);

    const applied = applyMockRules('https://x.com/err', 'GET', { ok: true }, rules);
    expect(applied.statusOverride).toBe(500);
    expect(applied.appliedRuleIds).toEqual(['s500']);
  });
});

describe('mockEngine — GraphQL operation filter', () => {
  const rules: MockRule[] = [
    {
      id: 'tags',
      enabled: true,
      urlPattern: '/graphql',
      operationName: 'GetFeaturedTags',
      jsonPath: '$.data.featuredTags',
      valueJson: '[]',
      createdAt: 1,
    },
  ];

  it('only touches the named operation on a shared GraphQL endpoint', () => {
    const hit = applyMockRules('https://x.com/graphql', 'POST', { data: { featuredTags: [1] } }, rules, undefined, 'GetFeaturedTags');
    expect(hit.patchedData).toEqual({ data: { featuredTags: [] } });
    const miss = applyMockRules('https://x.com/graphql', 'POST', { data: { featuredTags: [1] } }, rules, undefined, 'GetViewer');
    expect(miss.appliedRuleIds).toEqual([]);
    expect(hasCandidateMock('https://x.com/graphql', 'POST', rules, undefined, 'GetViewer')).toBe(false);
  });

  it('matches one name inside a batched request label', () => {
    expect(hasCandidateMock('https://x.com/graphql', 'POST', rules, undefined, 'GetViewer, GetFeaturedTags')).toBe(true);
  });
});

describe('splitJsonPath', () => {
  it('groups array indexes with their key', () => {
    expect(splitJsonPath("$.data.list[0]['x-y'][*].name")).toEqual([
      { key: 'data', index: '' },
      { key: 'list', index: '[0]' },
      { key: 'x-y', index: '[*]' },
      { key: 'name', index: '' },
    ]);
    expect(splitJsonPath('$')).toEqual([]);
    expect(splitJsonPath('$[2].a')).toEqual([{ key: '', index: '[2]' }, { key: 'a', index: '' }]);
  });
});

describe('mockEngine security guards', () => {
  it('blocks prototype-related keys in applySinglePatch', () => {
    const data = { a: 1 };
    expect(applySinglePatch(data, '$.toString', 'hacked').modified).toBe(false);
    expect(applySinglePatch(data, '$.constructor', 'hacked').modified).toBe(false);
    expect(applySinglePatch(data, '$.__proto__', 'hacked').modified).toBe(false);
  });

  it('safely handles overly long or nested-quantifier regex patterns without ReDoS', () => {
    const longPattern = `/${'a'.repeat(300)}/`;
    expect(matchesUrlPattern('https://example.com/api', longPattern)).toBe(false);

    const redosPattern = '/(a+)+$/';
    expect(matchesUrlPattern(`https://example.com/${'a'.repeat(40)}!`, redosPattern)).toBe(false);
    expect(matchesUrlPattern('https://example.com/api/v1/jobs', '/\\/api\\/v\\d+\\/jobs$/')).toBe(true);
  });
});
