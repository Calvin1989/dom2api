import type { CapturedApiRecord, ElementSnapshot } from '../src/core/types';

export const BENCHMARK_NOW_MS = Date.UTC(2026, 11, 18, 12, 0, 0);

export interface BenchmarkCase {
  id: string;
  category:
    | 'exact'
    | 'shorthand-range'
    | 'currency-cents'
    | 'percentage'
    | 'date-time'
    | 'url'
    | 'composite'
    | 'disambiguation'
    | 'graphql'
    | 'ssr'
    | 'direct-value'
    | 'negative-control';
  description: string;
  mode: 'dom' | 'value';
  snapshot?: Partial<ElementSnapshot>;
  query?: string;
  /** null means a negative control expecting zero matches. */
  expectedApiId: string | null;
  expectedPaths: string[];
}

export interface BenchmarkScenario {
  name: string;
  records: CapturedApiRecord[];
  cases: BenchmarkCase[];
}

function makeRec(
  id: string,
  pathname: string,
  responseData: unknown,
  extra: Partial<CapturedApiRecord> = {},
): CapturedApiRecord {
  return {
    id,
    url: `https://app.example.com${pathname}`,
    pathname,
    method: 'GET',
    status: 200,
    durationMs: 28,
    timestamp: BENCHMARK_NOW_MS,
    source: 'fetch',
    requestHeaders: {},
    responseHeaders: { 'content-type': 'application/json' },
    responseData,
    ...extra,
  };
}

const twoHoursAgoSec = Math.floor((BENCHMARK_NOW_MS - 2 * 3_600_000) / 1000);
const threeDaysAgoSec = Math.floor((BENCHMARK_NOW_MS - 3 * 86_400_000) / 1000);

export const BENCHMARK_SCENARIOS: BenchmarkScenario[] = [
  {
    name: '1. Job Board (Wide Row Metadata + Disambiguation + Salary Range)',
    records: [
      makeRec('jobs-api', '/api/v2/jobs/list', {
        code: 0,
        data: {
          list: [
            {
              id: 'j1',
              tenantId: 901,
              orgId: 44,
              status: 1,
              type: 2,
              sort: 1,
              version: 3,
              cityCode: 330100,
              title: '前端基础架构实习生',
              company: '星云智联',
              city: '杭州',
              degree: '本科',
              salaryMin: 15000,
              salaryMax: 24000,
              publishedAt: twoHoursAgoSec,
            },
            {
              id: 'j2',
              tenantId: 901,
              orgId: 44,
              status: 1,
              type: 2,
              sort: 2,
              version: 3,
              cityCode: 310100,
              title: 'Java 研发工程师',
              company: '云帆科技',
              city: '上海',
              degree: '硕士',
              salaryMin: 18000,
              salaryMax: 28000,
              publishedAt: threeDaysAgoSec,
            },
            {
              id: 'j3',
              tenantId: 901,
              orgId: 44,
              status: 1,
              type: 2,
              sort: 3,
              version: 3,
              cityCode: 110100,
              title: 'AI 应用全栈工程师',
              company: '深潜实验室',
              city: '北京',
              degree: '本科',
              salaryMin: 22000,
              salaryMax: 35000,
              publishedAt: twoHoursAgoSec,
            },
          ],
        },
      }),
    ],
    cases: [
      {
        id: 'job-range',
        category: 'shorthand-range',
        description: 'Salary range 15k-24k maps to salaryMin/salaryMax on row 0',
        mode: 'dom',
        snapshot: {
          tagName: 'DIV',
          ownText: '15k-24k',
          textContent: '15k-24k',
          contextText: '前端基础架构实习生 星云智联 杭州 本科 15k-24k',
        },
        expectedApiId: 'jobs-api',
        expectedPaths: ['$.data.list[0].salaryMin', '$.data.list[0].salaryMax'],
      },
      {
        id: 'job-degree-disambig',
        category: 'disambiguation',
        description: 'Duplicate degree 本科 disambiguated to row 2 via sibling card context',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '本科',
          textContent: '本科',
          contextText: 'AI 应用全栈工程师 深潜实验室 北京 本科 22k-35k',
        },
        expectedApiId: 'jobs-api',
        expectedPaths: ['$.data.list[2].degree'],
      },
      {
        id: 'job-rel-time',
        category: 'date-time',
        description: 'Relative Chinese timestamp 2小时前 with row 0 context',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '2小时前',
          textContent: '2小时前',
          contextText: '前端基础架构实习生 星云智联 杭州 2小时前',
        },
        expectedApiId: 'jobs-api',
        expectedPaths: ['$.data.list[0].publishedAt'],
      },
      {
        id: 'job-composite',
        category: 'composite',
        description: 'Composite metadata line 上海 · 硕士 matches row 1',
        mode: 'dom',
        snapshot: {
          tagName: 'DIV',
          ownText: '上海 · 硕士',
          textContent: '上海 · 硕士',
          contextText: 'Java 研发工程师 云帆科技 上海 硕士',
        },
        expectedApiId: 'jobs-api',
        expectedPaths: ['$.data.list[1].city', '$.data.list[1].degree'],
      },
    ],
  },
  {
    name: '2. E-Commerce Catalog (Cents, Shorthand 万, Percentages, CDN URL)',
    records: [
      makeRec('shop-items', '/api/catalog/items', {
        items: [
          {
            sku: 'SKU-9001',
            name: '降噪无线耳机 Pro',
            priceCents: 258000,
            discountRate: 0.185,
            soldCount: 12000,
            coverUrl: 'https://img.example.com/p/headset-pro.jpg',
            badge: '热卖',
          },
          {
            sku: 'SKU-9002',
            name: '机械键盘 75%',
            priceCents: 69900,
            discountRate: 0.12,
            soldCount: 4500,
            coverUrl: 'https://img.example.com/p/keyboard-75.jpg',
            badge: '热卖',
          },
        ],
      }),
    ],
    cases: [
      {
        id: 'ecom-cents',
        category: 'currency-cents',
        description: 'Formatted RMB ¥2,580.00 maps to priceCents 258000',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '¥2,580.00',
          textContent: '¥2,580.00',
          contextText: '降噪无线耳机 Pro ¥2,580.00',
        },
        expectedApiId: 'shop-items',
        expectedPaths: ['$.items[0].priceCents'],
      },
      {
        id: 'ecom-discount',
        category: 'percentage',
        description: 'Percentage 18.5% maps to decimal ratio 0.185',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '18.5%',
          textContent: '18.5%',
          contextText: '降噪无线耳机 Pro 优惠 18.5%',
        },
        expectedApiId: 'shop-items',
        expectedPaths: ['$.items[0].discountRate'],
      },
      {
        id: 'ecom-wan',
        category: 'shorthand-range',
        description: 'Chinese shorthand 1.2万 maps to 12000',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '1.2万',
          textContent: '1.2万',
          contextText: '降噪无线耳机 Pro 已售 1.2万',
        },
        expectedApiId: 'shop-items',
        expectedPaths: ['$.items[0].soldCount'],
      },
      {
        id: 'ecom-img-url',
        category: 'url',
        description: 'IMG src with CDN query parameters matches clean coverUrl',
        mode: 'dom',
        snapshot: {
          tagName: 'IMG',
          imgSrc: 'https://img.example.com/p/keyboard-75.jpg?x-oss-process=image/resize,w_200',
          contextText: '机械键盘 75% ¥699.00',
        },
        expectedApiId: 'shop-items',
        expectedPaths: ['$.items[1].coverUrl'],
      },
      {
        id: 'ecom-badge-disambig',
        category: 'disambiguation',
        description: 'Duplicate badge 热卖 disambiguates to row 1 via keyboard context',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '热卖',
          textContent: '热卖',
          contextText: '机械键盘 75% 热卖 SKU-9002',
        },
        expectedApiId: 'shop-items',
        expectedPaths: ['$.items[1].badge'],
      },
    ],
  },
  {
    name: '3. SaaS Analytics Dashboard (Comma Numbers, ISO Date, Negative Delta)',
    records: [
      makeRec('metrics-xhr', '/api/analytics/overview', {
        code: 0,
        ok: true,
        flag: 1,
        activeUsers: 128450,
        retentionRate: 0.994,
        churnDelta: -0.125,
        snapshotDate: '2026-12-10T08:30:00Z',
      }, { source: 'xhr' }),
    ],
    cases: [
      {
        id: 'saas-comma-num',
        category: 'exact',
        description: 'Formatted comma number 128,450 maps to activeUsers',
        mode: 'dom',
        snapshot: {
          tagName: 'DIV',
          ownText: '128,450',
          textContent: '128,450',
        },
        expectedApiId: 'metrics-xhr',
        expectedPaths: ['$.activeUsers'],
      },
      {
        id: 'saas-pct',
        category: 'percentage',
        description: '99.4% maps to retentionRate 0.994',
        mode: 'dom',
        snapshot: {
          tagName: 'DIV',
          ownText: '99.4%',
          textContent: '99.4%',
        },
        expectedApiId: 'metrics-xhr',
        expectedPaths: ['$.retentionRate'],
      },
      {
        id: 'saas-neg-pct',
        category: 'percentage',
        description: 'Negative percentage -12.5% maps to -0.125',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '-12.5%',
          textContent: '-12.5%',
        },
        expectedApiId: 'metrics-xhr',
        expectedPaths: ['$.churnDelta'],
      },
      {
        id: 'saas-iso-date',
        category: 'date-time',
        description: 'Short date 2026-12-10 matches ISO timestamp 2026-12-10T08:30:00Z',
        mode: 'dom',
        snapshot: {
          tagName: 'TIME',
          ownText: '2026-12-10',
          textContent: '2026-12-10',
        },
        expectedApiId: 'metrics-xhr',
        expectedPaths: ['$.snapshotDate'],
      },
    ],
  },
  {
    name: '4. GraphQL Social Feed (Multi-Operation Disambiguation)',
    records: [
      makeRec(
        'gql-viewer',
        '/graphql',
        {
          data: {
            viewer: {
              handle: '@lin_dev',
              avatarUrl: 'https://cdn.example.com/u/lin.png',
            },
          },
        },
        { method: 'POST', operationName: 'ViewerProfile' },
      ),
      makeRec(
        'gql-feed',
        '/graphql',
        {
          data: {
            feed: [
              {
                id: 'post-1',
                authorHandle: '@ada_ml',
                headline: 'MV3 Dual-World Architecture Notes',
                createdAt: threeDaysAgoSec,
              },
            ],
          },
        },
        { method: 'POST', operationName: 'FeedTimeline' },
      ),
    ],
    cases: [
      {
        id: 'gql-exact-handle',
        category: 'graphql',
        description: 'Handle @lin_dev traces to ViewerProfile operation',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '@lin_dev',
          textContent: '@lin_dev',
        },
        expectedApiId: 'gql-viewer',
        expectedPaths: ['$.data.viewer.handle'],
      },
      {
        id: 'gql-avatar-url',
        category: 'url',
        description: 'Avatar URL traces to ViewerProfile operation',
        mode: 'dom',
        snapshot: {
          tagName: 'IMG',
          imgSrc: 'https://cdn.example.com/u/lin.png?s=80',
        },
        expectedApiId: 'gql-viewer',
        expectedPaths: ['$.data.viewer.avatarUrl'],
      },
      {
        id: 'gql-en-rel-date',
        category: 'date-time',
        description: 'English relative time 3 days ago traces to FeedTimeline createdAt',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '3 days ago',
          textContent: '3 days ago',
          contextText: 'MV3 Dual-World Architecture Notes @ada_ml 3 days ago',
        },
        expectedApiId: 'gql-feed',
        expectedPaths: ['$.data.feed[0].createdAt'],
      },
    ],
  },
  {
    name: '5. Next.js SSR + RSC Flight + Client Comments',
    records: [
      makeRec(
        'ssr-next',
        'script#__NEXT_DATA__',
        {
          props: {
            pageProps: {
              articleTitle: '深入理解 Chrome MV3 双世界隔离',
              readMinutes: 8,
            },
          },
        },
        { method: 'SSR', source: 'ssr', ssrSource: 'script#__NEXT_DATA__' },
      ),
      makeRec(
        'ssr-rsc',
        'window.__next_f',
        {
          '4': {
            authorBio: '全栈基础设施工程师 · 专注开发者工具',
          },
        },
        { method: 'SSR', source: 'ssr', ssrSource: 'window.__next_f' },
      ),
      makeRec('comments-api', '/api/articles/42/comments', {
        totalCount: 318,
        items: [{ id: 'c1', body: '写得很扎实！' }],
      }),
    ],
    cases: [
      {
        id: 'ssr-next-title',
        category: 'ssr',
        description: 'SSR headline traces to script#__NEXT_DATA__',
        mode: 'dom',
        snapshot: {
          tagName: 'H1',
          ownText: '深入理解 Chrome MV3 双世界隔离',
          textContent: '深入理解 Chrome MV3 双世界隔离',
        },
        expectedApiId: 'ssr-next',
        expectedPaths: ['$.props.pageProps.articleTitle'],
      },
      {
        id: 'ssr-rsc-bio',
        category: 'ssr',
        description: 'RSC Flight payload traces to window.__next_f',
        mode: 'dom',
        snapshot: {
          tagName: 'P',
          ownText: '全栈基础设施工程师 · 专注开发者工具',
          textContent: '全栈基础设施工程师 · 专注开发者工具',
        },
        expectedApiId: 'ssr-rsc',
        expectedPaths: ["$['4'].authorBio"],
      },
      {
        id: 'client-comment',
        category: 'exact',
        description: 'Client comment text traces to /api/articles/42/comments',
        mode: 'dom',
        snapshot: {
          tagName: 'P',
          ownText: '写得很扎实！',
          textContent: '写得很扎实！',
        },
        expectedApiId: 'comments-api',
        expectedPaths: ['$.items[0].body'],
      },
    ],
  },
  {
    name: '6. Fintech Billing Table (Repeated Status & Amounts)',
    records: [
      makeRec('orders-api', '/api/billing/orders', {
        orders: [
          {
            orderNo: 'ORD-20261218-8821',
            merchant: 'CloudHost Pro',
            amountCents: 9900,
            statusLabel: '已支付',
          },
          {
            orderNo: 'ORD-20261218-9940',
            merchant: 'VectorDB Cloud',
            amountCents: 9900,
            statusLabel: '已支付',
          },
        ],
      }),
    ],
    cases: [
      {
        id: 'bill-status-row1',
        category: 'disambiguation',
        description: 'Duplicate statusLabel 已支付 disambiguates to row 1 via merchant context',
        mode: 'dom',
        snapshot: {
          tagName: 'TD',
          ownText: '已支付',
          textContent: '已支付',
          contextText: 'ORD-20261218-9940 VectorDB Cloud ¥99.00 已支付',
        },
        expectedApiId: 'orders-api',
        expectedPaths: ['$.orders[1].statusLabel'],
      },
      {
        id: 'bill-amount-row1',
        category: 'currency-cents',
        description: 'Duplicate ¥99.00 disambiguates to row 1 via VectorDB Cloud context',
        mode: 'dom',
        snapshot: {
          tagName: 'TD',
          ownText: '¥99.00',
          textContent: '¥99.00',
          contextText: 'ORD-20261218-9940 VectorDB Cloud ¥99.00 已支付',
        },
        expectedApiId: 'orders-api',
        expectedPaths: ['$.orders[1].amountCents'],
      },
    ],
  },
  {
    name: '7. Direct Value Search & Negative Controls',
    records: [
      makeRec('search-api', '/api/orders/detail', {
        orderId: 'ORD-20261218-8821',
        budgetMax: 25000,
        ownerName: '陈工',
        detailUrl: 'https://app.example.com/orders/8821',
      }),
    ],
    cases: [
      {
        id: 'val-order-id',
        category: 'direct-value',
        description: 'Direct value lookup for exact order ID',
        mode: 'value',
        query: 'ORD-20261218-8821',
        expectedApiId: 'search-api',
        expectedPaths: ['$.orderId'],
      },
      {
        id: 'val-shorthand',
        category: 'direct-value',
        description: 'Direct value lookup for Chinese shorthand 2.5万 -> 25000',
        mode: 'value',
        query: '2.5万',
        expectedApiId: 'search-api',
        expectedPaths: ['$.budgetMax'],
      },
      {
        id: 'val-href-exact',
        category: 'url',
        description: 'Anchor href with relative path matches stored detailUrl pathname',
        mode: 'dom',
        snapshot: {
          tagName: 'A',
          ownText: '查看详情',
          textContent: '查看详情',
          href: '/orders/8821',
        },
        expectedApiId: 'search-api',
        expectedPaths: ['$.detailUrl'],
      },
      {
        id: 'neg-static-copy',
        category: 'negative-control',
        description: 'Hardcoded UI copy "联系客服" does not produce false-positive match',
        mode: 'dom',
        snapshot: {
          tagName: 'A',
          ownText: '联系客服',
          textContent: '联系客服',
        },
        expectedApiId: null,
        expectedPaths: [],
      },
      {
        id: 'neg-copyright',
        category: 'negative-control',
        description: 'Hardcoded footer "Copyright 2026" does not match unrelated APIs',
        mode: 'dom',
        snapshot: {
          tagName: 'FOOTER',
          ownText: 'Copyright 2026',
          textContent: 'Copyright 2026',
        },
        expectedApiId: null,
        expectedPaths: [],
      },
    ],
  },
];
