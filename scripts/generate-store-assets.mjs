import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const EXTENSION_PATH = path.join(ROOT_DIR, '.output', 'chrome-mv3');
const ASSETS_DIR = path.join(ROOT_DIR, 'docs', 'assets');
const STORE_DIR = path.join(ROOT_DIR, 'docs', 'store');
const DEMO_PORT = '4176';
const DEMO_URL = `http://127.0.0.1:${DEMO_PORT}/`;

async function waitForServer(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Demo server did not start at ${url}`);
}

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

function buildScreenshotHtml({ headline, subtitle, badge, imgB64, accent }) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        width: 1280px;
        height: 800px;
        overflow: hidden;
        background:
          radial-gradient(circle at 12% 8%, ${accent}33, transparent 42%),
          radial-gradient(circle at 88% 92%, rgba(14, 165, 233, 0.22), transparent 44%),
          linear-gradient(145deg, #090e1a 0%, #0f172a 55%, #111827 100%);
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        color: #f8fafc;
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 34px 42px 26px;
        gap: 20px;
      }
      .header {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 20px;
      }
      .text {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        align-self: flex-start;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: #e2e8f0;
        background: ${accent}30;
        border: 1px solid ${accent}80;
        padding: 4px 10px;
        border-radius: 999px;
      }
      h1 {
        font-size: 32px;
        line-height: 1.15;
        font-weight: 800;
        letter-spacing: -0.025em;
        color: #ffffff;
      }
      p {
        font-size: 16px;
        color: #94a3b8;
        font-weight: 500;
      }
      .brand-mark {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 16px;
        font-weight: 700;
        color: #e2e8f0;
        background: rgba(30, 41, 59, 0.72);
        border: 1px solid rgba(148, 163, 184, 0.24);
        padding: 8px 14px;
        border-radius: 12px;
        flex-shrink: 0;
      }
      .stage {
        width: 1120px;
        height: 620px;
        border-radius: 14px;
        overflow: hidden;
        border: 1px solid rgba(148, 163, 184, 0.28);
        box-shadow: 0 28px 60px rgba(0, 0, 0, 0.55);
        background: #0f172a;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .stage img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center top;
        display: block;
      }
    </style>
  </head>
  <body>
    <div class="header">
      <div class="text">
        <span class="badge">${badge}</span>
        <h1>${headline}</h1>
        <p>${subtitle}</p>
      </div>
      <div class="brand-mark">DOM2API &middot; Chrome MV3</div>
    </div>
    <div class="stage">
      <img src="data:image/png;base64,${imgB64}" />
    </div>
  </body>
</html>`;
}

function buildPromoTileHtml(iconB64) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        width: 440px;
        height: 280px;
        overflow: hidden;
        background:
          radial-gradient(circle at 18% 16%, rgba(37,99,235,0.42), transparent 52%),
          radial-gradient(circle at 86% 84%, rgba(217,119,6,0.28), transparent 48%),
          linear-gradient(140deg, #090e1a 0%, #0f172a 60%, #111827 100%);
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
        color: #f8fafc;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 28px 30px;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 14px;
      }
      .top img {
        width: 56px;
        height: 56px;
        border-radius: 14px;
        box-shadow: 0 10px 24px rgba(37, 99, 235, 0.35);
      }
      .name {
        font-size: 32px;
        font-weight: 800;
        letter-spacing: -0.03em;
        color: #ffffff;
      }
      .ver {
        display: inline-block;
        margin-top: 2px;
        font-size: 11px;
        font-weight: 700;
        color: #93c5fd;
        letter-spacing: 0.04em;
      }
      .tagline {
        font-size: 19px;
        line-height: 1.32;
        font-weight: 700;
        color: #e2e8f0;
      }
      .tagline span { color: #38bdf8; }
      .pills {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .pill {
        font-size: 11.5px;
        font-weight: 600;
        color: #e2e8f0;
        background: rgba(30, 41, 59, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.28);
        padding: 5px 10px;
        border-radius: 8px;
      }
      .pill.amber {
        background: rgba(217, 119, 6, 0.2);
        border-color: rgba(251, 191, 36, 0.4);
        color: #fde68a;
      }
    </style>
  </head>
  <body>
    <div class="top">
      <img src="data:image/png;base64,${iconB64}" />
      <div>
        <div class="name">DOM2API</div>
        <div class="ver">CHROME MANIFEST V3 &middot; LOCAL-FIRST</div>
      </div>
    </div>
    <div class="tagline">
      Click any element &rarr; trace exact <span>backend API &amp; JSONPath</span>
    </div>
    <div class="pills">
      <span class="pill">Fetch / XHR / SSE / SSR</span>
      <span class="pill amber">In-Place Mock</span>
      <span class="pill">MSW &amp; Playwright</span>
    </div>
  </body>
</html>`;
}

async function captureReverseHighlightPair() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dom2api-store-hl-'));
  const userDataDir = path.join(tempDir, 'profile');
  const serverProc = spawn('node', ['demo/server.mjs'], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT: DEMO_PORT },
    stdio: 'ignore',
  });

  let ctx;
  try {
    await waitForServer(DEMO_URL);
    ctx = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
      ],
    });

    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const extensionId = new URL(sw.url()).host;

    const demoPage = await ctx.newPage();
    await demoPage.setViewportSize({ width: 780, height: 620 });
    await demoPage.goto(DEMO_URL, { waitUntil: 'domcontentloaded' });
    await demoPage.locator('.job-card').first().waitFor({ state: 'visible' });
    await demoPage.bringToFront();

    const demoTabId = await sw.evaluate(async () => {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0]?.id ?? null;
    });

    const panelPage = await ctx.newPage();
    await panelPage.setViewportSize({ width: 400, height: 620 });
    await panelPage.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}&lang=en`);
    await panelPage.getByRole('tab', { name: 'Trace' }).waitFor({ state: 'visible' });

    await panelPage.getByRole('button', { name: 'Pick', exact: true }).click();
    await demoPage.bringToFront();
    await demoPage.locator('.salary', { hasText: '15k-24k' }).first().click();
    await panelPage.getByText('Best match').waitFor({ state: 'visible' });
    await panelPage.getByRole('button', { name: 'Highlight' }).first().click();
    await panelPage.getByRole('button', { name: /Highlighted \(\d+\)/ }).waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(300);

    const pBuf = await demoPage.screenshot({ type: 'png' });
    const sBuf = await panelPage.screenshot({ type: 'png' });

    const helper = await ctx.newPage();
    await helper.setViewportSize({ width: 1224, height: 656 });
    await helper.setContent(`<!doctype html>
      <html><head><style>
        *{box-sizing:border-box;margin:0;padding:0}
        body{width:1224px;height:656px;background:#0f172a;display:flex;gap:12px;padding:18px 16px;}
        .pane{border-radius:10px;overflow:hidden;border:1px solid rgba(148,163,184,0.28);background:#fff;box-shadow:0 12px 28px rgba(0,0,0,0.38)}
        .l{width:780px;height:620px} .r{width:400px;height:620px}
        img{width:100%;height:100%;display:block;object-fit:none;object-position:top left}
      </style></head><body>
        <div class="pane l"><img src="data:image/png;base64,${pBuf.toString('base64')}" /></div>
        <div class="pane r"><img src="data:image/png;base64,${sBuf.toString('base64')}" /></div>
      </body></html>`, { waitUntil: 'load' });
    return (await helper.screenshot({ type: 'png' })).toString('base64');
  } finally {
    await ctx?.close().catch(() => {});
    serverProc.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function main() {
  if (!fs.existsSync(EXTENSION_PATH)) {
    throw new Error('Build the extension first with `pnpm build`');
  }
  fs.mkdirSync(STORE_DIR, { recursive: true });

  const hlBase64 = await captureReverseHighlightPair();
  const traceBase64 = fs.readFileSync(path.join(ASSETS_DIR, 'preview-trace.png')).toString('base64');
  const mockBase64 = fs.readFileSync(path.join(ASSETS_DIR, 'preview-mock.png')).toString('base64');
  const exportBase64 = fs.readFileSync(path.join(ASSETS_DIR, 'preview-export.png')).toString('base64');
  const iconBase64 = fs.readFileSync(path.join(ROOT_DIR, 'public', 'icon', '128.png')).toString('base64');

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

    const slides = [
      {
        file: '01-trace-api.png',
        badge: 'Element -> API Tracing',
        headline: 'Click Any Element to Trace Its Backend API & JSONPath',
        subtitle: 'Matches formatted prices, shorthands (15k-24k, 33.8万), percentages, relative dates, SSR & SSE streams.',
        imgB64: traceBase64,
        accent: '#2563eb',
      },
      {
        file: '02-reverse-highlight.png',
        badge: 'Reverse Highlight',
        headline: 'Highlight API -> DOM Across Lists, Shadow DOM & iframes',
        subtitle: 'Automatically generalizes array indices (list[*]) to frame every rendered node fed by a field.',
        imgB64: hlBase64,
        accent: '#0ea5e9',
      },
      {
        file: '03-inplace-mock.png',
        badge: 'Origin-Scoped Mock',
        headline: 'Patch Responses In-Place with Wildcard [*] & Local Bypass',
        subtitle: 'Simulate empty states, HTTP errors, and slow networks without touching backend code.',
        imgB64: mockBase64,
        accent: '#d97706',
      },
      {
        file: '04-msw-playwright.png',
        badge: 'Debug -> Tests',
        headline: 'Export Verified Mocks to MSW v2 & Playwright Handlers',
        subtitle: '1-click TypeScript export for automated unit tests, Storybook, and E2E suites.',
        imgB64: exportBase64,
        accent: '#10b981',
      },
    ];

    for (const s of slides) {
      await page.setContent(buildScreenshotHtml(s), { waitUntil: 'load' });
      const outPath = path.join(STORE_DIR, s.file);
      await page.screenshot({ path: outPath, type: 'png', omitBackground: false });
      const sz = readPngSize(outPath);
      console.log(`Generated ${s.file}: ${sz.width}x${sz.height} (${Math.round(sz.bytes / 1024)} KB)`);
    }

    await page.setViewportSize({ width: 440, height: 280 });
    await page.setContent(buildPromoTileHtml(iconBase64), { waitUntil: 'load' });
    const promoPath = path.join(STORE_DIR, 'promo-tile-440x280.png');
    await page.screenshot({ path: promoPath, type: 'png', omitBackground: false });
    const pSz = readPngSize(promoPath);
    console.log(`Generated promo-tile-440x280.png: ${pSz.width}x${pSz.height} (${Math.round(pSz.bytes / 1024)} KB)`);
  } finally {
    await browser.close();
  }
}

await main();
