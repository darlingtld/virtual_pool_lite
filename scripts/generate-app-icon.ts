import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const SIZE = 1024;
const outArg = process.argv[2] ?? 'build/icon-1024.png';
const outPath = resolve(process.cwd(), outArg);

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function blendOver(
  buf: Uint8Array,
  idx: number,
  sr: number,
  sg: number,
  sb: number,
  sa: number
): void {
  if (sa <= 0) return;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  const dr = buf[idx] / 255;
  const dg = buf[idx + 1] / 255;
  const db = buf[idx + 2] / 255;
  const r = (sr * sa + dr * da * (1 - sa)) / outA;
  const g = (sg * sa + dg * da * (1 - sa)) / outA;
  const b = (sb * sa + db * da * (1 - sa)) / outA;
  buf[idx] = Math.round(clamp01(r) * 255);
  buf[idx + 1] = Math.round(clamp01(g) * 255);
  buf[idx + 2] = Math.round(clamp01(b) * 255);
  buf[idx + 3] = Math.round(clamp01(outA) * 255);
}

function sdfRoundedRect(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function sdfRing(px: number, py: number, cx: number, cy: number, outerR: number, innerR: number): number {
  const d = Math.hypot(px - cx, py - cy);
  return Math.max(d - outerR, innerR - d);
}

function renderIconRgba(): Uint8Array {
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  const half = SIZE / 2;
  const bgHalf = 944 / 2; // 40..984 matches build-mac-app.sh
  const cornerR = 210;
  const borderHalfWidth = 14; // lineWidth 28

  for (let y = 0; y < SIZE; y++) {
    const py = y + 0.5;
    for (let x = 0; x < SIZE; x++) {
      const px = x + 0.5;
      const idx = (y * SIZE + x) * 4;

      // 1. Emerald felt rounded square (in PNG y-down, AppKit y=620 maps to y=404)
      const bgSdf = sdfRoundedRect(px, py, half, half, bgHalf, bgHalf, cornerR);
      const bgAlpha = 1 - smoothstep(-1.0, 1.0, bgSdf);
      if (bgAlpha > 0) {
        const gDist = Math.hypot(px - 512, py - 404);
        const gt = clamp01((gDist - 60) / (640 - 60));
        const fr = mix(0.10, 0.05, gt);
        const fg = mix(0.37, 0.20, gt);
        const fb = mix(0.23, 0.12, gt);
        blendOver(rgba, idx, fr, fg, fb, bgAlpha);
      }

      // 2. Brass border ring along rounded rect contour
      const borderSdf = Math.abs(bgSdf) - borderHalfWidth;
      const borderAlpha = 1 - smoothstep(-1.0, 1.0, borderSdf);
      if (borderAlpha > 0) {
        blendOver(rgba, idx, 0.82, 0.65, 0.32, borderAlpha);
      }

      // 3. Glossy 8-ball sphere (center 512, 512, radius 310; highlight center 410, 374)
      const ballDist = Math.hypot(px - 512, py - 512);
      const ballAlpha = 1 - smoothstep(309.0, 311.0, ballDist);
      if (ballAlpha > 0) {
        const bDist = Math.hypot(px - 410, py - 374);
        const bt = clamp01((bDist - 20) / (340 - 20));
        const br = mix(0.28, 0.06, bt);
        const bg = mix(0.28, 0.06, bt);
        const bb = mix(0.30, 0.08, bt);
        blendOver(rgba, idx, br, bg, bb, ballAlpha);

        // 4. Warm cream number disc (radius 140)
        const discAlpha = 1 - smoothstep(139.0, 141.0, ballDist);
        if (discAlpha > 0) {
          blendOver(rgba, idx, 0.97, 0.95, 0.90, discAlpha * ballAlpha);
        }

        // 5. Geometric bold "8" glyph from two anti-aliased rings
        const upperRing = sdfRing(px, py, 512, 466, 46, 21);
        const lowerRing = sdfRing(px, py, 512, 552, 54, 25);
        const eightSdf = Math.min(upperRing, lowerRing);
        const eightAlpha = 1 - smoothstep(-1.0, 1.0, eightSdf);
        if (eightAlpha > 0) {
          blendOver(rgba, idx, 0.08, 0.08, 0.10, eightAlpha * discAlpha * ballAlpha);
        }

        // 6. Specular highlight ellipse (AppKit rect x:300, y:635, w:210, h:115 -> center 405, 331.5)
        const ex = (px - 405) / 105;
        const ey = (py - 331.5) / 57.5;
        const specDist = Math.hypot(ex, ey);
        const specAlpha = (1 - smoothstep(0.96, 1.04, specDist)) * 0.24 * ballAlpha;
        if (specAlpha > 0) {
          blendOver(rgba, idx, 1.0, 1.0, 1.0, specAlpha);
        }
      }
    }
  }

  return rgba;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // Filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const compressed = deflateSync(raw, { level: 9 });

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // Bit depth
  ihdr[9] = 6; // Color type: RGBA
  ihdr[10] = 0; // Compression
  ihdr[11] = 0; // Filter
  ihdr[12] = 0; // Interlace

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let offset = 0;
  png.set(signature, offset);
  offset += signature.length;
  png.set(ihdrChunk, offset);
  offset += ihdrChunk.length;
  png.set(idatChunk, offset);
  offset += idatChunk.length;
  png.set(iendChunk, offset);
  return png;
}

const rgba = renderIconRgba();
const png = encodePng(SIZE, SIZE, rgba);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, png);
console.log(`Generated ${SIZE}x${SIZE} RGBA PNG icon: ${outPath} (${png.length} bytes)`);
