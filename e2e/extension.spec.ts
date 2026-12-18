import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';

const EXTENSION_PATH = path.resolve(import.meta.dirname, '../.output/chrome-mv3');
const DEMO_URL = 'http://127.0.0.1:4174/';

interface ChromeSwApi {
  tabs: {
    query: (info: { active: boolean; currentWindow: boolean }) => Promise<Array<{ id?: number }>>;
  };
  storage: {
    local: {
      clear: () => Promise<void>;
    };
  };
  action: {
    getBadgeText: (details: { tabId: number }) => Promise<string>;
  };
}

async function getServiceWorker(context: BrowserContext): Promise<Worker> {
  let [sw] = context.serviceWorkers();
  if (!sw) {
    sw = await context.waitForEvent('serviceworker');
  }
  return sw;
}

async function openDemoAndPanel(
  context: BrowserContext,
  sw: Worker,
  extensionId: string,
  lang: 'en' | 'zh' = 'zh',
) {
  const demoPage = await context.newPage();
  await demoPage.goto(DEMO_URL, { waitUntil: 'domcontentloaded' });
  await demoPage.locator('.job-card').first().waitFor({ state: 'visible' });
  await demoPage.locator('.stat-val').first().waitFor({ state: 'visible' });
  await demoPage.bringToFront();

  const demoTabId = await sw.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: ChromeSwApi }).chrome;
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    return tabs[0]?.id ?? null;
  });
  expect(demoTabId).not.toBeNull();

  const panelPage = await context.newPage();
  await panelPage.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}&lang=${lang}`);
  await expect(panelPage.getByRole('tab', { name: lang === 'zh' ? /接口/ : /APIs/ })).toBeVisible();

  return { demoPage, panelPage, demoTabId: demoTabId! };
}

test.describe('DOM2API Chrome Extension E2E', () => {
  let context: BrowserContext;
  let sw: Worker;
  let extensionId: string;
  let userDataDir: string;

  test.beforeAll(async () => {
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dom2api-e2e-'));
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
      ],
    });
    sw = await getServiceWorker(context);
    extensionId = new URL(sw.url()).host;
  });

  test.afterAll(async () => {
    await context?.close();
    if (userDataDir) {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test.afterEach(async () => {
    await sw.evaluate(async () => {
      const api = (globalThis as unknown as { chrome: ChromeSwApi }).chrome;
      await api.storage.local.clear();
    });
    for (const p of context.pages()) {
      if (p.url().startsWith(DEMO_URL)) {
        await p.evaluate(() => localStorage.clear()).catch(() => {});
      }
      if (!p.isClosed() && p.url() !== 'about:blank') {
        await p.close().catch(() => {});
      }
    }
  });

  test('1. captures fetch, XHR, GraphQL, and SSR payloads on initial load & updates badge', async () => {
    const { panelPage, demoTabId } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('tab', { name: /接口/ }).click();
    await expect(panelPage.getByRole('button', { name: /\bjobs\b/ })).toBeVisible();
    await expect(panelPage.getByRole('button', { name: /\buser\b/ })).toBeVisible();
    await expect(panelPage.getByRole('button', { name: /\bstats\b/ })).toBeVisible();
    await expect(panelPage.getByRole('button', { name: /GetFeaturedTags/ })).toBeVisible();
    await expect(panelPage.getByRole('button', { name: /script#__NEXT_DATA__/ })).toBeVisible();

    await expect
      .poll(async () =>
        sw.evaluate(async (id) => {
          const api = (globalThis as unknown as { chrome: ChromeSwApi }).chrome;
          return api.action.getBadgeText({ tabId: id });
        }, demoTabId),
      )
      .toMatch(/^[5-9]|\d{2,}$/);
  });

  test('2. traces formatted salary range (15k-24k) via DOM picker', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('button', { name: /选取$/ }).click();
    await expect(panelPage.getByText(/去网页上点击任意文字或数字/)).toBeVisible();

    await demoPage.bringToFront();
    await demoPage.locator('.salary', { hasText: '15k-24k' }).first().click();

    await expect(panelPage.getByText('/api/jobs').first()).toBeVisible();
    await expect(panelPage.getByText(/salaryMin|salaryMax/).first()).toBeVisible();
    await expect(panelPage.getByText(/15000|24000/).first()).toBeVisible();
  });

  test('3. traces SSR banner, percentage (94.6%), and cents (¥2,580.00) with Shift+Click continuous pick', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('button', { name: /选取$/ }).click();
    await demoPage.bringToFront();

    // Shift+Click keeps picker active across elements
    await demoPage.locator('#ssr-campaign').click({ modifiers: ['Shift'] });
    await expect(panelPage.getByText('script#__NEXT_DATA__').first()).toBeVisible();
    await expect(panelPage.getByText('campaignTitle').first()).toBeVisible();

    await demoPage.locator('.stat-val', { hasText: '94.6%' }).click({ modifiers: ['Shift'] });
    await expect(panelPage.getByText('/api/stats').first()).toBeVisible();
    await expect(panelPage.getByText('matchRate').first()).toBeVisible();

    // Normal click ends picker mode
    await demoPage.locator('#user-banner span', { hasText: '¥2,580.00' }).click();
    await expect(panelPage.getByText('/api/user').first()).toBeVisible();
    await expect(panelPage.getByText('balanceCents').first()).toBeVisible();
  });

  test('4. direct value search (按值反查) traces formatted numbers without DOM pick', async () => {
    const { panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByLabel('按值直接反查接口').fill('12,840');
    await panelPage.getByRole('button', { name: '反查' }).click();

    await expect(panelPage.getByText('/api/stats').first()).toBeVisible();
    await expect(panelPage.getByText('activeStudents').first()).toBeVisible();
  });

  test('5. reverse highlighting (API -> DOM) renders and clears Shadow DOM overlays', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('tab', { name: /接口/ }).click();
    await panelPage.getByRole('button', { name: /stats/ }).click();
    await panelPage.getByRole('button', { name: '页面标出' }).click();

    await expect
      .poll(async () =>
        demoPage.evaluate(() => {
          const root = document.getElementById('dom2api-overlay-root');
          return root?.shadowRoot?.querySelectorAll('.rev-box').length ?? 0;
        }),
      )
      .toBeGreaterThan(0);

    await panelPage.getByRole('button', { name: /已标 \d+ 处/ }).click();
    await expect
      .poll(async () =>
        demoPage.evaluate(() => {
          const root = document.getElementById('dom2api-overlay-root');
          return root?.shadowRoot?.querySelectorAll('.rev-box').length ?? 0;
        }),
      )
      .toBe(0);
  });

  test('6. wildcard [*] field Mock mutates live response on reload and shows amber banner', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('tab', { name: /Mock/ }).click();
    await panelPage.getByRole('button', { name: '新建' }).click();
    await panelPage.getByLabel(/匹配请求/).fill('/api/jobs');
    await panelPage.getByLabel(/字段路径/).fill('$.data.list[*].title');
    await panelPage.getByLabel('替换为').fill('"E2E Mocked 岗位"');
    await panelPage.getByRole('button', { name: '保存规则' }).click();

    await panelPage.getByRole('button', { name: '刷新' }).click();

    await expect(demoPage.locator('.job-title').first()).toHaveText('E2E Mocked 岗位');
    await expect(panelPage.getByText(/本页有 \d+ 个请求使用了 Mock 数据/)).toBeVisible();
  });

  test('7. offline whole-body bypassNetwork Mock serves empty state without hitting network', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('tab', { name: /Mock/ }).click();
    await panelPage.getByRole('button', { name: '新建' }).click();
    await panelPage.getByLabel(/匹配请求/).fill('/api/jobs');
    await panelPage.getByRole('radio', { name: '整包替换' }).click();
    await panelPage.getByLabel('响应 JSON 内容').fill('{"code":0,"data":{"total":0,"list":[]}}');
    await panelPage.getByLabel('跳过真实网络请求，本地直接返回').check();
    await panelPage.getByRole('button', { name: '保存规则' }).click();

    await panelPage.getByRole('button', { name: '刷新' }).click();

    await expect(demoPage.getByText('暂无匹配的岗位数据')).toBeVisible();
    await panelPage.getByRole('tab', { name: /接口/ }).click();
    await panelPage.getByRole('button', { name: /jobs/ }).first().click();
    await expect(panelPage.getByText('本地 Mock 直接返回（未发真实请求）')).toBeVisible();
  });

  test('8. captures failed requests: HTTP 502 HTML body and network errors (ERR)', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await demoPage.evaluate(async () => {
      await fetch('/api/error-html').catch(() => {});
      await fetch('http://127.0.0.1:1/unreachable').catch(() => {});
    });

    await panelPage.getByRole('tab', { name: /接口/ }).click();
    await panelPage.getByRole('radio', { name: /失败/ }).click();

    await expect(panelPage.getByRole('button', { name: /error-html/ })).toBeVisible();
    await expect(panelPage.getByRole('button', { name: /unreachable/ })).toBeVisible();
    await expect(panelPage.getByText('ERR', { exact: true })).toBeVisible();

    await panelPage.getByRole('button', { name: /error-html/ }).click();
    await expect(panelPage.getByText('请求失败：HTTP 502 Bad Gateway')).toBeVisible();
    await expect(panelPage.locator('pre')).toContainText('upstream unavailable');
  });

  test('9. XHR instance reuse does not leak listeners or stale mocked properties', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('tab', { name: /Mock/ }).click();
    await panelPage.getByRole('button', { name: '新建' }).click();
    await panelPage.getByLabel(/匹配请求/).fill('/api/stats');
    await panelPage.getByLabel(/字段路径/).fill('$.activeStudents');
    await panelPage.getByLabel('替换为').fill('99999');
    await panelPage.getByRole('button', { name: '保存规则' }).click();

    // Reload so the content/main script syncs the new rule, or wait briefly for sync
    await expect
      .poll(async () =>
        demoPage.evaluate(() => {
          return new Promise<{ statsVal: number; userStatus: number; userName: string }>((resolve) => {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', '/api/stats');
            xhr.onload = () => {
              const statsData = JSON.parse(xhr.responseText);
              // Reuse the exact same XMLHttpRequest instance for an unmocked endpoint
              xhr.open('GET', '/api/user');
              xhr.onload = () => {
                const userData = JSON.parse(xhr.responseText);
                resolve({
                  statsVal: statsData.activeStudents,
                  userStatus: xhr.status,
                  userName: userData.name,
                });
              };
              xhr.send();
            };
            xhr.send();
          });
        }),
      )
      .toEqual({ statsVal: 99999, userStatus: 200, userName: '林同学' });

    await panelPage.getByRole('tab', { name: /接口/ }).click();
    // Should only record one new /api/user call (not duplicated by stacked listeners)
    const userRows = panelPage.locator('li button', { hasText: 'user' });
    await expect(userRows).toHaveCount(2); // 1 from initial load + 1 from reused XHR
  });

  test('10. validates bridge payload & redacts sensitive headers by default with explicit opt-in', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    // Send malformed payload over bridge — Side Panel must ignore it and never crash
    await demoPage.evaluate(async () => {
      window.postMessage(
        {
          channel: '__DOM2API_BRIDGE_V1__',
          type: 'DOM2API_API_CAPTURED',
          payload: { id: 'bad-id', pathname: 12345, status: 999 },
        },
        window.location.origin,
      );
      await fetch('/api/auth-check', {
        headers: {
          Authorization: 'Bearer e2e_secret_token_999',
          'X-API-Key': 'e2e_key_888',
        },
      });
    });

    await expect(panelPage.getByText('侧边栏渲染异常')).toHaveCount(0);
    await panelPage.getByRole('tab', { name: /接口/ }).click();
    await expect(panelPage.getByText('bad-id')).toHaveCount(0);

    await panelPage.getByRole('button', { name: /auth-check/ }).click();
    await panelPage.getByRole('tab', { name: '请求信息' }).click();

    await expect(panelPage.getByText('Bearer <REDACTED>')).toBeVisible();
    await expect(panelPage.getByText('e2e_secret_token_999')).toHaveCount(0);

    await panelPage.getByRole('button', { name: '代码' }).click();
    const dialog = panelPage.getByRole('dialog');
    await expect(dialog).toContainText('Bearer <REDACTED>');
    await expect(dialog).toContainText(/x-api-key:\s*<REDACTED>/i);
    await expect(dialog).not.toContainText('e2e_secret_token_999');

    await dialog.getByLabel('包含认证头（明文）').check();
    await expect(dialog).toContainText('e2e_secret_token_999');
    await expect(dialog).toContainText('警告：当前代码包含明文认证头');
  });

  test('11. supports picking and reverse-highlighting elements inside open Shadow DOM', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    // Wait for Shadow DOM card to mount inside #shadow-card-host
    await expect(demoPage.locator('#shadow-card-host .shadow-role')).toBeVisible();

    await panelPage.getByRole('button', { name: /选取$/ }).click();
    await demoPage.bringToFront();
    await demoPage.locator('#shadow-card-host .shadow-role').click();

    await expect(panelPage.getByText('/api/user').first()).toBeVisible();
    await expect(panelPage.getByText('targetRole').first()).toBeVisible();

    // Reverse highlight the same field and verify overlay box is positioned on page
    await panelPage.getByRole('button', { name: '页面标出' }).first().click();
    await expect
      .poll(async () =>
        demoPage.evaluate(() => {
          const root = document.getElementById('dom2api-overlay-root');
          return root?.shadowRoot?.querySelectorAll('.rev-box').length ?? 0;
        }),
      )
      .toBeGreaterThan(0);
  });

  test('12. renders full English UI and toggles live between EN and ZH', async () => {
    const { panelPage } = await openDemoAndPanel(context, sw, extensionId, 'en');

    await expect(panelPage.getByRole('tab', { name: 'Trace' })).toBeVisible();
    await expect(panelPage.getByRole('tab', { name: /APIs/ })).toBeVisible();
    await expect(panelPage.getByRole('button', { name: 'Pick', exact: true })).toBeVisible();

    await panelPage.getByRole('button', { name: 'Switch UI language' }).click();
    await expect(panelPage.getByRole('tab', { name: '查来源' })).toBeVisible();
    await expect(panelPage.getByRole('tab', { name: /接口/ })).toBeVisible();
    await expect(panelPage.getByRole('button', { name: '选取', exact: true })).toBeVisible();

    await panelPage.getByRole('button', { name: '切换界面语言' }).click();
    await expect(panelPage.getByRole('tab', { name: 'Trace' })).toBeVisible();
  });

  test('13. exports configured Mock rules as MSW v2 and Playwright page.route() test code', async () => {
    const { panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await panelPage.getByRole('tab', { name: /Mock/ }).click();
    await panelPage.getByRole('button', { name: '新建' }).click();
    await panelPage.getByLabel(/匹配请求/).fill('/api/jobs');
    await panelPage.getByLabel(/字段路径/).fill('$.data.list[*].salary');
    await panelPage.getByLabel('替换为').fill('"99k"');
    await panelPage.getByRole('button', { name: '保存规则' }).click();

    await panelPage.getByRole('button', { name: '导出 MSW / PW' }).click();
    const dialog = panelPage.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("from 'msw'");
    await expect(dialog).toContainText('patchJsonPath');
    await expect(dialog).toContainText('$.data.list[*].salary');
    await expect(dialog).toContainText('"99k"');

    await dialog.getByRole('tab', { name: 'Playwright' }).click();
    await expect(dialog).toContainText('applyDom2ApiMocks');
    await expect(dialog).toContainText('page.route');
    await expect(dialog).toContainText('route.fulfill');
  });

  test('14. captures fetch SSE (text/event-stream) stream and traces streamed text back to $.text', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    await demoPage.bringToFront();
    await demoPage.locator('#trigger-sse').click();
    await expect(demoPage.locator('#sse-output')).toHaveText('已定位 SSE 流式接口响应！');

    await panelPage.getByRole('tab', { name: /接口/ }).click();
    await expect(panelPage.getByRole('button', { name: /chat-stream/ })).toBeVisible();
    await expect(panelPage.getByText('SSE', { exact: true }).first()).toBeVisible();

    await panelPage.getByRole('tab', { name: /查来源/ }).click();
    await panelPage.getByRole('button', { name: /选取$/ }).click();
    await demoPage.bringToFront();
    await demoPage.locator('#sse-output').click();

    await expect(panelPage.getByText('/api/chat-stream').first()).toBeVisible();
    await expect(panelPage.getByTitle('点击复制 JSONPath：$.text').first()).toBeVisible();
  });

  test('15. captures same-origin <iframe> fetch, picks element inside iframe, and reverse-highlights across frame', async () => {
    const { demoPage, panelPage } = await openDemoAndPanel(context, sw, extensionId);

    const frameLoc = demoPage.frameLocator('#demo-iframe');
    await expect(frameLoc.locator('.iframe-kpi')).toHaveText('42.8%');

    await panelPage.getByRole('tab', { name: /接口/ }).click();
    await expect(panelPage.getByRole('button', { name: /iframe-metrics/ })).toBeVisible();
    await expect(panelPage.getByText('iframe', { exact: true }).first()).toBeVisible();

    await panelPage.getByRole('tab', { name: /查来源/ }).click();
    await panelPage.getByRole('button', { name: /选取$/ }).click();
    await demoPage.bringToFront();
    await frameLoc.locator('.iframe-kpi').click();

    await expect(panelPage.getByText('/api/iframe-metrics').first()).toBeVisible();
    await expect(panelPage.getByText('revenueGrowth').first()).toBeVisible();

    await panelPage.getByRole('button', { name: '页面标出' }).first().click();
    await expect
      .poll(async () =>
        demoPage.evaluate(() => {
          const root = document.getElementById('dom2api-overlay-root');
          return root?.shadowRoot?.querySelectorAll('.rev-box').length ?? 0;
        }),
      )
      .toBeGreaterThan(0);
  });
});
