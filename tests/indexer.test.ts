import { describe, expect, it } from 'vitest';
import { ApiIndex, flattenJson, formatJsonPath } from '../src/core/indexer';
import type { CapturedApiRecord, ElementSnapshot } from '../src/core/types';

function makeSnapshot(partial: Partial<ElementSnapshot>): ElementSnapshot {
  return {
    tagName: 'SPAN',
    selector: 'span',
    ownText: '',
    textContent: '',
    imgSrc: '',
    href: '',
    inputValue: '',
    ariaLabel: '',
    ...partial,
  };
}

function makeRecord(id: string, pathname: string, responseData: unknown, timestamp = 1000): CapturedApiRecord {
  return {
    id,
    url: `http://localhost:4173${pathname}`,
    pathname,
    method: 'GET',
    status: 200,
    durationMs: 12,
    timestamp,
    source: 'fetch',
    requestHeaders: {},
    responseHeaders: { 'content-type': 'application/json' },
    responseData,
  };
}

describe('indexer', () => {
  it('formats JSONPath cleanly including special property names', () => {
    expect(formatJsonPath(['data', 'items', 0, 'salary'])).toBe('$.data.items[0].salary');
    expect(formatJsonPath(['meta-info', 'x-id'])).toBe("$['meta-info']['x-id']");
  });

  it('flattens JSON with depth & sibling context', () => {
    const leaves = flattenJson('api-1', {
      code: 0,
      data: {
        items: [{ id: 101, title: '全栈开发工程师', salary: 15000 }],
      },
    });
    const titleLeaf = leaves.find((l) => l.path === '$.data.items[0].title');
    expect(titleLeaf).toBeDefined();
    expect(titleLeaf?.parentPreview).toEqual({
      id: 101,
      title: '全栈开发工程师',
      salary: 15000,
    });
  });

  it('traces exact, formatted currency/shorthand, relative date, and URL matches', () => {
    const now = Date.UTC(2026, 11, 10, 8, 0, 0);
    const twoHoursAgoSec = Math.floor((now - 2 * 3_600_000) / 1000);

    const index = new ApiIndex(10);
    index.addRecord(
      makeRecord(
        'jobs',
        '/api/jobs',
        {
          data: {
            list: [
              {
                id: 'job-1',
                title: '前端基础架构实习生',
                salaryMin: 15000,
                salaryMax: 24000,
                publishedAt: twoHoursAgoSec,
                logo: 'https://cdn.example.com/logo/acme.png',
              },
            ],
          },
        },
        now,
      ),
    );
    index.addRecord(
      makeRecord(
        'user',
        '/api/user',
        { balanceCents: 258000, hitRate: 0.946 },
        now + 10,
      ),
    );

    const exact = index.traceElement(makeSnapshot({ ownText: '前端基础架构实习生' }), now);
    expect(exact[0]?.jsonPath).toBe('$.data.list[0].title');
    expect(exact[0]?.confidence).toBe('exact');

    const shorthand = index.traceElement(makeSnapshot({ ownText: '15k - 24k' }), now);
    expect(shorthand.map((m) => m.jsonPath)).toContain('$.data.list[0].salaryMin');
    expect(shorthand.map((m) => m.jsonPath)).toContain('$.data.list[0].salaryMax');

    const cents = index.traceElement(makeSnapshot({ ownText: '¥2,580.00' }), now);
    expect(cents[0]?.jsonPath).toBe('$.balanceCents');
    expect(cents[0]?.confidence).toBe('cents');

    const pct = index.traceElement(makeSnapshot({ ownText: '94.6%' }), now);
    expect(pct[0]?.jsonPath).toBe('$.hitRate');

    const dateMatch = index.traceElement(makeSnapshot({ ownText: '2小时前' }), now);
    expect(dateMatch[0]?.jsonPath).toBe('$.data.list[0].publishedAt');
    expect(dateMatch[0]?.confidence).toBe('date');

    const imgMatch = index.traceElement(
      makeSnapshot({ tagName: 'IMG', imgSrc: 'https://cdn.example.com/logo/acme.png?w=64' }),
      now,
    );
    expect(imgMatch[0]?.jsonPath).toBe('$.data.list[0].logo');
    expect(imgMatch[0]?.confidence).toBe('url');
  });

  it('evicts oldest records beyond capacity cleanly', () => {
    const index = new ApiIndex(2);
    index.addRecord(makeRecord('a1', '/api/1', { name: 'alpha' }, 1));
    index.addRecord(makeRecord('a2', '/api/2', { name: 'beta' }, 2));
    index.addRecord(makeRecord('a3', '/api/3', { name: 'gamma' }, 3));

    expect(index.getRecords().map((r) => r.id)).toEqual(['a3', 'a2']);
    expect(index.traceElement(makeSnapshot({ ownText: 'alpha' }))).toEqual([]);
    expect(index.traceElement(makeSnapshot({ ownText: 'gamma' })).length).toBe(1);
  });

  it('propagates ssr source and graphql operationName onto trace matches', () => {
    const index = new ApiIndex(10);
    index.addRecord({
      ...makeRecord('ssr::script#__NEXT_DATA__', 'script#__NEXT_DATA__', {
        props: { pageProps: { bannerText: '2026 春招专场' } },
      }),
      method: 'SSR',
      source: 'ssr',
      ssrSource: 'script#__NEXT_DATA__',
    });
    index.addRecord({
      ...makeRecord('gql-1', '/graphql', {
        data: { featuredTags: [{ name: 'GraphQL 追踪' }] },
      }),
      method: 'POST',
      operationName: 'GetFeaturedTags',
    });

    const ssrHit = index.traceElement(makeSnapshot({ ownText: '2026 春招专场' }));
    expect(ssrHit[0]?.source).toBe('ssr');
    expect(ssrHit[0]?.pathname).toBe('script#__NEXT_DATA__');

    const gqlHit = index.traceElement(makeSnapshot({ ownText: 'GraphQL 追踪' }));
    expect(gqlHit[0]?.source).toBe('fetch');
    expect(gqlHit[0]?.operationName).toBe('GetFeaturedTags');
  });

  it('disambiguates duplicate field values across list rows using sibling card context', () => {
    const index = new ApiIndex(10);
    index.addRecord(
      makeRecord('jobs-dup', '/api/jobs', {
        data: {
          list: [
            { id: 'j1', title: '前端实习生', company: '星云智联', degree: '本科' },
            { id: 'j2', title: 'Java 实习生', company: '云帆科技', degree: '本科' },
            { id: 'j3', title: 'AI 应用全栈工程师', company: '深潜实验室', degree: '本科' },
          ],
        },
      }),
    );

    const hits = index.traceElement(
      makeSnapshot({
        ownText: '本科',
        contextText: 'AI 应用全栈工程师 深潜实验室 北京 本科',
      }),
    );

    expect(hits[0]?.jsonPath).toBe('$.data.list[2].degree');
    expect(hits[0]?.matchReason).toContain('同一条数据的其他字段也出现在附近');
  });
});

describe('ApiIndex eviction', () => {
  it('drops evicted records from every lookup without touching the rest', () => {
    const index = new ApiIndex(2);
    const rec = (id: string, title: string) => ({
      id, url: `https://x.com/${id}`, pathname: `/${id}`, method: 'GET', status: 200,
      durationMs: 1, timestamp: 1, source: 'fetch' as const, requestHeaders: {},
      responseHeaders: {}, responseData: { title, price: 4321, at: '2026-01-02' },
    });
    index.addRecord(rec('a', '老岗位标题'));
    index.addRecord(rec('b', '新岗位标题'));
    index.addRecord(rec('c', '最新岗位标题'));
    expect(index.getRecords().map((r) => r.id)).toEqual(['c', 'b']);
    expect(index.getLeavesForApi('a')).toEqual([]);
    const snap = { tagName: 'SPAN', selector: 'span', ownText: '老岗位标题', textContent: '老岗位标题', imgSrc: '', href: '', inputValue: '', ariaLabel: '' };
    expect(index.traceElement(snap)).toEqual([]);
    const priceSnap = { ...snap, ownText: '4,321', textContent: '4,321' };
    expect(new Set(index.traceElement(priceSnap).map((m) => m.apiId))).toEqual(new Set(['b', 'c']));
  });
});

describe('ApiIndex.traceValue', () => {
  it('traces formatted numbers, exact text/IDs, URLs, and handles blank queries', () => {
    const index = new ApiIndex(10);
    index.addRecord(
      makeRecord('jobs', '/api/jobs', {
        data: {
          list: [
            {
              id: 'job-101',
              company: '深潜实验室',
              salaryMin: 15000,
              bonusCents: 258000,
              hitRate: 0.946,
              logoUrl: 'https://cdn.example.com/logo.png?v=2',
            },
          ],
        },
      }),
    );

    const kMatch = index.traceValue('15k');
    expect(kMatch.snapshot.manual).toBe(true);
    expect(kMatch.matches[0]?.jsonPath).toBe('$.data.list[0].salaryMin');

    const centsMatch = index.traceValue('¥2,580.00');
    expect(centsMatch.matches[0]?.jsonPath).toBe('$.data.list[0].bonusCents');

    const pctMatch = index.traceValue('94.6%');
    expect(pctMatch.matches[0]?.jsonPath).toBe('$.data.list[0].hitRate');

    const idMatch = index.traceValue('job-101');
    expect(idMatch.matches[0]?.jsonPath).toBe('$.data.list[0].id');

    const urlMatch = index.traceValue('https://cdn.example.com/logo.png?v=2');
    expect(urlMatch.matches[0]?.jsonPath).toBe('$.data.list[0].logoUrl');

    const blankMatch = index.traceValue('   ');
    expect(blankMatch.snapshot.manual).toBe(true);
    expect(blankMatch.snapshot.ownText).toBe('');
    expect(blankMatch.matches).toEqual([]);
  });

  it('disambiguates duplicate values even when items have 10+ leading metadata keys', () => {
    const index = new ApiIndex(10);
    const meta = {
      id: 'm1',
      tenantId: 1001,
      orgId: 2002,
      status: 1,
      type: 2,
      sort: 10,
      version: 3,
      createdAt: 1700000000,
    };
    index.addRecord(
      makeRecord('wide-list', '/api/jobs', {
        data: {
          list: [
            { ...meta, id: 'j1', title: '前端实习生', company: '星云智联', degree: '本科' },
            { ...meta, id: 'j2', title: 'AI 应用全栈工程师', company: '深潜实验室', degree: '本科' },
          ],
        },
      }),
    );

    const hits = index.traceElement(
      makeSnapshot({
        ownText: '本科',
        contextText: 'AI 应用全栈工程师 深潜实验室 本科',
      }),
    );
    expect(hits[0]?.jsonPath).toBe('$.data.list[1].degree');
  });

  it('handles failed records with null responseData without breaking tracing or eviction', () => {
    const index = new ApiIndex(2);
    index.addRecord({
      ...makeRecord('err-1', '/api/fail', null, 1),
      status: 0,
      errorMessage: 'Network error',
    });
    index.addRecord(makeRecord('ok-1', '/api/ok', { title: '正常数据' }, 2));
    expect(index.getRecords().map((r) => r.id)).toEqual(['ok-1', 'err-1']);
    expect(index.traceValue('正常数据').matches[0]?.apiId).toBe('ok-1');
    index.addRecord(makeRecord('ok-2', '/api/ok2', { title: '第二条' }, 3));
    expect(index.getRecords().map((r) => r.id)).toEqual(['ok-2', 'ok-1']);
  });

  it('matches rounded shorthand counts, media durations, and datetime/shadowText attributes', () => {
    const index = new ApiIndex(10);
    index.addRecord(
      makeRecord('feed', '/api/feed', {
        videos: [
          { title: 'Video A', views: 338412, durationSec: 549, publishedAt: '2026-12-17T23:17:28Z' },
          { title: 'Video B', views: 12347, durationSec: 3912, publishedAt: '2026-11-05T16:01:55Z' },
        ],
      }),
    );

    const wanHit = index.traceElement(
      makeSnapshot({ ownText: '33.8万', contextText: 'Video A 33.8万' }),
    );
    expect(wanHit[0]?.jsonPath).toBe('$.videos[0].views');

    const durHit = index.traceElement(makeSnapshot({ ownText: '1:05:12' }));
    expect(durHit[0]?.jsonPath).toBe('$.videos[1].durationSec');

    const dtHit = index.traceElement(
      makeSnapshot({
        tagName: 'RELATIVE-TIME',
        ownText: 'Dec 17, 2026',
        shadowText: 'yesterday',
        datetime: '2026-12-17T23:17:28Z',
      }),
    );
    expect(dtHit[0]?.jsonPath).toBe('$.videos[0].publishedAt');
  });

  it('prefers exact headline match over sibling uri when clicking an <a> with both title and href', () => {
    const index = new ApiIndex(10);
    index.addRecord(
      makeRecord('bili', '/api/feed', {
        item: [
          {
            uri: 'https://www.bilibili.com/video/BV1ftUPzJEh1',
            title: '做好人并不容易，坚守底线，不收一分钱这是基本原则',
          },
        ],
      }),
    );

    const hits = index.traceElement(
      makeSnapshot({
        tagName: 'A',
        ownText: '做好人并不容易，坚守底线，不收一分钱这是基本原则',
        textContent: '做好人并不容易，坚守底线，不收一分钱这是基本原则',
        contextText: '做好人并不容易，坚守底线，不收一分钱这是基本原则',
        href: 'https://www.bilibili.com/video/BV1ftUPzJEh1',
      }),
    );
    expect(hits[0]?.jsonPath).toBe('$.item[0].title');
    expect(hits[0]?.confidence).toBe('exact');
  });

  it('indexes records lazily on demand and evicts unindexed records cleanly', () => {
    const index = new ApiIndex(2);
    index.addRecord(makeRecord('r1', '/api/1', { label: 'Oldest' }, 1));
    index.addRecord(makeRecord('r2', '/api/2', { label: 'Second' }, 2));
    expect(index.getIndexedCount()).toBe(0);

    // Evicts r1 before it is ever flattened
    index.addRecord(makeRecord('r3', '/api/3', { label: 'Third' }, 3));
    expect(index.getRecords().map((r) => r.id)).toEqual(['r3', 'r2']);
    expect(index.getIndexedCount()).toBe(0);

    // getLeavesForApi indexes only the requested record
    const leaves = index.getLeavesForApi('r2');
    expect(leaves.some((l) => l.rawValue === 'Second')).toBe(true);
    expect(index.getIndexedCount()).toBe(1);

    // traceValue / traceElement indexes all remaining pending records
    const hit = index.traceValue('Third');
    expect(hit.matches[0]?.apiId).toBe('r3');
    expect(index.getIndexedCount()).toBe(2);

    index.clear();
    expect(index.getIndexedCount()).toBe(0);
  });
});
