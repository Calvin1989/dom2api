import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.resolve(import.meta.dirname, '..', 'public', 'icon');

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function blendPixel(buf, idx, r, g, b, a) {
  if (a <= 0) return;
  const srcA = a / 255;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

/** Signed distance to a rounded box centered at (0, 0) */
function sdRoundedBox(px, py, halfW, halfH, radius) {
  const qx = Math.abs(px) - halfW + radius;
  const qy = Math.abs(py) - halfH + radius;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - radius;
}

/** Distance from point to line segment (ax, ay) -> (bx, by) */
function distSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy || 1;
  const t = clamp((wx * vx + wy * vy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const half = size / 2;
  const pad = size * 0.06;
  const radius = size * 0.22;
  const aa = 1.0 / Math.max(1, size / 32);

  // 1. Rounded gradient background (indigo #4F46E5 -> cyan #06B6D4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5 - half;
      const py = y + 0.5 - half;
      const dist = sdRoundedBox(px, py, half - pad, half - pad, radius);
      const coverage = 1 - smoothstep(-0.7, 0.7, dist);
      if (coverage <= 0) continue;

      const t = clamp((x + y) / (2 * size), 0, 1);
      const r = Math.round(79 * (1 - t) + 6 * t);
      const g = Math.round(70 * (1 - t) + 182 * t);
      const b = Math.round(229 * (1 - t) + 212 * t);
      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = Math.round(coverage * 255);
    }
  }

  // 2. Crisp white crosshair + JSON braces motif in normalized [0..1] space
  const stroke = Math.max(1.2, size * 0.085);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const ringR = size * 0.23;

  const segments = [
    // Left brace < / { stylization
    [0.24, 0.34, 0.16, 0.50],
    [0.16, 0.50, 0.24, 0.66],
    // Right brace > / } stylization
    [0.76, 0.34, 0.84, 0.50],
    [0.84, 0.50, 0.76, 0.66],
    // Crosshair ticks
    [0.50, 0.17, 0.50, 0.30],
    [0.50, 0.70, 0.50, 0.83],
    [0.30, 0.50, 0.37, 0.50],
    [0.63, 0.50, 0.70, 0.50],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // Target ring
      const dRing = Math.abs(Math.hypot(px - cx, py - cy) - ringR);
      const ringAlpha = (1 - smoothstep(stroke * 0.42 - 0.5, stroke * 0.42 + 0.6, dRing)) * 245;
      if (ringAlpha > 0) blendPixel(buf, idx, 255, 255, 255, ringAlpha);

      // Center dot
      const dDot = Math.hypot(px - cx, py - cy);
      const dotRadius = Math.max(1.1, size * 0.065);
      const dotAlpha = (1 - smoothstep(dotRadius - 0.5, dotRadius + 0.6, dDot)) * 255;
      if (dotAlpha > 0) blendPixel(buf, idx, 255, 255, 255, dotAlpha);

      // Segments
      let minSeg = Infinity;
      for (const [ax, ay, bx, by] of segments) {
        const d = distSegment(px, py, ax * size, ay * size, bx * size, by * size);
        if (d < minSeg) minSeg = d;
      }
      const segAlpha = (1 - smoothstep(stroke * 0.42 - 0.5 * aa, stroke * 0.42 + 0.6, minSeg)) * 250;
      if (segAlpha > 0) blendPixel(buf, idx, 255, 255, 255, segAlpha);
    }
  }

  return encodePng(size, size, buf);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const png = renderIcon(size);
  fs.writeFileSync(path.join(OUT_DIR, `${size}.png`), png);
}
console.log(`Generated icons in ${OUT_DIR}: ${SIZES.map((s) => `${s}.png`).join(', ')}`);
