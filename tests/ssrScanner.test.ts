import { describe, expect, it } from 'vitest';
import { safeClonePlainJson, scanSsrPayloads } from '../src/core/ssrScanner';

describe('ssrScanner', () => {
  it('safely strips circular refs, functions, and DOM nodes when cloning globals', () => {
    const div = document.createElement('div');
    const obj: Record<string, unknown> = {
      title: 'SSR Title',
      count: 42,
      el: div,
      fn: () => 'hello',
    };
    obj.self = obj;

    const cloned = safeClonePlainJson(obj) as Record<string, unknown>;
    expect(cloned).toEqual({
      title: 'SSR Title',
      count: 42,
    });
  });

  it('scans Next.js, JSON-LD, and window.__INITIAL_STATE__ payloads', () => {
    document.head.innerHTML = '';
    document.body.innerHTML = `
      <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"campaign":"2026 校招内推季"}}}</script>
      <script type="application/ld+json">{"@type":"JobPosting","title":"全栈实习生"}</script>
    `;

    const win = window as unknown as Record<string, unknown>;
    win.__INITIAL_STATE__ = {
      videoInfo: { bvid: 'BV1xx', viewCount: 98765 },
      badFn: () => {},
    };

    try {
      const payloads = scanSsrPayloads(window, document);
      const names = payloads.map((p) => p.sourceName);
      expect(names).toContain('script#__NEXT_DATA__');
      expect(names).toContain('script[ld+json]#0');
      expect(names).toContain('window.__INITIAL_STATE__');

      const initItem = payloads.find((p) => p.sourceName === 'window.__INITIAL_STATE__');
      expect(initItem?.data).toEqual({
        videoInfo: { bvid: 'BV1xx', viewCount: 98765 },
      });
    } finally {
      delete win.__INITIAL_STATE__;
      document.body.innerHTML = '';
    }
  });

  it('scans Remix context and Next.js App Router __next_f flight payloads safely', () => {
    const win = window as unknown as Record<string, unknown>;
    win.__remixContext = {
      state: { loaderData: { root: { siteName: 'DOM2API Hub' } } },
    };
    win.__next_f = [
      [1, '1:I["module-id"]\n4:{"articleTitle":"RSC 渲染数据溯源","views":1024}\n'],
      [1, 'bad:not-json\n'],
    ];

    try {
      const payloads = scanSsrPayloads(window, document);
      const remix = payloads.find((p) => p.sourceName === 'window.__remixContext');
      expect(remix?.data).toEqual({
        state: { loaderData: { root: { siteName: 'DOM2API Hub' } } },
      });

      const flight = payloads.find((p) => p.sourceName === 'window.__next_f');
      expect(flight?.data).toEqual({
        '4': { articleTitle: 'RSC 渲染数据溯源', views: 1024 },
      });
    } finally {
      delete win.__remixContext;
      delete win.__next_f;
    }
  });

  it('scans window.__pinia and script[data-target$=".embeddedData"] payloads', () => {
    document.body.innerHTML = `
      <script type="application/json" data-target="react-app.embeddedData">{"payload":{"repo":{"name":"react","stars":230412}}}</script>
    `;
    const win = window as unknown as Record<string, unknown>;
    win.__pinia = { feed: { count: 42 } };

    try {
      const payloads = scanSsrPayloads(window, document);
      const gh = payloads.find(
        (p) => p.sourceName === 'script[data-target="react-app.embeddedData"]',
      );
      expect(gh?.data).toEqual({ payload: { repo: { name: 'react', stars: 230412 } } });

      const pinia = payloads.find((p) => p.sourceName === 'window.__pinia');
      expect(pinia?.data).toEqual({ feed: { count: 42 } });
    } finally {
      delete win.__pinia;
      document.body.innerHTML = '';
    }
  });
});
