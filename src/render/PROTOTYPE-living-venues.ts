/**
 * PROTOTYPE (throwaway): Three living billiard-venue atmosphere variants across all 5 Venues,
 * switchable via `?variant=A|B|C` and the floating bottom bar (`←` / `→`).
 */
import * as THREE from 'three';
import { LoungeScene } from './LoungeScene';
import { TABLE_SPECS } from '../physics/tableSpecs';
import { createBallState } from '../physics/PhysicsWorld';
import { VENUE_LIST } from './venueCatalog';
import type { BallState, VenueId } from '../types/game';

type VariantKey = 'A' | 'B' | 'C';

interface AtmosphereProfile {
  key: VariantKey;
  title: string;
  desc: string;
  useSceneBakedPMREM: boolean;
  bedVignetteStrength: number; // 0.045 legacy vs 0.24 balanced vs 0.42 smoky
  coneOpacity: number;
  moteCount: number;
  tactileNormals: boolean;
  microProps: boolean;
  ambientMotionScale: number;
}

const PROFILES: Record<VariantKey, AtmosphereProfile> = {
  A: {
    key: 'A',
    title: 'A · 现版静态基线 (v1.2.5 Static)',
    desc: '手绘 2D 渐变环境贴图（球面无真实吊灯/霓虹/天际线倒影）；台面光衰仅 4.5% 偏平；吊灯 y>=1.28m 硬切消失；无体积光雾与浮尘；木框/皮袋无法线凹凸；全场景 100% 静止。',
    useSceneBakedPMREM: false,
    bedVignetteStrength: 0.045,
    coneOpacity: 0,
    moteCount: 0,
    tactileNormals: false,
    microProps: false,
    ambientMotionScale: 0,
  },
  B: {
    key: 'B',
    title: 'B · 清透赛事聚光与实景氛围 (Crisp Living Club · 推荐)',
    desc: '切场一次性 256² 实景 CubeCamera 烘焙 PMREM（球面真实映出头顶灯罩/红蓝霓虹/障子纸窗/夜景高楼）；24% 柔和聚光暗角；Fresnel 距离渐隐光锥 + 128 颗灯下微尘；胡桃木纹/荔枝皮袋/拉丝铜法线 + 动态台呢擦痕 + 三角架与架杆钩 + 克制背景呼吸。',
    useSceneBakedPMREM: true,
    bedVignetteStrength: 0.24,
    coneOpacity: 0.095,
    moteCount: 128,
    tactileNormals: true,
    microProps: true,
    ambientMotionScale: 1.0,
  },
  C: {
    key: 'C',
    title: 'C · 浓郁烟雾电影球吧 (Smoky Noir Hall)',
    desc: '实景烘焙 PMREM + 42% 强戏剧暗角对比；浓郁可见光束（0.21 透明度）与 220 颗高密度空气浮尘；更深木纹/皮纹法线起伏与强烈霓虹闪烁脉动（氛围极浓但远端库边略暗）。',
    useSceneBakedPMREM: true,
    bedVignetteStrength: 0.42,
    coneOpacity: 0.21,
    moteCount: 220,
    tactileNormals: true,
    microProps: true,
    ambientMotionScale: 1.85,
  },
};

/* ---------- Procedural Sobel Normal Maps (Wood / Pebbled Leather / Brushed Brass) ---------- */
function generateHeightToNormalMap(w: number, h: number, heightFn: (x: number, y: number) => number, strength: number): THREE.DataTexture {
  const heights = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) heights[y * w + x] = heightFn(x, y);
  }
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h, yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w, xp = (x + 1) % w;
      const dx = (heights[y * w + xp] - heights[y * w + xm]) * strength;
      const dy = (heights[yp * w + x] - heights[ym * w + x]) * strength;
      const nx = -dx, ny = -dy, nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * w + x) * 4;
      data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function hash2(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const woodNormalMap = generateHeightToNormalMap(
  256,
  256,
  (x, y) => {
    // Smooth French-polished hardwood cathedral wave + subtle fine pores (no blocky specular steps)
    const u = (x / 256) * Math.PI * 2;
    const v = (y / 256) * Math.PI * 2;
    const wave = Math.sin(v * 6 + Math.sin(u * 2) * 1.4) * 0.35 + Math.sin(v * 15 + u) * 0.15;
    const finePore = Math.sin(v * 48) * Math.sin(u * 8) * 0.12;
    return wave + finePore;
  },
  0.75
);

const leatherNormalMap = generateHeightToNormalMap(
  256,
  256,
  (x, y) => {
    // Pebbled full-grain saddle leather cellular bump
    const cx = Math.floor(x / 5), cy = Math.floor(y / 5);
    let minD = 9;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const px = (cx + ox + hash2(cx + ox, cy + oy)) * 5;
        const py = (cy + oy + hash2(cy + oy + 31, cx + ox)) * 5;
        const d = Math.hypot(x - px, y - py) / 5;
        if (d < minD) minD = d;
      }
    }
    return 1 - Math.min(1, minD * minD);
  },
  3.1
);

const brushedMetalNormalMap = generateHeightToNormalMap(
  128,
  128,
  (x, y) => hash2(x >> 3, y) * 0.65 + Math.sin(y * 0.9) * 0.25,
  1.1
);

/* ---------- Scene Bootstrap ---------- */
const host = document.getElementById('canvas-host')!;
const lounge = new LoungeScene(host);
const spec = TABLE_SPECS.chinese8;
lounge.setVenue('skyline_loft');
lounge.setVenue('brick_pool_hall');
lounge.rebuildTable(spec, 'tournament_green');

const BALL_COLORS: Record<number, number> = {
  0: 0xf7f3e6, 1: 0xf2c230, 2: 0x1e5bc6, 3: 0xd93025, 4: 0x6a2c91,
  5: 0xe8711a, 6: 0x1b7f4b, 7: 0x7b241c, 8: 0x171717, 9: 0xf2c230,
};
const showcaseBalls: BallState[] = [
  createBallState({ id: 0, number: 0, kind: 'cue', colorHex: BALL_COLORS[0], x: -0.44, z: 0.04, radius: spec.ballRadius }),
  createBallState({ id: 8, number: 8, kind: 'eight', colorHex: BALL_COLORS[8], x: -0.31, z: -0.05, radius: spec.ballRadius }),
  createBallState({ id: 1, number: 1, kind: 'solid', colorHex: BALL_COLORS[1], x: 0.36, z: -0.14, radius: spec.ballRadius }),
  createBallState({ id: 2, number: 2, kind: 'solid', colorHex: BALL_COLORS[2], x: 0.58, z: 0.11, radius: spec.ballRadius }),
  createBallState({ id: 3, number: 3, kind: 'solid', colorHex: BALL_COLORS[3], x: 0.72, z: -0.24, radius: spec.ballRadius }),
  createBallState({ id: 9, number: 9, kind: 'stripe', colorHex: BALL_COLORS[9], x: 0.12, z: 0.28, radius: spec.ballRadius }),
];
lounge.syncBalls(showcaseBalls, spec);

/* ---------- Atmosphere Augmentation Layer ---------- */
const atmoRoot = new THREE.Group();
const propsRoot = new THREE.Group();
lounge.scene.add(atmoRoot);
lounge.scene.add(propsRoot);

// 1. Fresnel + Vertical + Camera-Distance Volumetric Lamp Cones
const coneUniforms = {
  uColor: { value: new THREE.Color(0xfff0d4) },
  uOpacity: { value: 0.095 },
};
const coneMat = new THREE.ShaderMaterial({
  uniforms: coneUniforms,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  vertexShader: `
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vPosW = wp.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    void main() {
      vec3 viewDir = normalize(cameraPosition - vPosW);
      float fresnel = pow(abs(dot(normalize(vNormalW), viewDir)), 1.85);
      float vertFade = pow(vUv.y, 1.35) * smoothstep(0.0, 0.16, 1.0 - vUv.y);
      float camDist = length(cameraPosition - vPosW);
      float distFade = smoothstep(0.42, 1.28, camDist);
      float a = uOpacity * fresnel * vertFade * distFade;
      gl_FragColor = vec4(uColor, a);
    }
  `,
});

const coneGroup = new THREE.Group();
for (const lx of [-0.84, 0, 0.84]) {
  const cg = new THREE.CylinderGeometry(0.18, 0.68, 1.48, 28, 1, true);
  const cm = new THREE.Mesh(cg, coneMat);
  cm.position.set(lx, 0.80, 0);
  coneGroup.add(cm);
}
atmoRoot.add(coneGroup);

// 2. Single-Draw-Call Vertex-Animated Dust Motes under the Table Lamp
const MAX_MOTES = 240;
const moteGeo = new THREE.PlaneGeometry(0.0065, 0.0065);
const moteSeeds = new Float32Array(MAX_MOTES * 4);
let mSeed = 4099;
const sRand = (): number => {
  mSeed = (mSeed * 1664525 + 1013904223) >>> 0;
  return mSeed / 4294967296;
};
for (let i = 0; i < MAX_MOTES; i++) {
  moteSeeds[i * 4 + 0] = (sRand() * 2 - 1) * 1.22; // x
  moteSeeds[i * 4 + 1] = 0.08 + sRand() * 1.32;    // y
  moteSeeds[i * 4 + 2] = (sRand() * 2 - 1) * 0.62; // z
  moteSeeds[i * 4 + 3] = sRand() * 6.283;          // phase
}
moteGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(moteSeeds, 4));

const moteUniforms = {
  uTime: { value: 0 },
  uColor: { value: new THREE.Color(0xffeacc) },
  uAlpha: { value: 0.44 },
};
const moteMat = new THREE.ShaderMaterial({
  uniforms: moteUniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: `
    attribute vec4 aSeed;
    uniform float uTime;
    varying vec2 vUv;
    varying float vMask;
    void main() {
      vUv = uv;
      float t = uTime * 0.28 + aSeed.w;
      vec3 center = vec3(
        aSeed.x + sin(t * 0.9 + aSeed.y * 3.0) * 0.07,
        0.06 + mod(aSeed.y + uTime * 0.018, 1.34),
        aSeed.z + cos(t * 0.75 + aSeed.x * 2.5) * 0.06
      );
      // Spotlight cone mask: glow inside the overhead lamp pool, fade outside
      float radMask = 1.0 - smoothstep(0.35, 1.25, length(vec2(center.x * 0.72, center.z * 1.25)));
      float hMask = smoothstep(0.06, 0.28, center.y) * smoothstep(1.42, 0.95, center.y);
      vMask = radMask * hMask * (0.55 + 0.45 * sin(uTime * 1.7 + aSeed.w * 3.0));
      vec4 mvCenter = viewMatrix * vec4(center, 1.0);
      mvCenter.xy += position.xy * (0.7 + 0.6 * fract(aSeed.w));
      gl_Position = projectionMatrix * mvCenter;
    }
  `,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uAlpha;
    varying vec2 vUv;
    varying float vMask;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float soft = smoothstep(1.0, 0.05, d);
      gl_FragColor = vec4(uColor, soft * vMask * uAlpha);
    }
  `,
});
const moteMesh = new THREE.InstancedMesh(moteGeo, moteMat, MAX_MOTES);
const idMat = new THREE.Matrix4();
for (let i = 0; i < MAX_MOTES; i++) moteMesh.setMatrixAt(i, idMat);
moteMesh.frustumCulled = false;
atmoRoot.add(moteMesh);

// 3. Overhead Pool-of-Light Bed Vignette Overlay (Multiplicative focal contrast)
const vigCanvas = document.createElement('canvas');
vigCanvas.width = 512;
vigCanvas.height = 256;
const vigTex = new THREE.CanvasTexture(vigCanvas);
vigTex.colorSpace = THREE.SRGBColorSpace;
function updateBedVignette(strength: number): void {
  const g = vigCanvas.getContext('2d')!;
  const img = g.createImageData(512, 256);
  for (let y = 0; y < 256; y++) {
    const nz = (y / 255 - 0.5) * 2;
    for (let x = 0; x < 512; x++) {
      const nx = (x / 511 - 0.5) * 2;
      // 3-lamp oval pool along center X lane, gentle darkening toward corners & rails
      const r2 = nx * nx * 0.42 + nz * nz * 0.88;
      const keep = Math.max(0.32, 1 - strength * Math.pow(Math.min(1.35, r2), 1.15));
      const idx = (y * 512 + x) * 4;
      img.data[idx] = Math.round(keep * 246);
      img.data[idx + 1] = Math.round(Math.min(1, keep * 1.02) * 255);
      img.data[idx + 2] = Math.round(keep * 248);
      img.data[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  vigTex.needsUpdate = true;
}
const vigPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(spec.length, spec.width).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({
    map: vigTex,
    blending: THREE.MultiplyBlending,
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
  })
);
vigPlane.position.y = 0.0005;
atmoRoot.add(vigPlane);

// 4. Authentic Billiard Micro-Props: Under-apron brass rest hooks + bridge stick + wooden triangle rack on side apron
function buildMicroProps(): void {
  while (propsRoot.children.length > 0) propsRoot.remove(propsRoot.children[0]);
  const brass = new THREE.MeshStandardMaterial({
    color: 0xc9a050,
    roughness: 0.28,
    metalness: 0.88,
    normalMap: brushedMetalNormalMap,
  });
  const ashWood = new THREE.MeshStandardMaterial({
    color: 0xc8a06e,
    roughness: 0.42,
    normalMap: woodNormalMap,
  });
  const darkWood = new THREE.MeshStandardMaterial({
    color: 0x4a2918,
    roughness: 0.36,
    normalMap: woodNormalMap,
  });

  // Under-apron rest hooks & mechanical bridge stick along +Z side skirt
  for (const hx of [-0.52, 0.52]) {
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0045, 8, 16, Math.PI * 1.15), brass);
    hook.position.set(hx, -0.19, spec.halfW + 0.145);
    propsRoot.add(hook);
  }
  const restShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0075, 1.34, 12).rotateZ(Math.PI / 2), ashWood);
  restShaft.position.set(0, -0.205, spec.halfW + 0.155);
  restShaft.castShadow = true;
  propsRoot.add(restShaft);

  // Spider brass cross-rest head at +X end of rest stick
  for (const ang of [Math.PI * 0.22, -Math.PI * 0.22]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.048, 0.012), brass);
    leg.rotation.x = ang;
    leg.position.set(0.675, -0.198, spec.halfW + 0.155);
    propsRoot.add(leg);
  }

  // Classic wooden 15-ball triangle rack hanging on a brass peg at the foot apron (+X)
  const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.045, 10).rotateZ(Math.PI / 2), brass);
  peg.position.set(spec.halfL + 0.165, -0.11, 0);
  propsRoot.add(peg);

  const triGroup = new THREE.Group();
  const sideLen = 0.31;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.014, sideLen, 0.028), darkWood);
    const r = sideLen / (2 * Math.sqrt(3));
    bar.position.set(0, Math.sin(a) * r, Math.cos(a) * r);
    bar.rotation.x = -a;
    triGroup.add(bar);
  }
  triGroup.position.set(spec.halfL + 0.178, -0.195, 0);
  propsRoot.add(triGroup);
}
buildMicroProps();

function getGroupField(target: object, key: string): THREE.Group | null {
  const val = Reflect.get(target, key);
  return val instanceof THREE.Group ? val : null;
}

/* ---------- One-Shot Scene-Baked 128x128 CubeCamera -> Persistent PMREM Probe ---------- */
const sharedPmrem = new THREE.PMREMGenerator(lounge.renderer);
sharedPmrem.compileCubemapShader();
const bakedEnvCache = new Map<VenueId, { rt: THREE.WebGLRenderTarget; bakeMs: number }>();
let lastBakeMs = 0;

function getOrBakeScenePMREM(venueId: VenueId): THREE.Texture {
  const cached = bakedEnvCache.get(venueId);
  if (cached) {
    lastBakeMs = cached.bakeMs;
    return cached.rt.texture;
  }
  // Render 1 regular frame first so WebGL textures/programs for this venue are already uploaded on GPU!
  lounge.renderer.render(lounge.scene, lounge.camera);

  const t0 = performance.now();
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cubeCam = new THREE.CubeCamera(0.08, 32, cubeRT);
  cubeCam.position.set(0, 0.065, 0);

  const ballsGroup = getGroupField(lounge, 'ballsRoot');
  const lampGroup = getGroupField(lounge, 'lampFixtureRoot');
  const prevConeVis = coneGroup.visible;
  const prevMoteVis = moteMesh.visible;
  const prevShadowAuto = lounge.renderer.shadowMap.autoUpdate;
  coneGroup.visible = false;
  moteMesh.visible = false;
  lounge.renderer.shadowMap.autoUpdate = false;
  if (ballsGroup) ballsGroup.visible = false;
  if (lampGroup) lampGroup.visible = true;

  cubeCam.update(lounge.renderer, lounge.scene);

  if (ballsGroup) ballsGroup.visible = true;
  lounge.renderer.shadowMap.autoUpdate = prevShadowAuto;
  coneGroup.visible = prevConeVis;
  moteMesh.visible = prevMoteVis;

  const envRT = sharedPmrem.fromCubemap(cubeRT.texture);
  cubeRT.dispose();

  const bakeMs = performance.now() - t0;
  lastBakeMs = bakeMs;
  bakedEnvCache.set(venueId, { rt: envRT, bakeMs });
  return envRT.texture;
}

/* ---------- Apply Tactile Wood/Leather/Brass Normals to TableRoot ---------- */
function applyTactileNormals(enabled: boolean, strong: boolean): void {
  const woodScale = strong ? 0.12 : 0.065;
  const leatherScale = strong ? 0.62 : 0.42;
  const metalScale = strong ? 0.18 : 0.11;
  const tableRoot = getGroupField(lounge, 'tableRoot');
  if (!tableRoot) return;
  tableRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material;
    if (mat instanceof THREE.MeshPhysicalMaterial && mat.clearcoat > 0.2) {
      mat.normalMap = enabled ? woodNormalMap : null;
      mat.normalScale.set(woodScale, woodScale);
      mat.needsUpdate = true;
    } else if (mat instanceof THREE.MeshStandardMaterial) {
      if (mat.metalness > 0.5) {
        mat.normalMap = enabled ? brushedMetalNormalMap : null;
        mat.normalScale.set(metalScale, metalScale);
        mat.needsUpdate = true;
      } else if (mat.roughness > 0.6 && mat.roughness < 0.75 && !mat.map) {
        mat.normalMap = enabled ? leatherNormalMap : null;
        mat.normalScale.set(leatherScale, leatherScale);
        mat.needsUpdate = true;
      }
    }
  });
}

/* ---------- Incremental Match Cloth Burnish Stamping ---------- */
let burnishMarks = 0;
function getBedPatinaTexture(): THREE.CanvasTexture | null {
  const ft = Reflect.get(lounge, 'feltTextures');
  if (ft && typeof ft === 'object' && 'bedPatinaMap' in ft) {
    const tex = ft.bedPatinaMap;
    return tex instanceof THREE.CanvasTexture ? tex : null;
  }
  return null;
}

function stampClothBurnishBatch(): void {
  const patinaTex = getBedPatinaTexture();
  if (!patinaTex || !(patinaTex.image instanceof HTMLCanvasElement)) return;
  const canvas = patinaTex.image;
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width, h = canvas.height;

  for (let i = 0; i < 5; i++) {
    const ux = 0.16 + Math.random() * 0.68;
    const vy = 0.20 + Math.random() * 0.60;
    const x0 = ux * w, y0 = vy * h;
    const ang = (Math.random() - 0.5) * 0.7;
    const len = 34 + Math.random() * 68;

    // 1. White phenolic high-speed skid burnish streak (250°C friction spot + tapered skid tail)
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(236, 246, 248, 0.15)');
    grad.addColorStop(0.35, 'rgba(225, 240, 244, 0.08)');
    grad.addColorStop(1, 'rgba(225, 240, 244, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // 2. Blue chalk dust specks at strike origin
    for (let s = 0; s < 7; s++) {
      ctx.fillStyle = `rgba(110, 182, 238, ${0.06 + Math.random() * 0.08})`;
      ctx.beginPath();
      ctx.arc(x0 + (Math.random() - 0.5) * 14, y0 + (Math.random() - 0.5) * 14, 0.9 + Math.random() * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    burnishMarks++;
  }
  patinaTex.needsUpdate = true;
}

function wipeClothClean(): void {
  Reflect.set(lounge, 'feltTextureKey', '');
  lounge.rebuildTable(spec, 'tournament_green');
  lounge.syncBalls(showcaseBalls, spec);
  burnishMarks = 0;
  applyCurrentVariant();
}

/* ---------- Camera Presets & Orbit Drag ---------- */
interface CamPreset {
  id: string;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}
const CAM_PRESETS: CamPreset[] = [
  { id: 'hero', label: '① L 角全景氛围', pos: [-2.25, 0.86, 1.38], target: [0.42, 0.14, -0.32] },
  { id: 'ball_macro', label: '② 球面实景倒影特写', pos: [-0.74, 0.15, 0.18], target: [-0.36, 0.032, -0.01] },
  { id: 'pocket_leather', label: '③ 皮袋木纹法线特写', pos: [0.92, 0.28, 0.34], target: [1.27, 0.035, 0.635] },
  { id: 'lamp_glide', label: '④ 吊灯高度平滑过渡', pos: [-1.45, 1.32, 0.85], target: [0.15, 0.08, 0] },
];
let activeCamId = 'hero';
let orbitYaw = 0;
let orbitPitch = 0;
let dragging = false;
let dragX = 0, dragY = 0;

function setCamPreset(id: string): void {
  activeCamId = id;
  orbitYaw = 0;
  orbitPitch = 0;
  document.querySelectorAll('#cam-btns .btn').forEach((b) => {
    if (b instanceof HTMLElement) b.classList.toggle('active', b.dataset.cam === id);
  });
}

host.addEventListener('pointerdown', (e) => {
  dragging = true;
  dragX = e.clientX;
  dragY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  orbitYaw -= (e.clientX - dragX) * 0.0045;
  orbitPitch = Math.max(-0.35, Math.min(0.45, orbitPitch + (e.clientY - dragY) * 0.0035));
  dragX = e.clientX;
  dragY = e.clientY;
});
window.addEventListener('pointerup', () => { dragging = false; });

/* ---------- Variant & Venue Switching ---------- */
const params = new URLSearchParams(window.location.search);
const initV = (params.get('variant')?.toUpperCase() ?? 'B') as VariantKey;
let currentVariant: VariantKey = initV === 'A' || initV === 'B' || initV === 'C' ? initV : 'B';

function applyCurrentVariant(): void {
  const prof = PROFILES[currentVariant];
  const url = new URL(window.location.href);
  url.searchParams.set('variant', currentVariant);
  window.history.replaceState({}, '', url.toString());

  document.getElementById('sw-label')!.textContent = prof.title;
  document.getElementById('variant-desc')!.textContent = prof.desc;

  const venueId = lounge.getVenueId();
  if (prof.useSceneBakedPMREM) {
    lounge.scene.environment = getOrBakeScenePMREM(venueId);
  } else {
    lastBakeMs = 0;
    const venueEnvs = Reflect.get(lounge, 'venueEnvs');
    if (venueEnvs instanceof Map) {
      const legacyRT = venueEnvs.get(venueId);
      if (legacyRT instanceof THREE.WebGLRenderTarget) {
        lounge.scene.environment = legacyRT.texture;
      }
    }
  }

  updateBedVignette(prof.bedVignetteStrength);
  coneGroup.visible = prof.coneOpacity > 0.001;
  coneUniforms.uOpacity.value = prof.coneOpacity;

  moteMesh.visible = prof.moteCount > 0;
  moteMesh.count = prof.moteCount;
  moteUniforms.uAlpha.value = currentVariant === 'C' ? 0.62 : 0.44;

  propsRoot.visible = prof.microProps;
  applyTactileNormals(prof.tactileNormals, currentVariant === 'C');
}

function selectVenue(id: VenueId): void {
  lounge.setVenue(id);
  lounge.rebuildTable(spec, 'tournament_green');
  lounge.syncBalls(showcaseBalls, spec);
  applyCurrentVariant();
  document.querySelectorAll('#venue-btns .btn').forEach((b) => {
    if (b instanceof HTMLElement) b.classList.toggle('active', b.dataset.venue === id);
  });
}

/* ---------- Populate UI Controls ---------- */
const venueBtns = document.getElementById('venue-btns')!;
for (const v of VENUE_LIST) {
  const b = document.createElement('button');
  b.className = 'btn' + (v.id === lounge.getVenueId() ? ' active' : '');
  b.dataset.venue = v.id;
  b.textContent = v.nameZh;
  b.onclick = () => selectVenue(v.id);
  venueBtns.appendChild(b);
}

const camBtns = document.getElementById('cam-btns')!;
for (const c of CAM_PRESETS) {
  const b = document.createElement('button');
  b.className = 'btn' + (c.id === activeCamId ? ' active' : '');
  b.dataset.cam = c.id;
  b.textContent = c.label;
  b.onclick = () => setCamPreset(c.id);
  camBtns.appendChild(b);
}

document.getElementById('btn-stamp')!.addEventListener('click', stampClothBurnishBatch);
document.getElementById('btn-wipe')!.addEventListener('click', wipeClothClean);
document.getElementById('sw-prev')!.addEventListener('click', () => {
  const order: VariantKey[] = ['A', 'B', 'C'];
  currentVariant = order[(order.indexOf(currentVariant) + 2) % 3];
  applyCurrentVariant();
});
document.getElementById('sw-next')!.addEventListener('click', () => {
  const order: VariantKey[] = ['A', 'B', 'C'];
  currentVariant = order[(order.indexOf(currentVariant) + 1) % 3];
  applyCurrentVariant();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') document.getElementById('sw-prev')!.click();
  if (e.key === 'ArrowRight') document.getElementById('sw-next')!.click();
});
window.addEventListener('resize', () => lounge.resize(window.innerWidth, window.innerHeight));

// Seed 1 subtle batch of realistic play burnish by default so it's immediately visible in B/C
stampClothBurnishBatch();
applyCurrentVariant();

/* ---------- Render Loop with Smooth Lamp Fade & Subtle Ambient Room Motion ---------- */
const lampFixtureRoot = getGroupField(lounge, 'lampFixtureRoot');
const lightingRoot = getGroupField(lounge, 'lightingRoot');

function setLampFixtureFade(alpha: number): void {
  if (!lampFixtureRoot) return;
  lampFixtureRoot.visible = alpha > 0.01;
  lampFixtureRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m.transparent = alpha < 0.995;
        m.opacity = alpha;
      }
    }
  });
}

let tStart = performance.now();
function animate(now: number): void {
  requestAnimationFrame(animate);
  const tSec = (now - tStart) / 1000;
  const prof = PROFILES[currentVariant];

  // Position camera from preset + drag orbit
  const cp = CAM_PRESETS.find((p) => p.id === activeCamId) ?? CAM_PRESETS[0];
  const dx0 = cp.pos[0] - cp.target[0];
  const dy0 = cp.pos[1] - cp.target[1];
  const dz0 = cp.pos[2] - cp.target[2];
  const rHoriz = Math.hypot(dx0, dz0);
  const baseYaw = Math.atan2(dz0, dx0) + orbitYaw;
  const yNew = Math.max(0.08, cp.target[1] + dy0 + orbitPitch * rHoriz);
  lounge.camera.position.set(
    cp.target[0] + Math.cos(baseYaw) * rHoriz,
    yNew,
    cp.target[2] + Math.sin(baseYaw) * rHoriz
  );
  lounge.camera.lookAt(cp.target[0], cp.target[1], cp.target[2]);

  // Animate dust motes & subtle accent-light breathing (neon hum / sconce warmth / shoji breeze)
  moteUniforms.uTime.value = tSec;
  if (prof.ambientMotionScale > 0 && lightingRoot) {
    let idx = 0;
    for (const child of lightingRoot.children) {
      if (child instanceof THREE.PointLight) {
        const base = child.userData.baseInt ?? child.intensity;
        child.userData.baseInt = base;
        const pulse = 1 + 0.045 * prof.ambientMotionScale * Math.sin(tSec * (1.7 + idx * 0.63) + idx);
        child.intensity = base * pulse;
        idx++;
      }
    }
  }

  // Smooth camera-height lamp fade (1.18m -> 1.58m) vs Variant A hard y < 1.28m pop-off!
  if (currentVariant === 'A') {
    setLampFixtureFade(lounge.camera.position.y < 1.28 ? 1 : 0);
  } else {
    const fade = 1 - Math.max(0, Math.min(1, (lounge.camera.position.y - 1.18) / 0.40));
    setLampFixtureFade(fade);
  }
  // Bypass LoungeScene.render()'s hard `y < 1.28` override by rendering directly after our smooth fade!
  lounge.renderer.render(lounge.scene, lounge.camera);

  document.getElementById('metrics')!.innerHTML = `
    <div class="m-cell"><div class="m-k">PMREM 环境反射源</div><div class="m-v ${prof.useSceneBakedPMREM ? 'ok' : ''}">${prof.useSceneBakedPMREM ? `实景 128² 烘焙 (${lastBakeMs.toFixed(1)}ms)` : '2D 静态手绘渐变'}</div></div>
    <div class="m-cell"><div class="m-k">台面聚光暗角 / 光锥</div><div class="m-v">${(prof.bedVignetteStrength * 100).toFixed(0)}% / ${prof.coneOpacity.toFixed(2)}</div></div>
    <div class="m-cell"><div class="m-k">灯下浮尘 (单 DrawCall)</div><div class="m-v">${prof.moteCount} 颗 GPU 实例</div></div>
    <div class="m-cell"><div class="m-k">台呢累积擦痕 / 巧粉印</div><div class="m-v">${burnishMarks} 处动态印记</div></div>
  `;
}

requestAnimationFrame(animate);
