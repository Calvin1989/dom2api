import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const EXTENSION_PATH = path.join(ROOT_DIR, '.output', 'chrome-mv3');
const ASSETS_DIR = path.join(ROOT_DIR, 'docs', 'assets');
const DEMO_PORT = '4175';
const DEMO_URL = `http://127.0.0.1:${DEMO_PORT}/`;

const STAGE_WIDTH = 1224;
const STAGE_HEIGHT = 704;
const PAGE_WIDTH = 780;
const PAGE_HEIGHT = 620;
const PANEL_WIDTH = 400;
const PANEL_HEIGHT = 620;

const STEP_LABELS = ['Trace', 'Highlight', 'SSE', 'CodeGen', 'Mock', 'MSW / PW'];

/**
 * Weighted Median-Cut quantization into up to 256 RGB colors for crisp UI screenshots.
 */
function buildAdaptivePaletteAndIndices(rgba, width, height, maxColors = 256) {
  const n = width * height;
  const freqMap = new Map();
  for (let i = 0; i < n; i++) {
    const off = i * 4;
    const key = (rgba[off] << 16) | (rgba[off + 1] << 8) | rgba[off + 2];
    freqMap.set(key, (freqMap.get(key) ?? 0) + 1);
  }

  const uniqueColors = [];
  for (const [key, count] of freqMap) {
    uniqueColors.push({
      key,
      r: (key >> 16) & 0xff,
      g: (key >> 8) & 0xff,
      b: key & 0xff,
      count,
    });
  }

  const makeBox = (items) => {
    let minR = 255;
    let maxR = 0;
    let minG = 255;
    let maxG = 0;
    let minB = 255;
    let maxB = 0;
    let totalCount = 0;
    for (const c of items) {
      if (c.r < minR) minR = c.r;
      if (c.r > maxR) maxR = c.r;
      if (c.g < minG) minG = c.g;
      if (c.g > maxG) maxG = c.g;
      if (c.b < minB) minB = c.b;
      if (c.b > maxB) maxB = c.b;
      totalCount += c.count;
    }
    const rRange = maxR - minR;
    const gRange = maxG - minG;
    const bRange = maxB - minB;
    const maxRange = Math.max(rRange, gRange, bRange);
    const axis = maxRange === rRange ? 'r' : maxRange === gRange ? 'g' : 'b';
    return {
      items,
      totalCount,
      maxRange,
      axis,
      score: items.length <= 1 || maxRange === 0 ? 0 : maxRange * Math.log2(totalCount + 1),
    };
  };

  const boxes = [makeBox(uniqueColors)];
  while (boxes.length < maxColors) {
    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].score > bestScore) {
        bestScore = boxes[i].score;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;

    const target = boxes[bestIdx];
    const items = target.items;
    const axis = target.axis;
    items.sort((a, b) => a[axis] - b[axis]);

    const halfCount = target.totalCount / 2;
    let acc = 0;
    let split = 1;
    for (let i = 0; i < items.length - 1; i++) {
      acc += items[i].count;
      split = i + 1;
      if (acc >= halfCount) break;
    }

    const left = makeBox(items.slice(0, split));
    const right = makeBox(items.slice(split));
    boxes.splice(bestIdx, 1, left, right);
  }

  const palette = new Uint8Array(256 * 3);
  const colorCount = Math.min(256, boxes.length);
  for (let i = 0; i < colorCount; i++) {
    const items = boxes[i].items;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;
    for (const c of items) {
      rSum += c.r * c.count;
      gSum += c.g * c.count;
      bSum += c.b * c.count;
      weightSum += c.count;
    }
    const po = i * 3;
    palette[po] = Math.round(rSum / weightSum);
    palette[po + 1] = Math.round(gSum / weightSum);
    palette[po + 2] = Math.round(bSum / weightSum);
  }

  const keyToIndex = new Map();
  for (const c of uniqueColors) {
    let best = 0;
    let minDist = Infinity;
    for (let p = 0; p < colorCount; p++) {
      const po = p * 3;
      const dr = c.r - palette[po];
      const dg = c.g - palette[po + 1];
      const db = c.b - palette[po + 2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < minDist) {
        minDist = dist;
        best = p;
        if (dist === 0) break;
      }
    }
    keyToIndex.set(c.key, best);
  }

  const indices = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const off = i * 4;
    const key = (rgba[off] << 16) | (rgba[off + 1] << 8) | rgba[off + 2];
    indices[i] = keyToIndex.get(key) ?? 0;
  }

  return { palette, indices };
}

function lzwEncode(indices) {
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const chunks = [];
  let bitBuf = 0;
  let bitCount = 0;
  let curBytes = [];

  const pushByte = (byte) => {
    curBytes.push(byte);
    if (curBytes.length === 255) {
      chunks.push(Buffer.from([255, ...curBytes]));
      curBytes = [];
    }
  };

  const writeBits = (code, size) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      pushByte(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  let dict = new Map();
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const resetDict = () => {
    dict = new Map();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeBits(clearCode, codeSize);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const combined = (prefix << 12) | k;
    const hit = dict.get(combined);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(combined, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        writeBits(clearCode, codeSize);
        resetDict();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (bitCount > 0) {
    pushByte(bitBuf & 0xff);
  }
  if (curBytes.length > 0) {
    chunks.push(Buffer.from([curBytes.length, ...curBytes]));
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function encodeLocalPaletteGif(frames, width, height) {
  const out = [];
  // Logical Screen Descriptor: no global color table (0x70 = 8-bit color resolution)
  const header = Buffer.alloc(13);
  header.write('GIF89a', 0, 'ascii');
  header.writeUInt16LE(width, 6);
  header.writeUInt16LE(height, 8);
  header[10] = 0x70;
  out.push(header);

  // Netscape 2.0 infinite loop extension
  out.push(
    Buffer.from([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00,
    ]),
  );

  for (const frame of frames) {
    const gce = Buffer.alloc(8);
    gce[0] = 0x21;
    gce[1] = 0xf9;
    gce[2] = 0x04;
    gce.writeUInt16LE(frame.delayCs, 4);
    out.push(gce);

    const imgDesc = Buffer.alloc(10);
    imgDesc[0] = 0x2c;
    imgDesc.writeUInt16LE(width, 5);
    imgDesc.writeUInt16LE(height, 7);
    imgDesc[9] = 0x87; // Local Color Table enabled (2^(7+1) = 256 colors)
    out.push(imgDesc);

    out.push(Buffer.from(frame.palette));
    out.push(Buffer.from([8]));
    out.push(lzwEncode(frame.indices));
  }

  out.push(Buffer.from([0x3b]));
  return Buffer.concat(out);
}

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

function buildCompositeHtml(pageB64, panelB64, activeIdx, caption) {
  const pillsHtml = STEP_LABELS.map((label, idx) => {
    const active = idx === activeIdx;
    return `<span class="step-pill ${active ? 'active' : ''}">${idx + 1}. ${label}</span>`;
  }).join('');

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        width: ${STAGE_WIDTH}px;
        height: ${STAGE_HEIGHT}px;
        overflow: hidden;
        background:
          radial-gradient(circle at 12% 10%, rgba(37,99,235,0.18), transparent 45%),
          radial-gradient(circle at 88% 92%, rgba(14,165,233,0.14), transparent 45%),
          linear-gradient(135deg, #0B1120 0%, #0F172A 55%, #111827 100%);
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        display: flex;
        flex-direction: column;
        padding: 14px 16px 16px;
        gap: 10px;
      }
      .topbar {
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 0 14px;
        border-radius: 10px;
        background: rgba(30, 41, 59, 0.92);
        border: 1px solid rgba(148, 163, 184, 0.24);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
      }
      .left-meta {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        flex: 1;
      }
      .lights {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .dot { width: 10px; height: 10px; border-radius: 50%; }
      .dot.r { background: #EF4444; }
      .dot.y { background: #F59E0B; }
      .dot.g { background: #10B981; }
      .caption {
        color: #F8FAFC;
        font-size: 13.5px;
        font-weight: 600;
        letter-spacing: -0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .steps {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
      }
      .step-pill {
        font-size: 11px;
        font-weight: 600;
        padding: 3px 8px;
        border-radius: 999px;
        color: #94A3B8;
        background: rgba(15, 23, 42, 0.65);
        border: 1px solid rgba(148, 163, 184, 0.16);
      }
      .step-pill.active {
        color: #FFFFFF;
        background: #2563EB;
        border-color: #60A5FA;
        box-shadow: 0 0 12px rgba(37, 99, 235, 0.45);
      }
      .panes {
        flex: 1;
        display: flex;
        gap: 12px;
        min-height: 0;
      }
      .pane {
        background: #FFFFFF;
        border-radius: 10px;
        overflow: hidden;
        border: 1px solid rgba(148, 163, 184, 0.28);
        box-shadow: 0 14px 32px rgba(0, 0, 0, 0.4);
      }
      .pane-left { width: ${PAGE_WIDTH}px; height: ${PAGE_HEIGHT}px; }
      .pane-right { width: ${PANEL_WIDTH}px; height: ${PANEL_HEIGHT}px; }
      img { width: 100%; height: 100%; display: block; object-fit: none; object-position: top left; }
    </style>
  </head>
  <body>
    <div class="topbar">
      <div class="left-meta">
        <div class="lights"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span></div>
        <div class="caption">${caption}</div>
      </div>
      <div class="steps">${pillsHtml}</div>
    </div>
    <div class="panes">
      <div class="pane pane-left"><img src="data:image/png;base64,${pageB64}" /></div>
      <div class="pane pane-right"><img src="data:image/png;base64,${panelB64}" /></div>
    </div>
  </body>
</html>`;
}

async function main() {
  if (!fs.existsSync(EXTENSION_PATH)) {
    throw new Error('Build the extension first with `pnpm build`');
  }

  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dom2api-assets-'));
  const userDataDir = path.join(tempDir, 'profile');

  const serverProc = spawn('node', ['demo/server.mjs'], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT: DEMO_PORT },
    stdio: 'ignore',
  });

  let context;
  let retinaBrowser;
  try {
    await waitForServer(DEMO_URL);

    context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
      ],
    });

    retinaBrowser = await chromium.launch();
    const retinaPage = await retinaBrowser.newPage({
      viewport: { width: STAGE_WIDTH, height: STAGE_HEIGHT },
      deviceScaleFactor: 2,
    });

    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker');
    const extensionId = new URL(sw.url()).host;

    const demoPage = await context.newPage();
    await demoPage.setViewportSize({ width: PAGE_WIDTH, height: PAGE_HEIGHT });
    await demoPage.goto(DEMO_URL, { waitUntil: 'domcontentloaded' });
    await demoPage.locator('.job-card').first().waitFor({ state: 'visible' });
    await demoPage.locator('.stat-val').first().waitFor({ state: 'visible' });
    await demoPage.bringToFront();

    const demoTabId = await sw.evaluate(async () => {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0]?.id ?? null;
    });

    const panelPage = await context.newPage();
    await panelPage.setViewportSize({ width: PANEL_WIDTH, height: PANEL_HEIGHT });
    await panelPage.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}&lang=en`);
    await panelPage.getByRole('tab', { name: 'Trace' }).waitFor({ state: 'visible' });

    const helperPage = await context.newPage();
    await helperPage.setViewportSize({ width: STAGE_WIDTH, height: STAGE_HEIGHT });

    const capturedFrames = [];

    const captureStep = async (stepIdx, caption, { saveAs, delayCs = 220 } = {}) => {
      const pBuf = await demoPage.screenshot({ type: 'png' });
      const sBuf = await panelPage.screenshot({ type: 'png' });
      const html = buildCompositeHtml(
        pBuf.toString('base64'),
        sBuf.toString('base64'),
        stepIdx,
        caption,
      );

      await helperPage.setContent(html, { waitUntil: 'load' });
      const compositeB64 = (await helperPage.screenshot({ type: 'png' })).toString('base64');

      // Exact 1:1 RGBA pixels at STAGE_WIDTH x STAGE_HEIGHT (zero resampling blur)
      const rgbaB64 = await helperPage.evaluate(async (srcB64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${srcB64}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < data.length; i += chunk) {
          bin += String.fromCharCode(...data.subarray(i, i + chunk));
        }
        return btoa(bin);
      }, compositeB64);

      const rgba = Buffer.from(rgbaB64, 'base64');
      const { palette, indices } = buildAdaptivePaletteAndIndices(rgba, STAGE_WIDTH, STAGE_HEIGHT);
      capturedFrames.push({ palette, indices, delayCs });

      if (saveAs) {
        await retinaPage.setContent(html, { waitUntil: 'load' });
        await retinaPage.screenshot({ path: path.join(ASSETS_DIR, saveAs), type: 'png' });
      }
    };

    // Frame 1: Pick "15k-24k" -> exact API & JSONPath match
    await panelPage.getByRole('button', { name: 'Pick', exact: true }).click();
    await demoPage.bringToFront();
    await demoPage.locator('.salary', { hasText: '15k-24k' }).first().click();
    await panelPage.getByText('Best match').waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(250);
    await captureStep(
      0,
      'Pick formatted "15k-24k" -> traces GET /api/jobs $.data.list[0].salaryMin',
      { saveAs: 'preview-trace.png', delayCs: 230 },
    );

    // Frame 2: Reverse Highlight (API -> DOM)
    await panelPage.getByRole('button', { name: 'Highlight' }).first().click();
    await panelPage.getByRole('button', { name: /Highlighted \(\d+\)/ }).waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(250);
    await captureStep(
      1,
      'Reverse highlight API -> DOM across all matching job cards',
      { delayCs: 200 },
    );
    await panelPage.getByRole('button', { name: /Highlighted \(\d+\)/ }).click();

    // Frame 3: SSE Streaming response capture & tracing
    await demoPage.bringToFront();
    await demoPage.locator('#trigger-sse').scrollIntoViewIfNeeded();
    await demoPage.locator('#trigger-sse').click();
    await demoPage.locator('#sse-output', { hasText: '已定位 SSE 流式接口响应' }).waitFor({ state: 'visible' });
    await panelPage.getByRole('button', { name: 'Pick', exact: true }).click();
    await demoPage.bringToFront();
    await demoPage.locator('#sse-output').click();
    await panelPage.getByText('/api/chat-stream').first().waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(250);
    await captureStep(
      2,
      'Capture fetch SSE (text/event-stream) chunks & trace streamed text -> $.text',
      { delayCs: 220 },
    );
    await demoPage.evaluate(() => window.scrollTo(0, 0));

    // Frame 4: Redacted Code Export
    await demoPage.evaluate(async () => {
      await fetch('/api/auth-check', {
        headers: {
          Authorization: 'Bearer demo_token_secret_123',
          'X-API-Key': 'demo_api_key_456',
        },
      });
    });
    await panelPage.bringToFront();
    await panelPage.getByRole('tab', { name: /APIs/ }).click();
    await panelPage.getByRole('button', { name: /auth-check/ }).click();
    await panelPage.getByRole('button', { name: 'Code' }).click();
    await panelPage.getByRole('dialog').waitFor({ state: 'visible' });
    await panelPage.waitForFunction(() => {
      const visible = [...document.querySelectorAll('[role="dialog"]')].find(
        (el) => !el.closest('[hidden]'),
      );
      return Boolean(
        visible &&
          getComputedStyle(visible).opacity === '1' &&
          visible.parentElement &&
          getComputedStyle(visible.parentElement).opacity === '1',
      );
    });
    await panelPage.waitForTimeout(150);
    await captureStep(
      3,
      'Export clean cURL / fetch / Python with auth headers <REDACTED> by default',
      { delayCs: 210 },
    );

    // Frame 5: In-Place Wildcard Mock [*] + Amber Banner
    await panelPage.getByRole('button', { name: 'Close' }).click();
    await panelPage.getByRole('tab', { name: 'Mock' }).click();
    await panelPage.getByRole('button', { name: 'New' }).click();
    await panelPage.getByLabel(/Match request/).fill('/api/jobs');
    await panelPage.getByLabel(/JSONPath/).fill('$.data.list[*].title');
    await panelPage.getByLabel('Replace with').fill('"Mocked Role — In-Place MV3 Override"');
    await panelPage.getByRole('button', { name: 'Save rule' }).click();
    await panelPage.getByRole('button', { name: 'Reload' }).click();
    await demoPage.locator('.job-title', { hasText: 'Mocked Role' }).first().waitFor({ state: 'visible' });
    await panelPage.getByText(/served Mock data/).waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(250);
    await captureStep(
      4,
      'Wildcard [*] Mock patches live responses in-place with amber reminder',
      { saveAs: 'preview-mock.png', delayCs: 230 },
    );

    // Frame 6: Export Mock Rules as MSW v2 / Playwright page.route() code
    await panelPage.bringToFront();
    await panelPage.getByRole('button', { name: 'Export MSW / PW' }).click();
    await panelPage.getByRole('dialog').waitFor({ state: 'visible' });
    await panelPage.waitForFunction(() => {
      const visible = [...document.querySelectorAll('[role="dialog"]')].find(
        (el) => !el.closest('[hidden]'),
      );
      return Boolean(
        visible &&
          getComputedStyle(visible).opacity === '1' &&
          visible.parentElement &&
          getComputedStyle(visible.parentElement).opacity === '1',
      );
    });
    await panelPage.waitForTimeout(150);
    await captureStep(
      5,
      'Export verified Mock rules directly to typed MSW v2 or Playwright handlers',
      { saveAs: 'preview-export.png', delayCs: 260 },
    );

    const gifOut = path.join(ASSETS_DIR, 'demo.gif');
    fs.writeFileSync(gifOut, encodeLocalPaletteGif(capturedFrames, STAGE_WIDTH, STAGE_HEIGHT));

    const gifKb = Math.round(fs.statSync(gifOut).size / 1024);
    console.log(
      `Generated ${STAGE_WIDTH}x${STAGE_HEIGHT} adaptive demo.gif (${gifKb} KB), preview-trace.png, preview-mock.png, preview-export.png`,
    );
  } finally {
    await retinaBrowser?.close().catch(() => {});
    await context?.close().catch(() => {});
    serverProc.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

await main();
