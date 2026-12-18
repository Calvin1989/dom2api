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
    | 'duration'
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
  {
    name: '8. GitHub Repo View (Embedded SSR + <relative-time> + Rounded Stars)',
    records: [
      makeRec(
        'gh-app-ssr',
        'script[data-target="react-app.embeddedData"]',
        {
          payload: {
            codeViewRepoRoute: {
              repo: {
                name: 'react',
                ownerLogin: 'facebook',
                stargazerCount: 230412,
                forkCount: 47521,
              },
            },
          },
        },
        { method: 'SSR', source: 'ssr', ssrSource: 'script[data-target="react-app.embeddedData"]' },
      ),
      makeRec('gh-tree-info', '/facebook/react/tree-commit-info', {
        entries: {
          packages: {
            shortMessage: 'Fix useTransition batching regression',
            date: '2026-12-16T23:17:28.000Z',
          },
          scripts: {
            shortMessage: 'Upgrade release workflow',
            date: '2026-11-05T16:01:55.000Z',
          },
          LICENSE: {
            shortMessage: 'Update copyright year',
            date: '2025-08-28T22:33:12.000Z',
          },
        },
      }),
    ],
    cases: [
      {
        id: 'gh-stars-rounded',
        category: 'shorthand-range',
        description: 'GitHub rounded star count 230k maps to stargazerCount 230412',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '230k',
          textContent: '230k',
          contextText: 'facebook react Star 230k Fork 47.5k',
        },
        expectedApiId: 'gh-app-ssr',
        expectedPaths: ['$.payload.codeViewRepoRoute.repo.stargazerCount'],
      },
      {
        id: 'gh-forks-rounded',
        category: 'shorthand-range',
        description: 'GitHub rounded fork count 47.5k maps to forkCount 47521',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '47.5k',
          textContent: '47.5k',
          contextText: 'facebook react Star 230k Fork 47.5k',
        },
        expectedApiId: 'gh-app-ssr',
        expectedPaths: ['$.payload.codeViewRepoRoute.repo.forkCount'],
      },
      {
        id: 'gh-reltime-shadow-yesterday',
        category: 'date-time',
        description: '<relative-time> with shadowText "yesterday" + datetime attribute',
        mode: 'dom',
        snapshot: {
          tagName: 'RELATIVE-TIME',
          ownText: 'Dec 16, 2026',
          textContent: 'Dec 16, 2026',
          shadowText: 'yesterday',
          datetime: '2026-12-16T23:17:28.000Z',
          contextText: 'packages Fix useTransition batching regression yesterday',
        },
        expectedApiId: 'gh-tree-info',
        expectedPaths: ['$.entries.packages.date'],
      },
      {
        id: 'gh-reltime-last-month',
        category: 'date-time',
        description: 'Natural relative label "last month" without datetime matches Nov 5 entry',
        mode: 'dom',
        snapshot: {
          tagName: 'RELATIVE-TIME',
          ownText: 'last month',
          textContent: 'last month',
          contextText: 'scripts Upgrade release workflow last month',
        },
        expectedApiId: 'gh-tree-info',
        expectedPaths: ['$.entries.scripts.date'],
      },
      {
        id: 'gh-reltime-last-year',
        category: 'date-time',
        description: 'Natural relative label "last year" matches 2025-08-28 entry',
        mode: 'dom',
        snapshot: {
          tagName: 'RELATIVE-TIME',
          ownText: 'last year',
          textContent: 'last year',
          contextText: 'LICENSE Update copyright year last year',
        },
        expectedApiId: 'gh-tree-info',
        expectedPaths: ['$.entries.LICENSE.date'],
      },
      {
        id: 'gh-en-month-date',
        category: 'date-time',
        description: 'English month-name date "Dec 16, 2026" without datetime matches packages.date',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: 'Dec 16, 2026',
          textContent: 'Dec 16, 2026',
          contextText: 'packages Fix useTransition batching regression Dec 16, 2026',
        },
        expectedApiId: 'gh-tree-info',
        expectedPaths: ['$.entries.packages.date'],
      },
      {
        id: 'gh-commit-msg',
        category: 'exact',
        description: 'Commit message traces to tree-commit-info',
        mode: 'dom',
        snapshot: {
          tagName: 'A',
          ownText: 'Fix useTransition batching regression',
          textContent: 'Fix useTransition batching regression',
        },
        expectedApiId: 'gh-tree-info',
        expectedPaths: ['$.entries.packages.shortMessage'],
      },
    ],
  },
  {
    name: '9. Juejin Article Feed (window.__NUXT__ + Rounded k Views + Disambiguation)',
    records: [
      makeRec(
        'juejin-nuxt',
        'window.__NUXT__',
        {
          state: {
            view: {
              list: [
                {
                  article_id: '74401',
                  title: 'TypeScript 5.8 类型体操实战',
                  view_count: 12347,
                  digg_count: 189,
                },
                {
                  article_id: '74402',
                  title: 'Vite 8 Rolldown 构建原理拆解',
                  view_count: 21480,
                  digg_count: 312,
                },
                {
                  article_id: '74403',
                  title: 'Chrome MV3 扩展工程化踩坑指南',
                  view_count: 12190,
                  digg_count: 189,
                },
              ],
            },
          },
        },
        { method: 'SSR', source: 'ssr', ssrSource: 'window.__NUXT__' },
      ),
    ],
    cases: [
      {
        id: 'juejin-title',
        category: 'ssr',
        description: 'Article title traces to window.__NUXT__',
        mode: 'dom',
        snapshot: {
          tagName: 'A',
          ownText: 'Vite 8 Rolldown 构建原理拆解',
          textContent: 'Vite 8 Rolldown 构建原理拆解',
        },
        expectedApiId: 'juejin-nuxt',
        expectedPaths: ['$.state.view.list[1].title'],
      },
      {
        id: 'juejin-views-rounded-12k',
        category: 'shorthand-range',
        description: 'Rounded view count 12k disambiguates to row 2 via Chrome MV3 context',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '12k',
          textContent: '12k',
          contextText: 'Chrome MV3 扩展工程化踩坑指南 12k 189',
        },
        expectedApiId: 'juejin-nuxt',
        expectedPaths: ['$.state.view.list[2].view_count'],
      },
      {
        id: 'juejin-views-21k',
        category: 'shorthand-range',
        description: 'Rounded view count 21k maps to 21480',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '21k',
          textContent: '21k',
          contextText: 'Vite 8 Rolldown 构建原理拆解 21k 312',
        },
        expectedApiId: 'juejin-nuxt',
        expectedPaths: ['$.state.view.list[1].view_count'],
      },
      {
        id: 'juejin-likes-disambig',
        category: 'disambiguation',
        description: 'Duplicate digg_count 189 disambiguates to row 0 via TypeScript context',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '189',
          textContent: '189',
          contextText: 'TypeScript 5.8 类型体操实战 12k 189',
        },
        expectedApiId: 'juejin-nuxt',
        expectedPaths: ['$.state.view.list[0].digg_count'],
      },
    ],
  },
  {
    name: '10. Bilibili Home Feed (Pinia + 万 Views + Duration + Clock Relative + Prose Traps)',
    records: [
      makeRec('bili-noise-svg', '/bfs/svg-next/BDC/eye_browse_line/v1.json', {
        axes: [{ value: { min: 0, max: 2 } }],
      }),
      makeRec('bili-noise-gateway', '/x/internal/gaia-gateway/ExClimbCongLing', {
        code: 0,
        message: '0',
      }),
      makeRec(
        'bili-pinia',
        'window.__pinia',
        {
          feed: {
            items: [
              {
                bvid: 'BV1xx001',
                title: '灵笼x逆战未来联动全剧情深度解析',
                ownerName: '泛式吐槽',
                stat: { view: 338412, like: 24500 },
                duration: 549,
                pubdate: Math.floor((BENCHMARK_NOW_MS - 86_400_000 - 3_600_000) / 1000),
              },
              {
                bvid: 'BV1xx002',
                title: '证明黎曼猜想的奇才一夜成名',
                ownerName: '数理小馆',
                stat: { view: 1586230, like: 91200 },
                duration: 332,
                pubdate: Math.floor((BENCHMARK_NOW_MS - 2 * 86_400_000) / 1000),
              },
              {
                bvid: 'BV1xx003',
                title: '大型纪录片：深度拆解现代芯片制造全流程',
                ownerName: '硬核研究所',
                stat: { view: 52000, like: 3100 },
                duration: 3912,
                pubdate: Math.floor((BENCHMARK_NOW_MS - 3 * 86_400_000) / 1000),
              },
            ],
          },
        },
        { method: 'SSR', source: 'ssr', ssrSource: 'window.__pinia' },
      ),
      makeRec('bili-locs', '/x/web-show/res/locs', {
        data: {
          '3449': [{ archive: { videos: 11 } }],
        },
      }),
    ],
    cases: [
      {
        id: 'bili-views-wan-1',
        category: 'shorthand-range',
        description: 'Bilibili view count 33.8万 maps to 338412',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '33.8万',
          textContent: '33.8万',
          contextText: '灵笼x逆战未来联动全剧情深度解析 泛式吐槽 33.8万 09:09',
        },
        expectedApiId: 'bili-pinia',
        expectedPaths: ['$.feed.items[0].stat.view'],
      },
      {
        id: 'bili-views-wan-2',
        category: 'shorthand-range',
        description: 'Bilibili view count 158.6万 maps to 1586230',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '158.6万',
          textContent: '158.6万',
          contextText: '证明黎曼猜想的奇才一夜成名 158.6万 05:32',
        },
        expectedApiId: 'bili-pinia',
        expectedPaths: ['$.feed.items[1].stat.view'],
      },
      {
        id: 'bili-duration-mmss-1',
        category: 'duration',
        description: 'Video duration 09:09 maps to duration 549 seconds',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '09:09',
          textContent: '09:09',
          contextText: '灵笼x逆战未来联动全剧情深度解析 33.8万 09:09',
        },
        expectedApiId: 'bili-pinia',
        expectedPaths: ['$.feed.items[0].duration'],
      },
      {
        id: 'bili-duration-mmss-2',
        category: 'duration',
        description: 'Video duration 05:32 maps to duration 332 seconds',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '05:32',
          textContent: '05:32',
          contextText: '证明黎曼猜想的奇才一夜成名 05:32',
        },
        expectedApiId: 'bili-pinia',
        expectedPaths: ['$.feed.items[1].duration'],
      },
      {
        id: 'bili-duration-hhmmss',
        category: 'duration',
        description: 'Long video duration 1:05:12 maps to 3912 seconds',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '1:05:12',
          textContent: '1:05:12',
          contextText: '大型纪录片：深度拆解现代芯片制造全流程 1:05:12',
        },
        expectedApiId: 'bili-pinia',
        expectedPaths: ['$.feed.items[2].duration'],
      },
      {
        id: 'bili-rel-yesterday-clock',
        category: 'date-time',
        description: 'Relative clock "· 昨天 11:00" (UTC 11:00 on Dec 17) matches item 0 pubdate',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '· 昨天 11:00',
          textContent: '· 昨天 11:00',
          contextText: '灵笼x逆战未来联动全剧情深度解析 泛式吐槽 · 昨天 11:00',
        },
        expectedApiId: 'bili-pinia',
        expectedPaths: ['$.feed.items[0].pubdate'],
      },
      {
        id: 'bili-rel-2days-no-false-num',
        category: 'date-time',
        description: '"· 2天前" matches item 1 pubdate instead of SVG noise max=2',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '· 2天前',
          textContent: '· 2天前',
          contextText: '证明黎曼猜想的奇才一夜成名 数理小馆 · 2天前',
        },
        expectedApiId: 'bili-pinia',
        expectedPaths: ['$.feed.items[1].pubdate'],
      },
      {
        id: 'bili-trap-headline-num',
        category: 'negative-control',
        description: 'Chinese headline with "11天后" must NOT falsely match unrelated videos=11',
        mode: 'dom',
        snapshot: {
          tagName: 'A',
          ownText: '学校被强拆11天后执法部门撤销“拆除决定”',
          textContent: '学校被强拆11天后执法部门撤销“拆除决定”',
        },
        expectedApiId: null,
        expectedPaths: [],
      },
      {
        id: 'bili-trap-duration-zero',
        category: 'negative-control',
        description: 'Duration "00:59" must NOT falsely match gateway code=0',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: '00:59',
          textContent: '00:59',
        },
        expectedApiId: null,
        expectedPaths: [],
      },
    ],
  },
  {
    name: '11. Dev.to Article Feed (<time datetime>, English Month, Reading Time)',
    records: [
      makeRec('devto-feed', '/api/articles', [
        {
          id: 210491,
          title: 'Your Type Is Not Your Contract',
          published_at: '2026-12-18T08:42:32Z',
          reading_time_minutes: 12,
        },
        {
          id: 210482,
          title: 'Zero-Cost Abstractions in TypeScript',
          published_at: '2026-12-17T14:07:00Z',
          reading_time_minutes: 9,
        },
      ]),
    ],
    cases: [
      {
        id: 'devto-time-datetime',
        category: 'date-time',
        description: '<time datetime="2026-12-18T08:42:32Z">12月18日</time> matches row 0 published_at',
        mode: 'dom',
        snapshot: {
          tagName: 'TIME',
          ownText: '12月18日',
          textContent: '12月18日',
          datetime: '2026-12-18T08:42:32Z',
          contextText: 'Your Type Is Not Your Contract 12月18日',
        },
        expectedApiId: 'devto-feed',
        expectedPaths: ['$[0].published_at'],
      },
      {
        id: 'devto-en-short-month',
        category: 'date-time',
        description: 'Short English date "Dec 17" without year matches row 1 published_at',
        mode: 'dom',
        snapshot: {
          tagName: 'TIME',
          ownText: 'Dec 17',
          textContent: 'Dec 17',
          contextText: 'Zero-Cost Abstractions in TypeScript Dec 17',
        },
        expectedApiId: 'devto-feed',
        expectedPaths: ['$[1].published_at'],
      },
      {
        id: 'devto-today-label',
        category: 'date-time',
        description: 'Natural relative label "today" matches row 0 published_at',
        mode: 'dom',
        snapshot: {
          tagName: 'SPAN',
          ownText: 'today',
          textContent: 'today',
          contextText: 'Your Type Is Not Your Contract today',
        },
        expectedApiId: 'devto-feed',
        expectedPaths: ['$[0].published_at'],
      },
      {
        id: 'devto-reading-time',
        category: 'exact',
        description: '"12 min read" maps to reading_time_minutes=12',
        mode: 'dom',
        snapshot: {
          tagName: 'SMALL',
          ownText: '12 min read',
          textContent: '12 min read',
          contextText: 'Your Type Is Not Your Contract 12 min read',
        },
        expectedApiId: 'devto-feed',
        expectedPaths: ['$[0].reading_time_minutes'],
      },
      {
        id: 'devto-static-nav',
        category: 'negative-control',
        description: 'Static English UI copy "Skip to content" does not match articles API',
        mode: 'dom',
        snapshot: {
          tagName: 'A',
          ownText: 'Skip to content',
          textContent: 'Skip to content',
        },
        expectedApiId: null,
        expectedPaths: [],
      },
      {
        id: 'devto-title-exact',
        category: 'exact',
        description: 'Article title exact match',
        mode: 'dom',
        snapshot: {
          tagName: 'A',
          ownText: 'Zero-Cost Abstractions in TypeScript',
          textContent: 'Zero-Cost Abstractions in TypeScript',
        },
        expectedApiId: 'devto-feed',
        expectedPaths: ['$[1].title'],
      },
    ],
  },
];
