import * as THREE from 'three';
import type { FeltTheme, TableSpec } from '../types/game';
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
      // Subtle soft overhead 3-lamp illumination falloff (gently brighter along center lane)
      const nx = x / spec.halfL;
      const nz = z / spec.halfW;
      const lampFalloff = 1.0 - 0.045 * (nx * nx * 0.35 + nz * nz * 0.65);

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

function createTablePatinaMap(spec: TableSpec): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createWalnutTexture(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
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

  return { map, roughnessMap };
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

export function createLoungeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Warm private billiard room sky-to-floor gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0.0, '#1f1610');
  grad.addColorStop(0.32, '#2c1f16');
  grad.addColorStop(0.5, '#3b281c');
  grad.addColorStop(0.68, '#231710');
  grad.addColorStop(1.0, '#130d09');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Three bright warm overhead pendant lamp reflections at zenith (crucial for glossy ball speculars!)
  const lamps = [width * 0.34, width * 0.5, width * 0.66];
  for (const lx of lamps) {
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

  // Subtle green felt bounce glow near horizon
  const feltGlow = ctx.createLinearGradient(0, height * 0.52, 0, height * 0.72);
  feltGlow.addColorStop(0, 'rgba(28, 92, 58, 0.0)');
  feltGlow.addColorStop(0.5, 'rgba(28, 92, 58, 0.18)');
  feltGlow.addColorStop(1, 'rgba(28, 92, 58, 0.0)');
  ctx.fillStyle = feltGlow;
  ctx.fillRect(0, height * 0.52, width, height * 0.2);

  // Soft warm wall sconces
  for (const sx of [width * 0.12, width * 0.88]) {
    const sg = ctx.createRadialGradient(sx, height * 0.42, 2, sx, height * 0.42, 48);
    sg.addColorStop(0, 'rgba(255, 212, 148, 0.65)');
    sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, height * 0.42, 48, 0, Math.PI * 2);
    ctx.fill();
  }

  const eqTex = new THREE.CanvasTexture(canvas);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(eqTex);
  eqTex.dispose();
  pmrem.dispose();
  return envRT.texture;
}
