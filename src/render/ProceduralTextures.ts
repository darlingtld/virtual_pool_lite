import * as THREE from 'three';
import type { FeltTheme, TableSpec, VenueId } from '../types/game';
import type { CueButtStyle, CueShaftStyle, CueWrapStyle } from '../physics/cueKit';
import { buildCushionGeometry } from '../physics/cushionGeometry';
export interface FeltPalette {
  base: string;
  rgb: [number, number, number];
  sheenHex: number;
  cushionRgb: [number, number, number];
  accent: string;
}

export const FELT_PALETTES: Record<FeltTheme, FeltPalette> = {
  tournament_green: {
    base: '#165836',
    rgb: [22, 88, 54],
    sheenHex: 0x5ab885,
    cushionRgb: [19, 78, 47],
    accent: '#dce8df',
  },
  championship_blue: {
    base: '#154d7c',
    rgb: [21, 77, 124],
    sheenHex: 0x62a8db,
    cushionRgb: [18, 68, 110],
    accent: '#ddeaf4',
  },
  snooker_emerald: {
    base: '#116333',
    rgb: [17, 99, 51],
    sheenHex: 0x59c47f,
    cushionRgb: [15, 86, 44],
    accent: '#e0eee4',
  },
  burgundy: {
    base: '#641825',
    rgb: [100, 24, 37],
    sheenHex: 0xc86477,
    cushionRgb: [86, 20, 32],
    accent: '#f2e0e3',
  },
};

export interface FeltTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bedAoMap: THREE.CanvasTexture;
  bedPatinaMap: THREE.CanvasTexture;
}
function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(u: number, v: number, period: number, seed: number): number {
  const fx = u * period;
  const fy = v * period;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = hash2D(ix, iy, period, seed);
  const n10 = hash2D(ix + 1, iy, period, seed);
  const n01 = hash2D(ix, iy + 1, period, seed);
  const n11 = hash2D(ix + 1, iy + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export function createPoolBallTexture(ballNumber: number, colorHex: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const ivory = '#f7f3e6';
  const mainColor = hexToCss(colorHex);

  if (ballNumber === 0) {
    // Pro-Cup style cue ball with 6 subtle crimson training dots so spin is visibly legible
    ctx.fillStyle = ivory;
    ctx.fillRect(0, 0, width, height);

    // Subtle warm radial depth
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#fcf9f0');
    grad.addColorStop(0.5, ivory);
    grad.addColorStop(1, '#ede7d5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#b92626';
    const dotR = 14;
    // 4 equatorial dots + 2 near-pole dots
    const equatorDots = [0.125, 0.375, 0.625, 0.875];
    for (const u of equatorDots) {
      ctx.beginPath();
      ctx.arc(u * width, height * 0.5, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(0, 0, width, 16);
    ctx.fillStyle = ivory;
    ctx.fillRect(0, 12, width, 6);
    ctx.fillStyle = '#b92626';
    ctx.beginPath();
    ctx.ellipse(width * 0.5, 10, 80, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(width * 0.5, height - 10, 80, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const isStripe = ballNumber >= 9 && ballNumber <= 15;
    if (isStripe) {
      ctx.fillStyle = ivory;
      ctx.fillRect(0, 0, width, height);

      // Colored equatorial stripe band
      ctx.fillStyle = mainColor;
      ctx.fillRect(0, height * 0.23, width, height * 0.54);

      // Crisp micro bevel edges on stripe
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, height * 0.23, width, 3);
      ctx.fillRect(0, height * 0.77 - 3, width, 3);
    } else {
      ctx.fillStyle = mainColor;
      ctx.fillRect(0, 0, width, height);
    }

    // Two opposite white number medallions (u = 0.25 and u = 0.75)
    const centers = [width * 0.25, width * 0.75];
    const discR = 74;
    for (const cx of centers) {
      const cy = height * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, discR, 0, Math.PI * 2);
      ctx.fillStyle = ivory;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(20,20,20,0.22)';
      ctx.stroke();

      ctx.fillStyle = '#121316';
      ctx.font = '800 76px "SF Pro Display", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ballNumber), cx, cy + 3);

      // Underline 6 and 9
      if (ballNumber === 6 || ballNumber === 9) {
        ctx.fillRect(cx - 22, cy + 38, 44, 6);
      }
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createSnookerBallTexture(colorHex: number, isCue: boolean): THREE.CanvasTexture {
  if (isCue) {
    return createPoolBallTexture(0, colorHex);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = hexToCss(colorHex);
  ctx.fillRect(0, 0, 256, 128);

  // Subtle organic phenolic warmth variation
  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.04)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createFeltTextures(theme: FeltTheme, spec: TableSpec): FeltTextureSet {
  const palette = FELT_PALETTES[theme];
  const size = 512;
  const heightField = new Float32Array(size * size);

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d')!;
  const diffImg = dCtx.createImageData(size, size);

  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const normImg = nCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const roughImg = rCtx.createImageData(size, size);

  const [baseR, baseG, baseB] = palette.rgb;
  const twoPi = Math.PI * 2;

  // Pass 1: Build seamless worsted wool heightfield (diagonal 2/2 twill + periodic fBm nap + fine wool fiber)
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Periodic organic brushed-wool nap mottling (no streaks, seamless across tiles)
      const napMacro = tileableValueNoise(u, v, 8, 17);
      const napMid = tileableValueNoise(u, v, 24, 53);
      const napFine = tileableValueNoise(u, v, 64, 131);
      const nap = napMacro * 0.48 + napMid * 0.34 + napFine * 0.18;

      // Worsted 2/2 diagonal twill weave (tight interlocking warp & weft threads)
      const twillDiag = Math.sin(twoPi * (u * 128 + v * 128));
      const warp = Math.sin(twoPi * u * 128);
      const weft = Math.sin(twoPi * v * 128);
      const weave = twillDiag * 0.55 + warp * weft * 0.45;

      // High-frequency individual wool fiber micro-grain
      const fiber = hash2D(x, y, size, 911) - 0.5;

      const h = 0.5 + (nap - 0.5) * 0.34 + weave * 0.14 + fiber * 0.16;
      heightField[y * size + x] = h;

      // Albedo: subtle realistic depth modulation (warm wool fibers in ridges, deeper shade in weave valleys)
      const shade = 0.89 + (nap - 0.5) * 0.14 + weave * 0.032 + fiber * 0.048;
      const warmHighlight = Math.max(0, fiber * 0.035 + weave * 0.015);
      const idx = (y * size + x) * 4;
      diffImg.data[idx] = Math.max(0, Math.min(255, Math.round(baseR * shade + warmHighlight * 34)));
      diffImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG * shade + warmHighlight * 42)));
      diffImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB * shade + warmHighlight * 30)));
      diffImg.data[idx + 3] = 255;

      // Roughness: matte wool 0.78..0.95 (slightly smoother on brushed nap crests)
      const roughVal = Math.max(198, Math.min(246, Math.round(224 - (nap - 0.5) * 24 - weave * 8 + fiber * 12)));
      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  // Pass 2: Compute exact Sobel tangent-space normal map from periodic heightfield
  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = heightField[ym * size + xm];
      const t = heightField[ym * size + x];
      const tr = heightField[ym * size + xp];
      const l = heightField[y * size + xm];
      const r = heightField[y * size + xp];
      const bl = heightField[yp * size + xm];
      const b = heightField[yp * size + x];
      const br = heightField[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      normImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 3] = 255;
    }
  }

  dCtx.putImageData(diffImg, 0, 0);
  nCtx.putImageData(normImg, 0, 0);
  rCtx.putImageData(roughImg, 0, 0);

  const repeatX = spec.mode === 'snooker' ? 7 : 5;
  const repeatY = spec.mode === 'snooker' ? 3.5 : 2.5;

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 16;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeatX, repeatY);
  normalMap.anisotropy = 16;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = 8;

  // Pass 3: Exact signed-distance Cushion & Pocket-Throat Multiplicative AO + delicate chalk patina
  const bedAoMap = createExactCushionAoMap(spec, theme);
  const bedPatinaMap = createTablePatinaMap(spec);

  return { map, normalMap, roughnessMap, bedAoMap, bedPatinaMap };
}

/**
 * Computes an exact, seamless, felt-tinted multiplicative Ambient Occlusion map
 * using true signed distance to every straight K66 cushion segment, rounded jaw arc,
 * and pocket throat. Eliminates square gradient overlaps and hard shadow-map bands.
 */
function createExactCushionAoMap(spec: TableSpec, theme: FeltTheme): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);

  const geom = buildCushionGeometry(spec);
  const rails = geom.segments.filter((s) => s.kind === 'rail');
  const jaws = geom.jaws;
  const pockets = spec.pockets;

  // Cover slightly beyond playing bed (+0.03m) so AO continues smoothly beneath the K66 overhang
  const pad = 0.03;
  const spanX = spec.length + pad * 2;
  const spanZ = spec.width + pad * 2;

  // Subtle chromatic shadow tint (real shadows on billiard wool stay saturated, not muddy gray!)
  const shadowTint: [number, number, number] =
    theme === 'championship_blue'
      ? [0.76, 0.88, 1.0]
      : theme === 'burgundy'
        ? [1.0, 0.78, 0.82]
        : [0.78, 1.0, 0.88];

  const aoRadius = 0.068; // 6.8cm soft velvety penumbra under K66 overhang

  for (let py = 0; py < h; py++) {
    const z = (py / (h - 1) - 0.5) * spanZ;
    for (let px = 0; px < w; px++) {
      const x = (px / (w - 1) - 0.5) * spanX;

      // Exact Euclidean distance to nearest physical cushion segment or rounded jaw circle
      let minDist = 10;

      for (let i = 0; i < rails.length; i++) {
        const s = rails[i];
        const abx = s.bx - s.ax;
        const abz = s.bz - s.az;
        const abLenSq = abx * abx + abz * abz;
        const t = Math.max(0, Math.min(1, ((x - s.ax) * abx + (z - s.az) * abz) / abLenSq));
        const cx = s.ax + abx * t;
        const cz = s.az + abz * t;
        const d = Math.hypot(x - cx, z - cz);
        // Inside cushion overhang counts as 0 distance (deepest crevice contact shadow)
        const signed = (x - cx) * s.nx + (z - cz) * s.nz;
        const effD = signed <= 0 && d < 0.055 ? 0 : d;
        if (effD < minDist) minDist = effD;
      }

      for (let i = 0; i < jaws.length; i++) {
        const j = jaws[i];
        const d = Math.max(0, Math.hypot(x - j.cx, z - j.cz) - j.radius);
        if (d < minDist) minDist = d;
      }

      // Smooth S-curve contact penumbra under K66 overhang (cleanly hugs straight rails & rounded jaw knuckles)
      const u = Math.max(0, Math.min(1, minDist / aoRadius));
      const smooth = u * u * (3 - 2 * u);
      const railAo = 0.48 + 0.52 * Math.pow(smooth, 0.72);

      // Smooth delicate drop-rim bevel shading (exact cutout holes in aoGeom remove the interior cleanly)
      let pocketAo = 1.0;
      for (let i = 0; i < pockets.length; i++) {
        const p = pockets[i];
        const dp = Math.hypot(x - p.dropX, z - p.dropZ);
        const holeR = p.dropRadius * 1.0;
        const lipOuter = p.dropRadius * 1.32;
        if (dp < lipOuter) {
          const pu = Math.max(0, Math.min(1, (dp - holeR) / (lipOuter - holeR)));
          const ps = pu * pu * (3 - 2 * pu);
          const val = 0.72 + 0.28 * ps;
          if (val < pocketAo) pocketAo = val;
        }
      }

      const idx = (py * w + px) * 4;
      // Tournament 3-lamp oval pool-of-light vignette (24% center-to-perimeter falloff)
      const nx = x / spec.halfL;
      const nz = z / spec.halfW;
      const rSq = nx * nx * 0.42 + nz * nz * 0.88;
      const lampFalloff = Math.max(0.68, 1.0 - 0.24 * rSq);

      const ao = Math.min(railAo, pocketAo) * lampFalloff;
      // Blend chromatic shadow tint smoothly as ao gets darker
      const darkAmt = Math.max(0, 1 - ao);
      const r = Math.min(1, ao * (1 - darkAmt * (1 - shadowTint[0])));
      const g = Math.min(1, ao * (1 - darkAmt * (1 - shadowTint[1])));
      const b = Math.min(1, ao * (1 - darkAmt * (1 - shadowTint[2])));

      img.data[idx] = Math.round(r * 255);
      img.data[idx + 1] = Math.round(g * 255);
      img.data[idx + 2] = Math.round(b * 255);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function drawBaseTablePatina(canvas: HTMLCanvasElement, spec: TableSpec): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);

  const headU = ((spec.headStringX + spec.halfL) / spec.length) * w;
  const footU = ((spec.footSpotX + spec.halfL) / spec.length) * w;
  const centerV = h * 0.5;

  for (const [cx, cy, rx, ry, alpha] of [
    [headU - 35, centerV, 95, 78, 0.032],
    [footU + 40, centerV, 110, 88, 0.028],
  ] as const) {
    const wg = ctx.createRadialGradient(cx, cy, 8, cx, cy, rx);
    wg.addColorStop(0, `rgba(218, 236, 238, ${alpha})`);
    wg.addColorStop(1, 'rgba(218, 236, 238, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  let seed = 7321;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 360; i++) {
    const gx = (rand() + rand()) * 0.5;
    const gy = (rand() + rand()) * 0.5;
    const px = 50 + gx * (w - 100);
    const py = 36 + gy * (h - 72);
    const r = 0.65 + rand() * 1.2;
    const a = 0.02 + rand() * 0.036;
    ctx.fillStyle = `rgba(192, 226, 242, ${a})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export interface BurnishSkidSegment {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  intensity: number;
}

/**
 * Stamps subtle phenolic skid streaks and chalk-dust specks onto the 1024x512 bedPatinaMap
 * once per completed shot (zero mid-shot GPU texture uploads).
 */
export function stampClothBurnishMarks(
  patinaTex: THREE.CanvasTexture,
  spec: TableSpec,
  strikeOrigin: { x: number; z: number; chalkIntensity: number } | null,
  skidSegments: readonly BurnishSkidSegment[]
): void {
  const canvas = patinaTex.image as HTMLCanvasElement | undefined;
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const toPx = (x: number, z: number): [number, number] => [
    ((x + spec.halfL) / spec.length) * w,
    ((z + spec.halfW) / spec.width) * h,
  ];

  let touched = false;
  if (strikeOrigin && strikeOrigin.chalkIntensity > 0.02) {
    const [cx, cy] = toPx(strikeOrigin.x, strikeOrigin.z);
    const alpha = Math.min(0.1, 0.045 + strikeOrigin.chalkIntensity * 0.055);
    const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, 7.5);
    g.addColorStop(0, `rgba(110, 182, 238, ${alpha.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(145, 205, 246, ${(alpha * 0.45).toFixed(3)})`);
    g.addColorStop(1, 'rgba(110, 182, 238, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
    ctx.fill();
    touched = true;
  }

  for (let i = 0; i < skidSegments.length; i++) {
    const seg = skidSegments[i];
    const [x0, y0] = toPx(seg.x0, seg.z0);
    const [x1, y1] = toPx(seg.x1, seg.z1);
    if (Math.hypot(x1 - x0, y1 - y0) < 1.2) continue;
    const alpha = Math.min(0.13, 0.045 + seg.intensity * 0.085);
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, `rgba(236, 246, 248, ${alpha.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(236, 246, 248, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    touched = true;
  }

  if (touched) {
    patinaTex.needsUpdate = true;
  }
}

function createTablePatinaMap(spec: TableSpec): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  drawBaseTablePatina(canvas, spec);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function heightFieldToSobelNormalMap(
  heightField: Float32Array,
  size: number,
  strength: number
): THREE.CanvasTexture {
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const ctx = nCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const at = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightField[wy * size + wx];
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1);
      const l = at(x - 1, y);
      const bl = at(x - 1, y + 1);
      const tr = at(x + 1, y - 1);
      const r = at(x + 1, y);
      const br = at(x + 1, y + 1);
      const t = at(x, y - 1);
      const b = at(x, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(nCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createPebbledLeatherNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const hf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pebble = tileableValueNoise(u, v, 36, 9103);
      const micro = tileableValueNoise(u, v, 96, 9209);
      const ridge = 1 - Math.abs(pebble * 2 - 1);
      hf[y * size + x] = ridge * 0.75 + micro * 0.25;
    }
  }
  return heightFieldToSobelNormalMap(hf, size, 1.35);
}

export function createBrushedMetalNormalMap(): THREE.CanvasTexture {
  const size = 128;
  const hf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const rowWave = tileableValueNoise(0.25, y / size, 64, 5407);
    for (let x = 0; x < size; x++) {
      const streak = tileableValueNoise(x / size, y / size, 16, 5419);
      hf[y * size + x] = rowWave * 0.72 + streak * 0.28;
    }
  }
  return heightFieldToSobelNormalMap(hf, size, 0.85);
}

export function createWalnutTexture(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = width;
  rCanvas.height = height;
  const rCtx = rCanvas.getContext('2d')!;

  const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
  baseGrad.addColorStop(0, '#462617');
  baseGrad.addColorStop(0.5, '#3b1f12');
  baseGrad.addColorStop(1, '#4b2a19');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  rCtx.fillStyle = '#555555';
  rCtx.fillRect(0, 0, width, height);

  // Flowing walnut cathedral grain lines
  for (let y = 0; y < height; y++) {
    const wave =
      Math.sin(y * 0.045) * 0.5 +
      Math.sin(y * 0.13 + 1.4) * 0.3 +
      Math.sin(y * 0.31 + 0.5) * 0.2;
    const tone = Math.max(0, Math.min(1, 0.5 + wave * 0.5));
    const r = Math.floor(42 + tone * 46);
    const g = Math.floor(21 + tone * 26);
    const b = Math.floor(12 + tone * 14);
    ctx.fillStyle = `rgba(${r},${g},${b},0.65)`;
    ctx.fillRect(0, y, width, 1);

    const rv = Math.floor(75 + (1 - tone) * 65);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, width, 1);
  }

  // Fine horizontal pores
  ctx.fillStyle = 'rgba(18, 8, 4, 0.22)';
  let seed = 8891;
  for (let i = 0; i < 900; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = (seed % width);
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = (seed % height);
    ctx.fillRect(x, y, 22 + (seed % 40), 1);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  // Smooth French-polished cathedral grain + delicate wood-pore normal map (256x256)
  const nSize = 256;
  const woodHf = new Float32Array(nSize * nSize);
  for (let y = 0; y < nSize; y++) {
    const wy = (y / nSize) * height;
    const wave =
      Math.sin(wy * 0.045) * 0.5 +
      Math.sin(wy * 0.13 + 1.4) * 0.3 +
      Math.sin(wy * 0.31 + 0.5) * 0.2;
    for (let x = 0; x < nSize; x++) {
      const pore = tileableValueNoise(x / nSize, y / nSize, 48, 8893);
      woodHf[y * nSize + x] = wave * 0.55 + pore * 0.22;
    }
  }
  const normalMap = heightFieldToSobelNormalMap(woodHf, nSize, 0.55);

  return { map, roughnessMap, normalMap };
}

export function createHardwoodFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2a1a11';
  ctx.fillRect(0, 0, size, size);

  const plankH = 64;
  let seed = 3113;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let row = 0; row < size / plankH; row++) {
    const y = row * plankH;
    const shade = 0.85 + rand() * 0.3;
    ctx.fillStyle = `rgb(${Math.floor(54 * shade)}, ${Math.floor(33 * shade)}, ${Math.floor(21 * shade)})`;
    ctx.fillRect(0, y + 1, size, plankH - 2);

    // Grain streaks
    for (let g = 0; g < 16; g++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,215,175,0.03)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y + rand() * plankH, size, 2);
    }

    // Plank seam
    ctx.fillStyle = '#180e08';
    ctx.fillRect(0, y, size, 2);
    const jointX = Math.floor(((row * 173 + 90) % size));
    ctx.fillRect(jointX, y, 2, plankH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 6);
  tex.anisotropy = 8;
  return tex;
}

export function createVenueEnvironment(
  renderer: THREE.WebGLRenderer,
  venueId: VenueId
): THREE.WebGLRenderTarget {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (venueId === 'skyline_loft') {
    grad.addColorStop(0.0, '#0d1524');
    grad.addColorStop(0.45, '#192f52');
    grad.addColorStop(0.66, '#121b2b');
    grad.addColorStop(1.0, '#080c14');
  } else if (venueId === 'crucible_arena') {
    grad.addColorStop(0.0, '#0a0d14');
    grad.addColorStop(0.36, '#111622');
    grad.addColorStop(0.62, '#090b10');
    grad.addColorStop(1.0, '#040507');
  } else if (venueId === 'brick_pool_hall') {
    grad.addColorStop(0.0, '#221510');
    grad.addColorStop(0.45, '#422318');
    grad.addColorStop(0.68, '#25140e');
    grad.addColorStop(1.0, '#120a07');
  } else if (venueId === 'timber_studio') {
    grad.addColorStop(0.0, '#5a5042');
    grad.addColorStop(0.45, '#8c7e68');
    grad.addColorStop(0.68, '#544a3c');
    grad.addColorStop(1.0, '#332c24');
  } else {
    grad.addColorStop(0.0, '#1f1610');
    grad.addColorStop(0.32, '#2c1f16');
    grad.addColorStop(0.5, '#3b281c');
    grad.addColorStop(0.68, '#231710');
    grad.addColorStop(1.0, '#130d09');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Overhead zenith fixture highlights (4:1-10:1 contrast cores for glossy phenolic balls)
  if (venueId === 'skyline_loft' || venueId === 'timber_studio' || venueId === 'crucible_arena') {
    const stripCol = venueId === 'crucible_arena' ? 'rgba(246, 250, 255, 1.0)' : 'rgba(255, 250, 236, 1.0)';
    const lg = ctx.createLinearGradient(width * 0.22, 0, width * 0.78, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.18, stripCol);
    lg.addColorStop(0.82, stripCol);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(width * 0.22, height * 0.12, width * 0.56, 22);
  } else {
    for (const lx of [width * 0.34, width * 0.5, width * 0.66]) {
      const lg = ctx.createRadialGradient(lx, height * 0.16, 4, lx, height * 0.16, 56);
      lg.addColorStop(0, 'rgba(255, 248, 224, 1.0)');
      lg.addColorStop(0.28, 'rgba(255, 232, 182, 0.85)');
      lg.addColorStop(0.65, 'rgba(218, 165, 92, 0.25)');
      lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, height * 0.16, 56, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle felt bounce glow near horizon
  const feltGlow = ctx.createLinearGradient(0, height * 0.52, 0, height * 0.72);
  feltGlow.addColorStop(0, 'rgba(28, 92, 58, 0.0)');
  feltGlow.addColorStop(0.5, 'rgba(28, 92, 58, 0.16)');
  feltGlow.addColorStop(1, 'rgba(28, 92, 58, 0.0)');
  ctx.fillStyle = feltGlow;
  ctx.fillRect(0, height * 0.52, width, height * 0.2);

  // Venue-specific mid-horizon reflection signature
  if (venueId === 'skyline_loft') {
    const winBand = ctx.createLinearGradient(width * 0.2, height * 0.35, width * 0.8, height * 0.55);
    winBand.addColorStop(0, 'rgba(72, 146, 235, 0.0)');
    winBand.addColorStop(0.5, 'rgba(92, 170, 255, 0.45)');
    winBand.addColorStop(1, 'rgba(72, 146, 235, 0.0)');
    ctx.fillStyle = winBand;
    ctx.fillRect(width * 0.18, height * 0.32, width * 0.64, height * 0.24);
  } else if (venueId === 'brick_pool_hall') {
    const neon1 = ctx.createRadialGradient(width * 0.18, height * 0.44, 4, width * 0.18, height * 0.44, 58);
    neon1.addColorStop(0, 'rgba(255, 102, 74, 0.52)');
    neon1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neon1;
    ctx.fillRect(0, height * 0.2, width * 0.42, height * 0.5);
  } else if (venueId === 'timber_studio') {
    const shoji = ctx.createLinearGradient(0, height * 0.3, 0, height * 0.58);
    shoji.addColorStop(0, 'rgba(242, 232, 212, 0.0)');
    shoji.addColorStop(0.5, 'rgba(242, 232, 212, 0.52)');
    shoji.addColorStop(1, 'rgba(242, 232, 212, 0.0)');
    ctx.fillStyle = shoji;
    ctx.fillRect(width * 0.15, height * 0.3, width * 0.7, height * 0.28);
  } else if (venueId === 'crucible_arena') {
    ctx.fillStyle = 'rgba(245, 210, 128, 0.22)';
    ctx.fillRect(0, height * 0.55, width, 8);
  } else {
    for (const sx of [width * 0.12, width * 0.88]) {
      const sg = ctx.createRadialGradient(sx, height * 0.42, 2, sx, height * 0.42, 48);
      sg.addColorStop(0, 'rgba(255, 212, 148, 0.65)');
      sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, height * 0.42, 48, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const eqTex = new THREE.CanvasTexture(canvas);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(eqTex);
  eqTex.dispose();
  pmrem.dispose();
  return envRT;
}

export function createLoungeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  return createVenueEnvironment(renderer, 'walnut_parlor').texture;
}

export interface SurfaceTextureSet {
  map: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export function createBrickTextures(): SurfaceTextureSet {
  const w = 512;
  const h = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const ctx = diffCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  const heightField = new Float32Array(w * h);
  heightField.fill(0.18);

  // Recessed gritty lime mortar bed
  ctx.fillStyle = '#362d26';
  ctx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#f2f2f2';
  rCtx.fillRect(0, 0, w, h);

  const rows = 16;
  const cols = 6;
  const bh = h / rows;
  const bw = w / cols;
  const mortar = 3.5;
  let seed = 4021;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const bx = col * bw + offset + mortar * 0.5;
      const by = r * bh + mortar * 0.5;
      const brickW = bw - mortar;
      const brickH = bh - mortar;
      const v = 0.68 + rand() * 0.52;
      const soot = rand() > 0.78 ? 0.72 : 1.0;
      const red = Math.min(255, Math.floor(126 * v * soot));
      const grn = Math.min(255, Math.floor(54 * v * soot));
      const blu = Math.min(255, Math.floor(38 * v * soot));
      ctx.fillStyle = `rgb(${red},${grn},${blu})`;
      ctx.fillRect(bx, by, brickW, brickH);

      // Weathered kiln mottling & highlight top lip
      const grad = ctx.createLinearGradient(bx, by, bx, by + brickH);
      grad.addColorStop(0, 'rgba(255,210,175,0.12)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(18,8,4,0.28)');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, brickW, brickH);

      for (let p = 0; p < 14; p++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(22,12,8,0.18)' : 'rgba(210,145,105,0.09)';
        ctx.fillRect(bx + rand() * (brickW - 6), by + rand() * (brickH - 4), 4 + rand() * 8, 2 + rand() * 3);
      }

      const rVal = Math.floor(175 + rand() * 48);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(bx, by, brickW, brickH);

      const x0 = Math.max(0, Math.floor(bx));
      const x1 = Math.min(w - 1, Math.ceil(bx + brickW));
      const y0 = Math.max(0, Math.floor(by));
      const y1 = Math.min(h - 1, Math.ceil(by + brickH));
      const brickHVal = 0.72 + rand() * 0.22;
      for (let py = y0; py <= y1; py++) {
        const edgeY = Math.min(py - y0, y1 - py);
        const bevelY = edgeY < 3 ? edgeY / 3 : 1;
        for (let px = x0; px <= x1; px++) {
          const edgeX = Math.min(px - x0, x1 - px);
          const bevelX = edgeX < 3 ? edgeX / 3 : 1;
          const grit = (hash2D(px, py, w, 709) - 0.5) * 0.14;
          heightField[py * w + px] = Math.max(0.18, 0.18 + (brickHVal - 0.18) * bevelX * bevelY + grit);
        }
      }
    }
  }

  // Sobel normal map from brick heightfield
  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const nCtx = normCanvas.getContext('2d')!;
  const normImg = nCtx.createImageData(w, h);
  const strength = 3.2;
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx =
        (heightField[ym * w + xp] +
          2 * heightField[y * w + xp] +
          heightField[yp * w + xp] -
          (heightField[ym * w + xm] + 2 * heightField[y * w + xm] + heightField[yp * w + xm])) *
        strength;
      const dy =
        (heightField[yp * w + xm] +
          2 * heightField[yp * w + x] +
          heightField[yp * w + xp] -
          (heightField[ym * w + xm] + 2 * heightField[ym * w + x] + heightField[ym * w + xp])) *
        strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * w + x) * 4;
      normImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(normImg, 0, 0);

  const configure = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4.5, 2.2);
    t.anisotropy = 8;
    return t;
  };
  return {
    map: configure(diffCanvas, true),
    normalMap: configure(normCanvas, false),
    roughnessMap: configure(roughCanvas, false),
  };
}

export function createBrickTexture(): THREE.CanvasTexture {
  return createBrickTextures().map;
}

export function createArchitecturalWallTexture(
  style: 'parlor_damask' | 'board_concrete' | 'washi_plaster'
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  let seed = style === 'parlor_damask' ? 5113 : style === 'board_concrete' ? 6221 : 7333;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (style === 'parlor_damask') {
    // Deep forest-green & muted antique-gold heritage club wallpaper
    ctx.fillStyle = '#18251e';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = x % 64 === 0 ? 'rgba(255,220,148,0.032)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, 0, 14, h);
    }
    ctx.strokeStyle = 'rgba(202, 165, 92, 0.085)';
    ctx.lineWidth = 1.5;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const cx = col * 128 + (row % 2 === 0 ? 64 : 0);
        const cy = row * 128 + 64;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 36);
        ctx.quadraticCurveTo(cx + 26, cy, cx, cy + 36);
        ctx.quadraticCurveTo(cx - 26, cy, cx, cy - 36);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,220,0.018)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(rand() * w, rand() * h, 2, 6);
    }
  } else if (style === 'board_concrete') {
    // Modern architectural board-formed charcoal concrete with horizontal pour seams & tie dimples
    ctx.fillStyle = '#242a34';
    ctx.fillRect(0, 0, w, h);
    const bands = 8;
    const bh = h / bands;
    for (let b = 0; b < bands; b++) {
      const shade = 0.88 + rand() * 0.24;
      ctx.fillStyle = `rgb(${Math.floor(38 * shade)}, ${Math.floor(44 * shade)}, ${Math.floor(54 * shade)})`;
      ctx.fillRect(0, b * bh, w, bh - 1);
      ctx.fillStyle = 'rgba(8, 10, 14, 0.45)';
      ctx.fillRect(0, b * bh, w, 2);
      // Form-tie dimples
      for (const tx of [w * 0.25, w * 0.75]) {
        ctx.fillStyle = 'rgba(10, 12, 16, 0.55)';
        ctx.beginPath();
        ctx.arc(tx, b * bh + bh * 0.5, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(210,225,245,0.025)' : 'rgba(0,0,0,0.045)';
      ctx.fillRect(rand() * w, rand() * h, 3 + rand() * 14, 2 + rand() * 5);
    }
  } else {
    // Warm Kyoto sand-plaster (juraku-kabe) with delicate hand-troweled mineral flecks
    ctx.fillStyle = '#a89f8e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 42; i++) {
      const gx = rand() * w;
      const gy = rand() * h;
      const gr = 48 + rand() * 90;
      const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, gr);
      grad.addColorStop(0, rand() > 0.5 ? 'rgba(235,226,208,0.08)' : 'rgba(92,82,66,0.07)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    for (let i = 0; i < 2800; i++) {
      ctx.fillStyle = rand() > 0.45 ? 'rgba(72,62,48,0.11)' : 'rgba(248,242,226,0.1)';
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(style === 'parlor_damask' ? 5 : 3, 2);
  tex.anisotropy = 8;
  return tex;
}

export function createRugTexture(style: 'persian' | 'modern_loft' | 'tatami'): THREE.CanvasTexture {
  const w = 1024;
  const h = 640;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  let seed = style === 'persian' ? 8101 : style === 'modern_loft' ? 8209 : 8317;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (style === 'persian') {
    ctx.fillStyle = '#4c161b';
    ctx.fillRect(0, 0, w, h);
    // Outer navy & antique gold triple border
    ctx.strokeStyle = '#182438';
    ctx.lineWidth = 44;
    ctx.strokeRect(36, 36, w - 72, h - 72);
    ctx.strokeStyle = '#c89e4b';
    ctx.lineWidth = 6;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.strokeRect(64, 64, w - 128, h - 128);
    ctx.strokeStyle = '#8b3228';
    ctx.lineWidth = 10;
    ctx.strokeRect(86, 86, w - 172, h - 172);

    // Geometric border motifs
    ctx.fillStyle = '#d4ae5e';
    for (let x = 44; x < w - 44; x += 36) {
      ctx.fillRect(x - 5, 31, 10, 10);
      ctx.fillRect(x - 5, h - 41, 10, 10);
    }
    for (let y = 44; y < h - 44; y += 36) {
      ctx.fillRect(31, y - 5, 10, 10);
      ctx.fillRect(w - 41, y - 5, 10, 10);
    }

    // Central diamond medallion
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    for (const [rx, ry, col] of [
      [220, 130, '#19263a'],
      [182, 104, '#c89e4b'],
      [158, 88, '#5c1d22'],
      [86, 48, '#d4ae5e'],
    ] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -ry);
      ctx.lineTo(rx, 0);
      ctx.lineTo(0, ry);
      ctx.lineTo(-rx, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (style === 'modern_loft') {
    ctx.fillStyle = '#1b202a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(130, 152, 184, 0.14)';
    ctx.lineWidth = 3;
    for (let x = 64; x < w; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 24);
      ctx.lineTo(x, h - 24);
      ctx.stroke();
    }
    for (let y = 64; y < h; y += 128) {
      ctx.beginPath();
      ctx.moveTo(24, y);
      ctx.lineTo(w - 24, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(206, 220, 238, 0.22)';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, w - 40, h - 40);
  } else {
    // Traditional woven igusa-rush tatami mat layout with dark indigo cotton heri borders
    ctx.fillStyle = '#9aa078';
    ctx.fillRect(0, 0, w, h);
    const mats: Array<[number, number, number, number, boolean]> = [
      [0, 0, 512, 320, true],
      [512, 0, 512, 320, false],
      [0, 320, 512, 320, false],
      [512, 320, 512, 320, true],
    ];
    for (const [mx, my, mw, mh, horiz] of mats) {
      const tone = horiz ? '#9fa57d' : '#929870';
      ctx.fillStyle = tone;
      ctx.fillRect(mx, my, mw, mh);
      ctx.fillStyle = 'rgba(60,64,42,0.12)';
      if (horiz) {
        for (let y = my; y < my + mh; y += 4) ctx.fillRect(mx, y, mw, 1);
      } else {
        for (let x = mx; x < mx + mw; x += 4) ctx.fillRect(x, my, 1, mh);
      }
      // Indigo brocade heri border
      ctx.strokeStyle = '#1e2736';
      ctx.lineWidth = 14;
      ctx.strokeRect(mx + 7, my + 7, mw - 14, mh - 14);
      ctx.strokeStyle = 'rgba(188, 174, 128, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(mx + 14, my + 14, mw - 28, mh - 28);
    }
  }

  // Fine woven fiber grain across rug/tatami
  for (let i = 0; i < 3600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,240,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(rand() * w, rand() * h, 4, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createSkylineTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Deep twilight sky with subtle atmospheric city glow along the horizon
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0.0, '#040814');
  sky.addColorStop(0.36, '#0a162c');
  sky.addColorStop(0.66, '#152b4e');
  sky.addColorStop(0.79, '#254470');
  sky.addColorStop(0.84, '#11223d');
  sky.addColorStop(1.0, '#040914');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Warm urban light-pollution dome behind downtown cluster
  const cityGlow = ctx.createRadialGradient(w * 0.54, h * 0.78, 30, w * 0.54, h * 0.78, 560);
  cityGlow.addColorStop(0, 'rgba(255, 178, 108, 0.24)');
  cityGlow.addColorStop(0.45, 'rgba(92, 148, 224, 0.16)');
  cityGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = cityGlow;
  ctx.fillRect(0, 0, w, h);

  let seed = 7717;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Subtle night stars & distant high clouds
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(210, 230, 255, ${0.12 + rand() * 0.45})`;
    const s = rand() > 0.85 ? 3 : 2;
    ctx.fillRect(rand() * w, rand() * h * 0.44, s, s);
  }
  for (let i = 0; i < 12; i++) {
    const cx = rand() * w;
    const cy = 90 + rand() * 260;
    const cw = 180 + rand() * 280;
    const cg = ctx.createRadialGradient(cx, cy, 10, cx, cy, cw);
    cg.addColorStop(0, 'rgba(56, 86, 134, 0.12)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(cx - cw, cy - 50, cw * 2, 100);
  }

  // Crisp crescent moon upper-left
  ctx.fillStyle = 'rgba(235, 244, 255, 0.82)';
  ctx.beginPath();
  ctx.arc(w * 0.19, h * 0.22, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#071122';
  ctx.beginPath();
  ctx.arc(w * 0.19 + 7, h * 0.22 - 4, 16, 0, Math.PI * 2);
  ctx.fill();

  const horizonY = Math.floor(h * 0.82);

  // Distant illuminated suspension bridge across the left bay
  ctx.strokeStyle = 'rgba(130, 178, 236, 0.42)';
  ctx.lineWidth = 3;
  for (const px of [210, 520]) {
    ctx.fillStyle = '#0c182c';
    ctx.fillRect(px - 6, horizonY - 145, 12, 145);
    ctx.fillStyle = 'rgba(255, 92, 76, 0.85)';
    ctx.fillRect(px - 3, horizonY - 150, 6, 5);
  }
  ctx.beginPath();
  ctx.moveTo(60, horizonY - 22);
  ctx.quadraticCurveTo(135, horizonY - 40, 210, horizonY - 140);
  ctx.quadraticCurveTo(365, horizonY - 25, 520, horizonY - 140);
  ctx.quadraticCurveTo(610, horizonY - 40, 700, horizonY - 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 206, 138, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(60, horizonY - 26);
  ctx.lineTo(700, horizonY - 26);
  ctx.stroke();

  const drawLayer = (
    count: number,
    minH: number,
    maxH: number,
    bodyCol: string,
    winAlpha: number,
    stepW: number
  ): void => {
    for (let i = 0; i < count; i++) {
      const bw = 38 + rand() * 88;
      const bh = minH + rand() * (maxH - minH);
      const bx = (i / count) * w + (rand() - 0.5) * 44;
      const by = horizonY - bh;
      ctx.fillStyle = bodyCol;
      ctx.fillRect(bx, by, bw, bh);

      // Stepped architectural crown or illuminated spire
      if (rand() > 0.62) {
        const cw = bw * 0.62;
        ctx.fillRect(bx + (bw - cw) * 0.5, by - 22, cw, 22);
        ctx.fillStyle = 'rgba(255, 220, 168, 0.35)';
        ctx.fillRect(bx + (bw - cw) * 0.5, by - 24, cw, 3);
        ctx.fillStyle = bodyCol;
      }
      if (rand() > 0.78) {
        const spireH = 38 + rand() * 58;
        ctx.fillRect(bx + bw * 0.48, by - spireH, 4, spireH);
        ctx.fillStyle = 'rgba(255, 76, 66, 0.92)';
        ctx.beginPath();
        ctx.arc(bx + bw * 0.48 + 2, by - spireH, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Detailed office floor strips & warm/cool windows
      for (let wy = by + 14; wy < horizonY - 12; wy += 12) {
        const floorLit = rand() > 0.45;
        for (let wx = bx + 6; wx < bx + bw - 8; wx += stepW) {
          if (rand() > (floorLit ? 0.34 : 0.72)) {
            const warm = rand() > 0.4;
            ctx.fillStyle = warm
              ? `rgba(255, 214, 146, ${winAlpha * (0.45 + rand() * 0.55)})`
              : `rgba(146, 208, 255, ${winAlpha * (0.35 + rand() * 0.52)})`;
            ctx.fillRect(wx, wy, stepW - 3, 5);
          }
        }
      }
    }
  };

  drawLayer(38, 140, 390, '#0d1b34', 0.26, 9);
  drawLayer(28, 120, 480, '#081224', 0.52, 10);
  drawLayer(20, 95, 360, '#050b16', 0.84, 11);

  // Dark shimmering harbor water with vertical skyscraper light reflections
  const water = ctx.createLinearGradient(0, horizonY, 0, h);
  water.addColorStop(0, '#0c1c36');
  water.addColorStop(0.45, '#071124');
  water.addColorStop(1, '#03070f');
  ctx.fillStyle = water;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  for (let i = 0; i < 160; i++) {
    const rx = rand() * w;
    const ry = horizonY + 6 + rand() * (h - horizonY - 16);
    const rw = 8 + rand() * 34;
    const warm = rand() > 0.45;
    ctx.fillStyle = warm ? `rgba(255, 198, 126, ${0.08 + rand() * 0.16})` : `rgba(116, 184, 255, ${0.07 + rand() * 0.14})`;
    ctx.fillRect(rx, ry, rw, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNeonSignTexture(
  text: string,
  sub: string,
  mainColor: string,
  accentColor: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0e0908';
  ctx.fillRect(0, 0, 512, 192);

  // Ambient neon wash on dark metal backboard
  const wash = ctx.createRadialGradient(256, 96, 18, 256, 96, 220);
  wash.addColorStop(0, `${mainColor}33`);
  wash.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 22;
  ctx.strokeRect(16, 16, 480, 160);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(16, 16, 480, 160);

  ctx.font = '800 58px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = mainColor;
  ctx.shadowColor = mainColor;
  ctx.shadowBlur = 28;
  ctx.fillText(text, 256, 82);
  ctx.fillStyle = '#fff5ee';
  ctx.shadowBlur = 4;
  ctx.fillText(text, 256, 82);

  ctx.font = '700 22px -apple-system, sans-serif';
  ctx.fillStyle = accentColor;
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 14;
  ctx.fillText(sub, 256, 140);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createShojiTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Warm sunlit translucent washi gradient (soft daylight from upper courtyard)
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ebe4d4');
  g.addColorStop(0.55, '#dfd6c2');
  g.addColorStop(1, '#c8bca5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Delicate diffused garden bamboo silhouettes cast onto the back of translucent washi paper
  ctx.save();
  ctx.filter = 'blur(7px)';
  ctx.strokeStyle = 'rgba(72, 76, 56, 0.24)';
  ctx.fillStyle = 'rgba(72, 76, 56, 0.21)';
  for (const [bx, lean, bw] of [
    [180, 42, 10],
    [255, 68, 8],
    [760, -52, 11],
    [840, -28, 7],
  ] as const) {
    ctx.lineWidth = bw;
    ctx.beginPath();
    ctx.moveTo(bx, h);
    ctx.quadraticCurveTo(bx + lean * 0.5, h * 0.5, bx + lean, 40);
    ctx.stroke();
    for (let k = 0; k < 7; k++) {
      const ly = 160 + k * 115;
      const lx = bx + lean * (1 - ly / h);
      const dir = k % 2 === 0 ? 1 : -1;
      for (let leaf = 0; leaf < 3; leaf++) {
        ctx.save();
        ctx.translate(lx + dir * (18 + leaf * 16), ly + leaf * 14);
        ctx.rotate(dir * (0.45 + leaf * 0.28));
        ctx.beginPath();
        ctx.ellipse(0, 0, 38, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  ctx.restore();

  // Subtle handmade mulberry washi paper fibers
  let seed = 9187;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,244,0.12)' : 'rgba(130,115,92,0.06)';
    ctx.fillRect(rand() * w, rand() * h, 14 + rand() * 44, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface BroadcastScoreboardState {
  p0Name: string;
  p1Name: string;
  p0Score: number | string;
  p1Score: number | string;
  p0Frames: number;
  p1Frames: number;
  raceTo: number;
  activePlayer: 0 | 1;
  currentBreak?: number;
}

export function drawScoreboardCanvas(
  c: HTMLCanvasElement,
  state?: BroadcastScoreboardState
): void {
  const w = c.width;
  const h = c.height;
  const ctx = c.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#090e16';
  ctx.fillRect(0, 0, w, h);

  const hdr = ctx.createLinearGradient(0, 0, w, 0);
  hdr.addColorStop(0, '#162033');
  hdr.addColorStop(0.5, '#253552');
  hdr.addColorStop(1, '#162033');
  ctx.fillStyle = hdr;
  ctx.fillRect(10, 10, w - 20, 64);

  ctx.strokeStyle = '#d4ad5c';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = '#e8c474';
  ctx.font = '800 26px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const brkSuffix = state?.currentBreak && state.currentBreak > 0 ? `  ·  BREAK ${state.currentBreak}` : '';
  ctx.fillText(`WORLD CHAMPIONSHIP  ·  CRUCIBLE ARENA${brkSuffix}`, w * 0.5, 42);

  // Player score modules + active turn gold highlight border
  ctx.fillStyle = '#111a29';
  ctx.fillRect(36, 96, 356, 156);
  ctx.fillRect(w - 392, 96, 356, 156);
  if (state) {
    ctx.strokeStyle = '#f5cf56';
    ctx.lineWidth = 3;
    if (state.activePlayer === 0) ctx.strokeRect(36, 96, 356, 156);
    else ctx.strokeRect(w - 392, 96, 356, 156);
  }

  ctx.fillStyle = '#1b273c';
  ctx.fillRect(410, 106, 204, 136);

  ctx.fillStyle = '#9bb2d4';
  ctx.font = '700 22px -apple-system, sans-serif';
  ctx.fillText((state?.p0Name ?? 'PLAYER 1').slice(0, 16), 214, 128);
  ctx.fillText((state?.p1Name ?? 'OPPONENT').slice(0, 16), w - 214, 128);

  ctx.fillStyle = '#f2f7ff';
  ctx.font = '800 66px -apple-system, sans-serif';
  ctx.fillText(String(state?.p0Score ?? 0), 214, 198);
  ctx.fillText(String(state?.p1Score ?? 0), w - 214, 198);

  ctx.fillStyle = '#e8c474';
  ctx.font = '800 20px -apple-system, sans-serif';
  const frameTitle = state && state.raceTo > 1 ? `FRAMES (${state.raceTo * 2 - 1})` : 'FRAMES';
  ctx.fillText(frameTitle, w * 0.5, 134);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 42px -apple-system, sans-serif';
  ctx.fillText(state ? `${state.p0Frames} - ${state.p1Frames}` : '0 - 0', w * 0.5, 180);
  ctx.fillStyle = '#ff5b57';
  ctx.font = '800 18px -apple-system, sans-serif';
  ctx.fillText('● LIVE TV', w * 0.5, 222);

  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
}

export function createScoreboardTexture(state?: BroadcastScoreboardState): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  drawScoreboardCanvas(c, state);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createSponsorBannerTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#131a28');
  g.addColorStop(1, '#0b0f18');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#d4ad5c';
  ctx.fillRect(0, 12, w, 4);
  ctx.fillRect(0, h - 16, w, 3);

  ctx.font = '800 34px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(232, 196, 116, 0.82)';
  ctx.fillText('LEAFFISH MASTERS   ·   WORLD CHAMPIONSHIP', w * 0.5, h * 0.52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createChalkboardTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181e1b';
  ctx.fillRect(0, 0, w, h);
  // Dusty chalk smudge clouds
  for (let i = 0; i < 18; i++) {
    const cx = 60 + ((i * 89) % 390);
    const cy = 50 + ((i * 67) % 280);
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 62);
    g.addColorStop(0, 'rgba(230,236,228,0.055)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 62, cy - 62, 124, 124);
  }
  ctx.strokeStyle = 'rgba(235,232,218,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.fillStyle = 'rgba(244,238,220,0.85)';
  ctx.font = '700 32px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOUSE RULES · TABLE 1', w * 0.5, 68);
  ctx.font = '600 22px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(232,228,214,0.72)';
  ctx.fillText('1. WINNER STAYS ON', 52, 134);
  ctx.fillText('2. CALL THE 8-BALL', 52, 184);
  ctx.fillText('3. CHALK BEFORE BREAK', 52, 234);
  ctx.fillStyle = 'rgba(255,196,112,0.82)';
  ctx.fillText('HIGH RUN:  8 BALLS (1994)', 52, 304);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDartboardTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.fillStyle = '#121315';
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 20; i++) {
    const a0 = (i * Math.PI * 2) / 20 - Math.PI / 20;
    const a1 = a0 + (Math.PI * 2) / 20;
    const even = i % 2 === 0;
    const drawWedge = (r: number, col: string) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, a1);
      ctx.closePath();
      ctx.fill();
    };
    drawWedge(196, even ? '#c82a2a' : '#1b7a3d');
    drawWedge(180, even ? '#141518' : '#ece2c8');
    drawWedge(120, even ? '#c82a2a' : '#1b7a3d');
    drawWedge(106, even ? '#141518' : '#ece2c8');
  }
  ctx.fillStyle = '#1b7a3d';
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c82a2a';
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSumiScrollTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  // Silk brocade mounting
  ctx.fillStyle = '#c7bc9f';
  ctx.fillRect(0, 0, w, h);
  // Washi scroll center
  ctx.fillStyle = '#e9e2d2';
  ctx.fillRect(26, 48, w - 52, h - 96);
  // Minimalist sumi-e Enso brush circle + ink mountain wash
  ctx.strokeStyle = 'rgba(28, 26, 24, 0.82)';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.43, 56, 0.35, Math.PI * 1.92);
  ctx.stroke();
  ctx.fillStyle = 'rgba(38, 36, 32, 0.22)';
  ctx.beginPath();
  ctx.moveTo(32, 412);
  ctx.quadraticCurveTo(96, 330, 152, 378);
  ctx.quadraticCurveTo(192, 344, 224, 412);
  ctx.closePath();
  ctx.fill();
  // Crimson hanko artist seal
  ctx.fillStyle = '#a82c24';
  ctx.fillRect(172, 356, 18, 18);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createParlorArtworkTexture(variant: 0 | 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#221a14';
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = '#e7ddc8';
  ctx.fillRect(18, 18, 220, 284);
  ctx.fillStyle = variant === 0 ? '#183d2c' : '#2d1c17';
  ctx.fillRect(32, 32, 192, 212);
  if (variant === 0) {
    // Vintage 8-ball print
    ctx.fillStyle = '#111215';
    ctx.beginPath();
    ctx.arc(128, 136, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4efe2';
    ctx.beginPath();
    ctx.arc(128, 136, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111215';
    ctx.font = '800 28px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('8', 128, 137);
  } else {
    // Vintage crossed cues & triangle emblem
    ctx.strokeStyle = '#d9b166';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 196);
    ctx.lineTo(192, 76);
    ctx.moveTo(192, 196);
    ctx.lineTo(64, 76);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, 86);
    ctx.lineTo(172, 174);
    ctx.lineTo(84, 174);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.fillStyle = '#3a2c22';
  ctx.font = '700 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(variant === 0 ? 'LEAFFISH CLUB · 1928' : 'CHAMPIONSHIP BILLIARDS', 128, 274);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCueShaftTexture(style: CueShaftStyle): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  if (style === 'carbon') {
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, 512, 128);
    for (let y = 0; y < 128; y += 6) {
      for (let x = 0; x < 512; x += 6) {
        const bright = ((x + y) / 6) % 2 === 0;
        ctx.fillStyle = bright ? 'rgba(78,84,96,0.44)' : 'rgba(10,11,14,0.55)';
        ctx.fillRect(x, y, 4, 4);
      }
    }
  } else if (style === 'graphite') {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#2a2829');
    g.addColorStop(0.5, '#3d393a');
    g.addColorStop(1, '#222021');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 128);
  } else if (style === 'ash') {
    ctx.fillStyle = '#ebd4a2';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = 'rgba(138, 102, 54, 0.38)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 11; i++) {
      const x = 35 + i * 44;
      ctx.beginPath();
      ctx.moveTo(x - 28, 0);
      ctx.lineTo(x, 64);
      ctx.lineTo(x - 28, 128);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = style === 'ld_maple' ? '#edd6aa' : '#e4c28e';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = style === 'ld_maple' ? 'rgba(150, 114, 68, 0.24)' : 'rgba(148, 104, 54, 0.16)';
    for (let y = 0; y < 128; y += style === 'ld_maple' ? 12 : 7) {
      ctx.fillRect(0, y, 512, style === 'ld_maple' ? 1.5 : 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCueButtTexture(style: CueButtStyle): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const palettes: Record<CueButtStyle, { base: string; point: string; accent: string; ring: string }> = {
    walnut_points: { base: '#3d2417', point: '#1b100b', accent: '#c99b4a', ring: '#e8d7b0' },
    turquoise_ebony: { base: '#151317', point: '#27b8b0', accent: '#f3ede0', ring: '#d8dfe8' },
    burgundy_curly: { base: '#5a1622', point: '#340b12', accent: '#e5ecf4', ring: '#d5dde6' },
    obsidian_red: { base: '#121418', point: '#262932', accent: '#df3b3b', ring: '#c9d0da' },
    ebony_splice: { base: '#141212', point: '#b53a28', accent: '#e5c686', ring: '#d4a648' },
    master_splice: { base: '#121413', point: '#1d7850', accent: '#ecc45e', ring: '#dfb458' },
    crimson_break: { base: '#3c1412', point: '#191414', accent: '#d87b32', ring: '#c8cfd8' },
    midnight_jump: { base: '#182438', point: '#0e1624', accent: '#5db7ff', ring: '#dce4ef' },
  };
  const p = palettes[style];
  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 4; i++) {
    const cy = 32 + i * 64;
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.moveTo(20, cy);
    ctx.lineTo(255, cy - 22);
    ctx.lineTo(255, cy + 22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.point;
    ctx.beginPath();
    ctx.moveTo(46, cy);
    ctx.lineTo(255, cy - 16);
    ctx.lineTo(255, cy + 16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = style === 'turquoise_ebony' ? p.point : p.accent;
    ctx.beginPath();
    ctx.moveTo(390, cy - 10);
    ctx.lineTo(426, cy);
    ctx.lineTo(390, cy + 10);
    ctx.lineTo(354, cy);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = p.ring;
  ctx.fillRect(4, 0, 8, 256);
  ctx.fillRect(320, 0, 6, 256);
  ctx.fillRect(486, 0, 8, 256);

  if (style === 'ebony_splice' || style === 'master_splice') {
    ctx.fillStyle = p.ring;
    ctx.fillRect(435, 108, 38, 40);
    ctx.fillStyle = '#181410';
    ctx.fillRect(441, 114, 26, 28);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCueWrapTexture(style: Exclude<CueWrapStyle, 'wrapless'>): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  if (style === 'linen') {
    ctx.fillStyle = '#181616';
    ctx.fillRect(0, 0, 256, 128);
    for (let x = 0; x < 256; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? 'rgba(220,210,195,0.12)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, 0, 1.5, 128);
    }
  } else {
    ctx.fillStyle = '#201613';
    ctx.fillRect(0, 0, 256, 128);
    let seed = 6401;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,220,190,0.05)' : 'rgba(0,0,0,0.18)';
      ctx.fillRect(rand() * 256, rand() * 128, 3 + rand() * 5, 2 + rand() * 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
