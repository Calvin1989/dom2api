import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const EXTENSION_PATH = path.join(ROOT_DIR, '.output', 'chrome-mv3');
const INCLUDE_LIVE = process.argv.includes('--live');
const LIVE_ONLY = process.argv.includes('--live-only');
const RUNS = 5;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function fmt(n, digits = 1) {
  return Number.isFinite(n) ? n.toFixed(digits) : 'N/A';
}

function fmtDelta(base, ext, unit = '') {
  const diff = ext - base;
  const sign = diff > 0 ? '+' : '';
  return `${sign}${diff.toFixed(1)}${unit}`;
}

function buildSyntheticPayload(batchIdx, itemsPerBatch = 40) {
  const nowSec = Math.floor(Date.now() / 1000);
  const items = [];
  for (let i = 0; i < itemsPerBatch; i++) {
    const id = batchIdx * itemsPerBatch + i;
    items.push({
      id: `item-${id}`,
      sku: `SKU-${String(id).padStart(6, '0')}`,
      title: `Enterprise Cloud Analytics Record #${id} — Region ${id % 7}`,
      owner: `Owner-${id % 23}`,
      department: ['Platform', 'Data', 'Infra', 'Security', 'Growth'][id % 5],
      status: ['active', 'pending', 'verified', 'archived'][id % 4],
      amountCents: 10000 + id * 137,
      ratio: Number(((id % 97) / 100).toFixed(3)),
      updatedAt: nowSec - (id % 240) * 3600,
      tags: [`tier-${id % 4}`, `zone-${id % 6}`, `cluster-${id % 9}`, `rev-${batchIdx}`],
      description:
        'Synthetic enterprise payload approximating typical dashboard/table JSON responses with nested metadata and numeric metrics.',
      meta: {
        region: ['us-east-1', 'eu-central-1', 'ap-southeast-1'][id % 3],
        latencyMs: 12 + (id % 180),
        retries: id % 3,
      },
    });
  }
  return { code: 0, message: 'ok', batch: batchIdx, data: { total: 1200, items } };
}

function startHeavyServer() {
  const payloads = Array.from({ length: 30 }, (_, i) =>
    JSON.stringify(buildSyntheticPayload(i, 45)),
  );
  const totalJsonKb = Math.round(
    payloads.reduce((sum, s) => sum + Buffer.byteLength(s, 'utf8'), 0) / 1024,
  );
  const ssrData = JSON.stringify({
    props: { pageProps: { initialRows: buildSyntheticPayload(99, 180).data.items } },
  });
  const ssrKb = Math.round(Buffer.byteLength(ssrData, 'utf8') / 1024);
  const framePayload = JSON.stringify(buildSyntheticPayload(200, 15));

  const frameHtml = `<!doctype html>
<html><head><meta charset="utf-8"><style>body{font-family:system-ui;font-size:12px;margin:0;padding:6px}.f-card{display:inline-block;padding:2px 6px;margin:2px;border:1px solid #ddd}</style></head>
<body>
  <div id="f-root">${Array.from({ length: 180 }, (_, i) => `<span class="f-card">Frame-${i}</span>`).join('')}</div>
  <script>
    Promise.all([fetch('/api/frame-data?p=1'), fetch('/api/frame-data?p=2'), fetch('/api/frame-data?p=3')])
      .then(rs => Promise.all(rs.map(r => r.json())))
      .then(ds => {
        const el = document.querySelector('.f-card');
        if (el && ds[0]?.data?.items?.[0]) {
          el.textContent = ds[0].data.items[0].sku;
          el.classList.add('iframe-target');
        }
        window.__FRAME_DONE__ = true;
      });
  </script>
</body></html>`;

  const mainHtml = `<!doctype html>
<html><head><meta charset="utf-8"><title>DOM2API Heavy Perf Benchmark</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 16px; }
  #grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
  .card { border: 1px solid #e5e7eb; padding: 6px; border-radius: 6px; font-size: 11px; }
</style>
</head>
<body>
  <h1>Heavy Enterprise Dashboard (3,000+ DOM nodes, 30 APIs, ${ssrKb} KB SSR)</h1>
  <iframe id="sub-frame" src="/heavy-frame" style="width:100%;height:60px;border:1px solid #d1d5db;margin-bottom:10px;"></iframe>
  <div id="grid"></div>
  <script id="__NEXT_DATA__" type="application/json">${ssrData}</script>
  <script>
    const grid = document.getElementById('grid');
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 500; i++) {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = '<div class="t">Record #' + i + '</div><div class="m">Owner-' + (i % 23) + '</div><div class="p">¥1,234.56</div><div class="r">82.5%</div><div class="s">pending</div>';
      frag.appendChild(card);
    }
    grid.appendChild(frag);

    const tasks = [];
    for (let i = 0; i < 20; i++) {
      tasks.push(fetch('/api/batch/' + i).then(r => r.json()));
    }
    for (let i = 20; i < 30; i++) {
      tasks.push(new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', '/api/batch/' + i);
        xhr.onload = () => resolve(JSON.parse(xhr.responseText));
        xhr.onerror = () => resolve(null);
        xhr.send();
      }));
    }
    Promise.all(tasks).then((all) => {
      const firstCard = document.querySelector('.card .t');
      if (firstCard && all[0]?.data?.items?.[0]) {
        firstCard.textContent = all[0].data.items[0].title;
        firstCard.classList.add('pick-target');
      }
      window.__PERF_DONE__ = true;
    });
  </script>
</body></html>`;

  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      if (u.pathname === '/heavy') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(mainHtml);
        return;
      }
      if (u.pathname === '/heavy-frame') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(frameHtml);
        return;
      }
      if (u.pathname === '/api/frame-data') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(framePayload);
        return;
      }
      const m = u.pathname.match(/^\/api\/batch\/(\d+)$/);
      if (m) {
        const idx = Number(m[1]);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(payloads[idx] ?? payloads[0]);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}/heavy`,
        totalJsonKb,
        ssrKb,
      });
    });
  });
}

async function launchContext(withExtension, userDataDir) {
  const args = [];
  if (withExtension) {
    args.push(`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`);
  }
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    args,
  });
  if (withExtension) {
    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10000 });
    return { ctx, sw, extensionId: new URL(sw.url()).host };
  }
  return { ctx, sw: null, extensionId: null };
}

async function measurePageLoad(ctx, url, waitExpr) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');

  await page.addInitScript(() => {
    window.__LT__ = [];
    try {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__LT__.push({ start: entry.startTime, duration: entry.duration });
        }
      });
      po.observe({ type: 'longtask', buffered: true });
    } catch {}
  });

  const t0 = Date.now();
  await page.goto(url, { waitUntil: waitExpr ? 'load' : 'domcontentloaded', timeout: 30000 });
  if (waitExpr) {
    await page.waitForFunction(waitExpr, null, { timeout: 20000 });
  } else {
    await page.waitForTimeout(2500);
  }
  // Allow async post-load indexing (clone().text() + SSR scan) to settle
  await page.waitForTimeout(1200);
  const wallMs = Date.now() - t0 - 1200;

  await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  const perfMetrics = await cdp.send('Performance.getMetrics');
  const metricMap = Object.fromEntries(perfMetrics.metrics.map((m) => [m.name, m.value]));

  const data = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const lts = window.__LT__ || [];
    const tbt = lts.reduce((sum, x) => sum + Math.max(0, x.duration - 50), 0);
    const maxLt = lts.reduce((m, x) => Math.max(m, x.duration), 0);
    const domNodes = document.querySelectorAll('*').length;
    return {
      dclMs: nav ? nav.domContentLoadedEventEnd : 0,
      loadMs: nav ? nav.loadEventEnd : 0,
      longTaskCount: lts.length,
      maxLongTaskMs: maxLt,
      tbtMs: tbt,
      domNodes,
    };
  });

  await cdp.detach().catch(() => {});
  return {
    page,
    ...data,
    wallMs,
    jsHeapMb: (metricMap.JSHeapUsedSize || 0) / (1024 * 1024),
    scriptDurationMs: (metricMap.ScriptDuration || 0) * 1000,
    taskDurationMs: (metricMap.TaskDuration || 0) * 1000,
  };
}

function summarizeRuns(runs) {
  const keys = [
    'dclMs',
    'loadMs',
    'longTaskCount',
    'maxLongTaskMs',
    'tbtMs',
    'jsHeapMb',
    'scriptDurationMs',
  ];
  const out = {};
  for (const k of keys) {
    out[k] = median(runs.map((r) => r[k]));
  }
  out.domNodes = runs[0]?.domNodes ?? 0;
  return out;
}

function printComparisonTable(title, base, ext) {
  console.log(`\n### ${title}`);
  console.log('| Metric (median) | No Extension | DOM2API Loaded (Panel Closed) | Delta |');
  console.log('| :--- | ---: | ---: | ---: |');
  console.log(`| DOMContentLoaded (ms) | ${fmt(base.dclMs)} | ${fmt(ext.dclMs)} | ${fmtDelta(base.dclMs, ext.dclMs, ' ms')} |`);
  console.log(`| Page Load (ms) | ${fmt(base.loadMs)} | ${fmt(ext.loadMs)} | ${fmtDelta(base.loadMs, ext.loadMs, ' ms')} |`);
  console.log(`| Long Tasks (>50ms) | ${fmt(base.longTaskCount, 0)} | ${fmt(ext.longTaskCount, 0)} | ${fmtDelta(base.longTaskCount, ext.longTaskCount)} |`);
  console.log(`| Max Long Task (ms) | ${fmt(base.maxLongTaskMs)} | ${fmt(ext.maxLongTaskMs)} | ${fmtDelta(base.maxLongTaskMs, ext.maxLongTaskMs, ' ms')} |`);
  console.log(`| Total Blocking Time (ms) | ${fmt(base.tbtMs)} | ${fmt(ext.tbtMs)} | ${fmtDelta(base.tbtMs, ext.tbtMs, ' ms')} |`);
  console.log(`| JS Heap Used after GC (MB) | ${fmt(base.jsHeapMb, 2)} | ${fmt(ext.jsHeapMb, 2)} | ${(ext.jsHeapMb - base.jsHeapMb >= 0 ? '+' : '')}${(ext.jsHeapMb - base.jsHeapMb).toFixed(2)} MB |`);
  console.log(`| CDP Script Duration (ms) | ${fmt(base.scriptDurationMs)} | ${fmt(ext.scriptDurationMs)} | ${fmtDelta(base.scriptDurationMs, ext.scriptDurationMs, ' ms')} |`);
}

async function runSuite(label, url, runs, waitExpr) {
  const baseRuns = [];
  const extRuns = [];

  // 1 discarded warmup pass to reduce cold OS/Chromium startup skew
  const warmTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dom2api-perf-warm-'));
  const { ctx: warmCtx } = await launchContext(false, warmTmp);
  try {
    const wm = await measurePageLoad(warmCtx, url, waitExpr);
    await wm.page.close();
  } finally {
    await warmCtx.close().catch(() => {});
    fs.rmSync(warmTmp, { recursive: true, force: true });
  }

  for (let i = 0; i < runs; i++) {
    const runOne = async (withExt) => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `dom2api-perf-${withExt ? 'ext' : 'base'}-`));
      const { ctx } = await launchContext(withExt, tmp);
      try {
        const m = await measurePageLoad(ctx, url, waitExpr);
        await m.page.close();
        return m;
      } finally {
        await ctx.close().catch(() => {});
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    };

    // Alternate execution order across iterations to avoid thermal/cache bias
    if (i % 2 === 0) {
      baseRuns.push(await runOne(false));
      extRuns.push(await runOne(true));
    } else {
      extRuns.push(await runOne(true));
      baseRuns.push(await runOne(false));
    }
  }

  const baseSum = summarizeRuns(baseRuns);
  const extSum = summarizeRuns(extRuns);
  printComparisonTable(`${label} (${runs} runs, ${baseSum.domNodes} DOM nodes)`, baseSum, extSum);
  return { baseSum, extSum, baseRuns, extRuns };
}

async function measureActiveInteraction(url) {
  const tmpExt = fs.mkdtempSync(path.join(os.tmpdir(), 'dom2api-perf-active-'));
  const { ctx, sw, extensionId } = await launchContext(true, tmpExt);
  try {
    const m = await measurePageLoad(ctx, url, () => Boolean(window.__PERF_DONE__));
    const demoPage = m.page;
    await demoPage.bringToFront();
    const demoTabId = await sw.evaluate(async () => {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0]?.id ?? null;
    });

    const panelPage = await ctx.newPage();
    await panelPage.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}&lang=en`);
    await panelPage.getByRole('tab', { name: 'Trace' }).waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(300);

    // 1. Element pick + trace latency
    await panelPage.getByRole('button', { name: 'Pick', exact: true }).click();
    await demoPage.bringToFront();
    const pickStart = performance.now();
    await demoPage.locator('.pick-target').click();
    await panelPage.getByText('Best match').waitFor({ state: 'visible' });
    const pickMs = performance.now() - pickStart;

    // 2. Full reverse highlight scan across 3,000+ nodes + same-origin iframe
    const hlStart = performance.now();
    await panelPage.getByRole('button', { name: 'Highlight' }).first().click();
    await panelPage.getByRole('button', { name: /Highlighted \(\d+\)/ }).waitFor({ state: 'visible' });
    const highlightMs = performance.now() - hlStart;

    // 3. Heap before vs after CLEAR_APIS
    const cdp = await ctx.newCDPSession(demoPage);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    const beforeClear = Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]),
    );

    await panelPage.getByRole('button', { name: 'Clear captured requests' }).click();
    await panelPage.waitForTimeout(300);
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    const afterClear = Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]),
    );
    await cdp.detach().catch(() => {});

    const heapBeforeMb = (beforeClear.JSHeapUsedSize || 0) / (1024 * 1024);
    const heapAfterMb = (afterClear.JSHeapUsedSize || 0) / (1024 * 1024);

    console.log('\n### Active Debugging Overhead (3,000+ DOM nodes, 30 APIs + SSR + iframe)');
    console.log('| Action | Observed |');
    console.log('| :--- | ---: |');
    console.log(`| Single element pick → panel match rendered | ${fmt(pickMs)} ms |`);
    console.log(`| Reverse highlight scan (3,000+ nodes + iframe) | ${fmt(highlightMs)} ms |`);
    console.log(`| Host JS Heap before / after Clear APIs (GC) | ${fmt(heapBeforeMb, 2)} MB → ${fmt(heapAfterMb, 2)} MB |`);
  } finally {
    await ctx.close().catch(() => {});
    fs.rmSync(tmpExt, { recursive: true, force: true });
  }
}

async function main() {
  if (!fs.existsSync(EXTENSION_PATH)) {
    throw new Error('Build the extension first with `pnpm build`');
  }

  const { server, url, totalJsonKb, ssrKb } = await startHeavyServer();
  try {
    if (!LIVE_ONLY) {
      console.log(
        `Synthetic Heavy SPA: 3,000+ DOM nodes · 30 API calls (~${totalJsonKb} KB JSON) · ~${ssrKb} KB __NEXT_DATA__ · 1 same-origin iframe`,
      );
      await runSuite('Synthetic Heavy SPA', url, RUNS, () => Boolean(window.__PERF_DONE__));
      await measureActiveInteraction(url);
    }

    if (INCLUDE_LIVE || LIVE_ONLY) {
      await runSuite(
        'Live Public Site (crates.io/crates/serde)',
        'https://crates.io/crates/serde',
        3,
        null,
      );
    }
  } finally {
    server.close();
  }
}

await main();
