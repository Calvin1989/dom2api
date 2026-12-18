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

function buildWebPalette() {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  // 6x6x6 RGB cube (216 colors)
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = Math.round((r * 255) / 5);
        palette[idx++] = Math.round((g * 255) / 5);
        palette[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  // 40 grayscale shades for crisp UI text & borders
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i * 255) / 39);
    palette[idx++] = v;
    palette[idx++] = v;
    palette[idx++] = v;
  }
  return palette;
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

async function renderCompositeFrame(helperPage, pageImgPath, panelImgPath, caption, outPath) {
  const pageB64 = fs.readFileSync(pageImgPath).toString('base64');
  const panelB64 = fs.readFileSync(panelImgPath).toString('base64');

  await helperPage.setViewportSize({ width: 1240, height: 730 });
  await helperPage.setContent(`
    <!doctype html>
    <html>
      <head>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            width: 1240px;
            height: 730px;
            background: #0F172A;
            font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
            display: flex;
            flex-direction: column;
            padding: 14px;
            gap: 12px;
          }
          .caption {
            height: 36px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 14px;
            border-radius: 10px;
            background: #1E293B;
            border: 1px solid rgba(148, 163, 184, 0.22);
            color: #F8FAFC;
            font-size: 14px;
            font-weight: 600;
          }
          .badge {
            font-size: 11.5px;
            font-weight: 600;
            color: #93C5FD;
            background: rgba(37, 99, 235, 0.22);
            border: 1px solid rgba(96, 165, 250, 0.35);
            padding: 3px 10px;
            border-radius: 999px;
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
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
          }
          .pane-left { width: 800px; height: 654px; }
          .pane-right { width: 400px; height: 654px; }
          img { width: 100%; height: 100%; object-fit: cover; object-position: top left; display: block; }
        </style>
      </head>
      <body>
        <div class="caption">
          <span>${caption}</span>
          <span class="badge">DOM2API · Chrome MV3</span>
        </div>
        <div class="panes">
          <div class="pane pane-left"><img src="data:image/png;base64,${pageB64}" /></div>
          <div class="pane pane-right"><img src="data:image/png;base64,${panelB64}" /></div>
        </div>
      </body>
    </html>
  `);

  await helperPage.screenshot({ path: outPath });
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

    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker');
    const extensionId = new URL(sw.url()).host;

    const demoPage = await context.newPage();
    await demoPage.setViewportSize({ width: 800, height: 654 });
    await demoPage.goto(DEMO_URL, { waitUntil: 'domcontentloaded' });
    await demoPage.locator('.job-card').first().waitFor({ state: 'visible' });
    await demoPage.locator('.stat-val').first().waitFor({ state: 'visible' });
    await demoPage.bringToFront();

    const demoTabId = await sw.evaluate(async () => {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0]?.id ?? null;
    });

    const panelPage = await context.newPage();
    await panelPage.setViewportSize({ width: 400, height: 654 });
    await panelPage.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}&lang=en`);
    await panelPage.getByRole('tab', { name: 'Trace' }).waitFor({ state: 'visible' });

    const helperPage = await context.newPage();

    const capturePair = async (idx, caption, saveAsName) => {
      const pImg = path.join(tempDir, `page-${idx}.png`);
      const sImg = path.join(tempDir, `panel-${idx}.png`);
      const framePath = path.join(tempDir, `frame-${String(idx).padStart(2, '0')}.png`);
      await demoPage.screenshot({ path: pImg });
      await panelPage.screenshot({ path: sImg });
      await renderCompositeFrame(helperPage, pImg, sImg, caption, framePath);
      if (saveAsName) {
        fs.copyFileSync(framePath, path.join(ASSETS_DIR, saveAsName));
      }
      return framePath;
    };

    // Frame 1: Pick "15k-24k" -> exact API & JSONPath match
    await panelPage.getByRole('button', { name: 'Pick', exact: true }).click();
    await demoPage.bringToFront();
    await demoPage.locator('.salary', { hasText: '15k-24k' }).first().click();
    await panelPage.getByText('Best match').waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(250);
    await capturePair(1, '1/4 · Click formatted DOM "15k-24k" -> trace /api/jobs $.data.list[0].salaryMin', 'preview-trace.png');

    // Frame 2: Reverse Highlight (API -> DOM)
    await panelPage.getByRole('button', { name: 'Highlight' }).first().click();
    await panelPage.getByRole('button', { name: /Highlighted \(\d+\)/ }).waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(250);
    await capturePair(2, '2/4 · Reverse highlight "API -> DOM" across all matching list cards');

    // Clear highlight & trigger auth-check request for Frame 3 (Redacted Code Export)
    await panelPage.getByRole('button', { name: /Highlighted \(\d+\)/ }).click();
    await demoPage.evaluate(async () => {
      await fetch('/api/auth-check', {
        headers: {
          Authorization: 'Bearer demo_token_secret_123',
          'X-API-Key': 'demo_api_key_456',
        },
      });
    });
    await panelPage.getByRole('tab', { name: /APIs/ }).click();
    await panelPage.getByRole('button', { name: /auth-check/ }).click();
    await panelPage.getByRole('button', { name: 'Code' }).click();
    await panelPage.getByRole('dialog').waitFor({ state: 'visible' });
    await panelPage.waitForTimeout(250);
    await capturePair(3, '3/4 · Clean cURL / fetch / Python export with sensitive headers <REDACTED> by default');

    // Close modal & Frame 4: In-Place Wildcard Mock [*] + Amber Banner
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
    await capturePair(4, '4/4 · Wildcard [*] Mock overrides response in-place with amber reminder banner', 'preview-mock.png');

    // Encode crisp animated GIF via Canvas downscaling + in-browser quantization + zero-dependency GIF89a LZW
    const gifWidth = 960;
    const gifHeight = Math.round((730 * gifWidth) / 1240);
    const palette = buildWebPalette();
    const paletteArr = Array.from(palette);
    const framePaths = [1, 2, 3, 4].map((i) => path.join(tempDir, `frame-${String(i).padStart(2, '0')}.png`));
    const indexedFrames = [];

    for (const fp of framePaths) {
      const b64 = fs.readFileSync(fp).toString('base64');
      const idxB64 = await helperPage.evaluate(
        async ({ src, w, h, pal }) => {
          const img = new Image();
          img.src = `data:image/png;base64,${src}`;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          const rgba = ctx.getImageData(0, 0, w, h).data;
          const n = w * h;
          const out = new Uint8Array(n);
          const cache = new Map();
          for (let i = 0; i < n; i++) {
            const off = i * 4;
            const r = rgba[off];
            const g = rgba[off + 1];
            const b = rgba[off + 2];
            const key = (r << 16) | (g << 8) | b;
            let best = cache.get(key);
            if (best === undefined) {
              let minDist = Infinity;
              best = 0;
              for (let p = 0; p < 256; p++) {
                const po = p * 3;
                const dr = r - pal[po];
                const dg = g - pal[po + 1];
                const db = b - pal[po + 2];
                const dist = dr * dr + dg * dg + db * db;
                if (dist < minDist) {
                  minDist = dist;
                  best = p;
                  if (dist === 0) break;
                }
              }
              cache.set(key, best);
            }
            out[i] = best;
          }
          let bin = '';
          const step = 0x8000;
          for (let i = 0; i < out.length; i += step) {
            bin += String.fromCharCode(...out.subarray(i, i + step));
          }
          return btoa(bin);
        },
        { src: b64, w: gifWidth, h: gifHeight, pal: paletteArr },
      );
      indexedFrames.push(new Uint8Array(Buffer.from(idxB64, 'base64')));
    }

    const encodeIndexedGif = (frames, width, height, delayCs = 190) => {
      const out = [];
      const header = Buffer.alloc(13);
      header.write('GIF89a', 0, 'ascii');
      header.writeUInt16LE(width, 6);
      header.writeUInt16LE(height, 8);
      header[10] = 0xf7;
      out.push(header);
      out.push(Buffer.from(palette));
      out.push(
        Buffer.from([
          0x21, 0xff, 0x0b,
          0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
          0x03, 0x01, 0x00, 0x00, 0x00,
        ]),
      );
      for (const indices of frames) {
        const gce = Buffer.alloc(8);
        gce[0] = 0x21;
        gce[1] = 0xf9;
        gce[2] = 0x04;
        gce.writeUInt16LE(delayCs, 4);
        out.push(gce);

        const imgDesc = Buffer.alloc(10);
        imgDesc[0] = 0x2c;
        imgDesc.writeUInt16LE(width, 5);
        imgDesc.writeUInt16LE(height, 7);
        out.push(imgDesc);

        out.push(Buffer.from([8]));
        out.push(lzwEncode(indices));
      }
      out.push(Buffer.from([0x3b]));
      return Buffer.concat(out);
    };

    const gifOut = path.join(ASSETS_DIR, 'demo.gif');
    fs.writeFileSync(gifOut, encodeIndexedGif(indexedFrames, gifWidth, gifHeight, 190));

    const sizeKb = Math.round(fs.statSync(gifOut).size / 1024);
    console.log(`Generated docs/assets/demo.gif (${sizeKb} KB), preview-trace.png, preview-mock.png`);
  } finally {
    await context?.close().catch(() => {});
    serverProc.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

await main();
