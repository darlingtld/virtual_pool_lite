/**
 * THROWAWAY UI/3D PROTOTYPE — NOT PRODUCTION CODE
 * Question: What should the five procedural 3D Venues (architecture, backdrops, overhead lamps,
 * lighting contrast, PMREM reflections, and optional venue-matched table finishes) look like
 * across all four cloth colors and aiming/lounge cameras?
 *
 * Route: /prototype-venues.html?venue=walnut_parlor|skyline_loft|crucible_arena|brick_pool_hall|timber_studio
 */
import * as THREE from 'three';
import type { FeltTheme, GameMode } from '../types/game';
import { TABLE_SPECS } from '../physics/tableSpecs';
import { buildCushionGeometry } from '../physics/cushionGeometry';
import { CUSHION_THICK, getTableRailHeights, WOOD_BORDER } from '../physics/cueClearance';
import { Chinese8BallEngine } from '../rules/Chinese8BallEngine';
import { SnookerEngine } from '../rules/SnookerEngine';
import {
  createFeltTextures,
  createHardwoodFloorTexture,
  createPoolBallTexture,
  createSnookerBallTexture,
  createWalnutTexture,
  FELT_PALETTES,
  type FeltTextureSet,
} from './ProceduralTextures';

type VenueId =
  | 'walnut_parlor'
  | 'skyline_loft'
  | 'crucible_arena'
  | 'brick_pool_hall'
  | 'timber_studio';

type CameraPreset = 'aim' | 'orbit' | 'overhead' | 'cue_closeup';

interface VenueSpec {
  id: VenueId;
  nameZh: string;
  nameEn: string;
  taglineZh: string;
  bgHex: number;
  fogHex: number;
  fogDensity: number;
  exposure: number;
  keyColor: number;
  keyIntensity: number;
  spotColor: number;
  spotIntensity: number;
  hemiSky: number;
  hemiIntensity: number;
  cabinetColor: number;
  cabinetRoughness: number;
  hardwareColor: number;
  hardwareMetalness: number;
  hardwareRoughness: number;
}

const VENUES: VenueSpec[] = [
  {
    id: 'walnut_parlor',
    nameZh: '经典胡桃木私人球房',
    nameEn: 'Classic Walnut Lounge',
    taglineZh: '3000K 暖黄三罩翡翠灯 · 胡桃木护墙板 · 复古壁灯与壁挂球杆架',
    bgHex: 0x18110c,
    fogHex: 0x18110c,
    fogDensity: 0.02,
    exposure: 1.08,
    keyColor: 0xfff3df,
    keyIntensity: 1.35,
    spotColor: 0xfff0d6,
    spotIntensity: 3.1,
    hemiSky: 0xfff0d6,
    hemiIntensity: 0.72,
    cabinetColor: 0xffffff,
    cabinetRoughness: 0.42,
    hardwareColor: 0xcba04e,
    hardwareMetalness: 0.9,
    hardwareRoughness: 0.22,
  },
  {
    id: 'skyline_loft',
    nameZh: '高空夜景露台 Loft',
    nameEn: 'Urban Skyline Loft',
    taglineZh: '落地黑钢玻璃幕墙 · 城市摩天楼夜景天际线 · 冷蓝窗外 vs 3800K 暖白台面光',
    bgHex: 0x09111f,
    fogHex: 0x0a1322,
    fogDensity: 0.017,
    exposure: 1.05,
    keyColor: 0xfff5e8,
    keyIntensity: 1.42,
    spotColor: 0xfff4e2,
    spotIntensity: 3.0,
    hemiSky: 0xb9d6ff,
    hemiIntensity: 0.64,
    cabinetColor: 0x4b4f58,
    cabinetRoughness: 0.34,
    hardwareColor: 0xc8d2de,
    hardwareMetalness: 0.92,
    hardwareRoughness: 0.2,
  },
  {
    id: 'crucible_arena',
    nameZh: '克鲁斯堡电视转播赛场',
    nameEn: 'Crucible Broadcast Arena',
    taglineZh: '5500K 电视转播级白光桁架 · 三面深暗阶梯看台 · 赛场围挡与电子记分大屏',
    bgHex: 0x080a0f,
    fogHex: 0x080a0f,
    fogDensity: 0.025,
    exposure: 1.15,
    keyColor: 0xf6faff,
    keyIntensity: 1.58,
    spotColor: 0xf4f9ff,
    spotIntensity: 3.4,
    hemiSky: 0xdbe8ff,
    hemiIntensity: 0.44,
    cabinetColor: 0x804634,
    cabinetRoughness: 0.36,
    hardwareColor: 0xd4ad5c,
    hardwareMetalness: 0.88,
    hardwareRoughness: 0.24,
  },
  {
    id: 'brick_pool_hall',
    nameZh: '复古红砖街头球吧',
    nameEn: 'Retro Brick Pool Hall',
    taglineZh: '做旧红砖墙与露木顶梁 · 2800K 工业铁罩吊灯 · 复古霓虹灯牌与邻桌剪影',
    bgHex: 0x1a100c,
    fogHex: 0x1a100c,
    fogDensity: 0.018,
    exposure: 1.08,
    keyColor: 0xffebd0,
    keyIntensity: 1.38,
    spotColor: 0xffe4bc,
    spotIntensity: 3.15,
    hemiSky: 0xffd7b0,
    hemiIntensity: 0.68,
    cabinetColor: 0xb08a6d,
    cabinetRoughness: 0.48,
    hardwareColor: 0x997448,
    hardwareMetalness: 0.82,
    hardwareRoughness: 0.34,
  },
  {
    id: 'timber_studio',
    nameZh: '现代日式原木静室',
    nameEn: 'Modern Japanese Timber Studio',
    taglineZh: '浅色桧木竖格栅 · 和纸障子漫射天光 · 4000K 极简线形吊灯与防眩光平衡',
    bgHex: 0x26221c,
    fogHex: 0x2b2620,
    fogDensity: 0.01,
    exposure: 0.93,
    keyColor: 0xfffaf0,
    keyIntensity: 1.32,
    spotColor: 0xfff8eb,
    spotIntensity: 2.75,
    hemiSky: 0xf4ede0,
    hemiIntensity: 0.88,
    cabinetColor: 0xdeb98a,
    cabinetRoughness: 0.46,
    hardwareColor: 0x262523,
    hardwareMetalness: 0.45,
    hardwareRoughness: 0.42,
  },
];

// ---------- Procedural Venue Texture Generators ----------

function createBrickTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#241a16';
  ctx.fillRect(0, 0, w, h);

  const rows = 16;
  const cols = 6;
  const bh = h / rows;
  const bw = w / cols;
  let seed = 4021;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const x = col * bw + offset;
      const y = r * bh;
      const v = 0.78 + rand() * 0.42;
      const red = Math.min(255, Math.floor(116 * v));
      const grn = Math.min(255, Math.floor(54 * v));
      const blu = Math.min(255, Math.floor(40 * v));
      ctx.fillStyle = `rgb(${red},${grn},${blu})`;
      ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      ctx.fillStyle = `rgba(0,0,0,${0.08 + rand() * 0.14})`;
      ctx.fillRect(x + 2, y + bh - 6, bw - 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

function createSkylineTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Night sky gradient (kept controlled <= 0.65 sRGB so white cue ball never silhouettes!)
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0.0, '#070e1c');
  sky.addColorStop(0.55, '#0f203d');
  sky.addColorStop(0.84, '#1b355c');
  sky.addColorStop(1.0, '#0b1424');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle stars & horizon haze
  let seed = 7717;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 85; i++) {
    ctx.fillStyle = `rgba(205, 226, 255, ${0.15 + rand() * 0.45})`;
    ctx.fillRect(rand() * w, rand() * h * 0.48, 2, 2);
  }

  // Far & near skyscraper layers
  const drawLayer = (count: number, minH: number, maxH: number, bodyCol: string, winAlpha: number) => {
    for (let i = 0; i < count; i++) {
      const bw = 26 + rand() * 64;
      const bh = minH + rand() * (maxH - minH);
      const bx = (i / count) * w + (rand() - 0.5) * 35;
      const by = h - bh;
      ctx.fillStyle = bodyCol;
      ctx.fillRect(bx, by, bw, bh);
      // Spire on some towers
      if (rand() > 0.72) {
        ctx.fillRect(bx + bw * 0.46, by - 26, 3, 26);
        ctx.fillStyle = 'rgba(255, 84, 72, 0.75)';
        ctx.fillRect(bx + bw * 0.45, by - 28, 5, 4);
      }
      // Lit office/apartment windows
      for (let wy = by + 10; wy < h - 18; wy += 10) {
        for (let wx = bx + 5; wx < bx + bw - 6; wx += 8) {
          if (rand() > 0.52) {
            const warm = rand() > 0.42;
            ctx.fillStyle = warm
              ? `rgba(255, 214, 148, ${winAlpha * (0.45 + rand() * 0.55)})`
              : `rgba(148, 206, 255, ${winAlpha * (0.35 + rand() * 0.5)})`;
            ctx.fillRect(wx, wy, 4, 5);
          }
        }
      }
    }
  };
  drawLayer(26, 120, 290, '#0a1426', 0.45);
  drawLayer(18, 90, 240, '#060c18', 0.72);

  // River reflection shimmer along bottom strip
  const water = ctx.createLinearGradient(0, h * 0.84, 0, h);
  water.addColorStop(0, 'rgba(32, 68, 118, 0.35)');
  water.addColorStop(1, 'rgba(5, 10, 20, 0.92)');
  ctx.fillStyle = water;
  ctx.fillRect(0, h * 0.84, w, h * 0.16);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNeonSignTexture(text: string, sub: string, mainColor: string, accentColor: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#120b09';
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 18;
  ctx.strokeRect(16, 16, 480, 160);

  ctx.font = '800 58px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = mainColor;
  ctx.shadowColor = mainColor;
  ctx.shadowBlur = 24;
  ctx.fillText(text, 256, 84);

  ctx.font = '700 22px -apple-system, sans-serif';
  ctx.fillStyle = accentColor;
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 12;
  ctx.fillText(sub, 256, 140);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShojiTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Soft warm diffused washi paper gradient (never blinding pure white)
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#ded6c5');
  g.addColorStop(0.5, '#d5ccb8');
  g.addColorStop(1, '#c3b8a3');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle kozo fiber mottling
  let seed = 9187;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 450; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,244,0.09)' : 'rgba(130,115,92,0.06)';
    ctx.fillRect(rand() * 512, rand() * 512, 10 + rand() * 32, 2);
  }

  // Fine kumiko cedar grid
  ctx.fillStyle = '#6c5238';
  for (let x = 0; x <= 512; x += 64) ctx.fillRect(x - 3, 0, 6, 512);
  for (let y = 0; y <= 512; y += 85) ctx.fillRect(0, y - 3, 512, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createScoreboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c1118';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#c89e4b';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 152);
  ctx.fillStyle = '#d9b166';
  ctx.font = '700 22px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WORLD CHAMPIONSHIP · CRUCIBLE ARENA', 256, 44);
  ctx.fillStyle = '#edf4ff';
  ctx.font = '800 54px -apple-system, sans-serif';
  ctx.fillText('TABLE 1   LIVE', 256, 114);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVenueEnvironment(renderer: THREE.WebGLRenderer, venueId: VenueId): THREE.Texture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (venueId === 'skyline_loft') {
    grad.addColorStop(0.0, '#0d1524');
    grad.addColorStop(0.45, '#192f52');
    grad.addColorStop(0.65, '#121b2b');
    grad.addColorStop(1.0, '#080c14');
  } else if (venueId === 'crucible_arena') {
    grad.addColorStop(0.0, '#0a0d14');
    grad.addColorStop(0.35, '#111622');
    grad.addColorStop(0.6, '#090b10');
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
    grad.addColorStop(0.45, '#3b281c');
    grad.addColorStop(0.68, '#231710');
    grad.addColorStop(1.0, '#130d09');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Zenith overhead light highlights (4:1-10:1 contrast cores for glossy phenolic balls!)
  if (venueId === 'skyline_loft' || venueId === 'timber_studio' || venueId === 'crucible_arena') {
    const stripCol = venueId === 'crucible_arena' ? 'rgba(246, 250, 255, 1.0)' : 'rgba(255, 250, 236, 1.0)';
    const lg = ctx.createLinearGradient(w * 0.22, 0, w * 0.78, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.18, stripCol);
    lg.addColorStop(0.82, stripCol);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(w * 0.22, h * 0.12, w * 0.56, 22);
  } else {
    for (const lx of [w * 0.34, w * 0.5, w * 0.66]) {
      const lg = ctx.createRadialGradient(lx, h * 0.16, 4, lx, h * 0.16, 54);
      lg.addColorStop(0, 'rgba(255, 248, 224, 1.0)');
      lg.addColorStop(0.32, 'rgba(255, 230, 178, 0.85)');
      lg.addColorStop(0.68, 'rgba(218, 165, 92, 0.25)');
      lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, h * 0.16, 54, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Venue-specific horizon reflection character
  if (venueId === 'skyline_loft') {
    const winBand = ctx.createLinearGradient(w * 0.25, h * 0.35, w * 0.75, h * 0.55);
    winBand.addColorStop(0, 'rgba(72, 146, 235, 0.0)');
    winBand.addColorStop(0.5, 'rgba(92, 170, 255, 0.45)');
    winBand.addColorStop(1, 'rgba(72, 146, 235, 0.0)');
    ctx.fillStyle = winBand;
    ctx.fillRect(w * 0.2, h * 0.32, w * 0.6, h * 0.24);
  } else if (venueId === 'brick_pool_hall') {
    const neon1 = ctx.createRadialGradient(w * 0.18, h * 0.44, 4, w * 0.18, h * 0.44, 58);
    neon1.addColorStop(0, 'rgba(255, 102, 74, 0.55)');
    neon1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neon1;
    ctx.fillRect(0, h * 0.2, w * 0.4, h * 0.5);
  } else if (venueId === 'timber_studio') {
    const shoji = ctx.createLinearGradient(0, h * 0.3, 0, h * 0.58);
    shoji.addColorStop(0, 'rgba(242, 232, 212, 0.0)');
    shoji.addColorStop(0.5, 'rgba(242, 232, 212, 0.55)');
    shoji.addColorStop(1, 'rgba(242, 232, 212, 0.0)');
    ctx.fillStyle = shoji;
    ctx.fillRect(w * 0.15, h * 0.3, w * 0.7, h * 0.28);
  } else if (venueId === 'crucible_arena') {
    ctx.fillStyle = 'rgba(245, 210, 128, 0.22)';
    ctx.fillRect(0, h * 0.55, w, 8);
  }

  const eqTex = new THREE.CanvasTexture(canvas);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(eqTex);
  eqTex.dispose();
  pmrem.dispose();
  return rt.texture;
}

// ---------- Prototype App ----------

const host = document.getElementById('canvas-host')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.03, 40);

const roomRoot = new THREE.Group();
const lampRoot = new THREE.Group();
const lightRoot = new THREE.Group();
const tableRoot = new THREE.Group();
const ballsRoot = new THREE.Group();
scene.add(roomRoot, lampRoot, lightRoot, tableRoot, ballsRoot);

const walnutTex = createWalnutTexture();
const hardwoodTex = createHardwoodFloorTexture();
const brickTex = createBrickTexture();
const skylineTex = createSkylineTexture();
const shojiTex = createShojiTexture();
const scoreboardTex = createScoreboardTexture();
const neonMainTex = createNeonSignTexture('8-BALL CLUB', 'OPEN LATE · EST. 1984', '#ff7448', '#44e5ff');
const neonSideTex = createNeonSignTexture('BILLIARDS', 'COLD DRINKS & TABLES', '#ffc552', '#ff5768');

let envTexture: THREE.Texture | null = null;
let feltTexSet: FeltTextureSet | null = null;

// Parse initial URL search params
const params = new URLSearchParams(window.location.search);
let currentVenueIdx = Math.max(
  0,
  VENUES.findIndex((v) => v.id === (params.get('venue') as VenueId))
);
let currentFelt: FeltTheme = (params.get('felt') as FeltTheme) || 'tournament_green';
if (!FELT_PALETTES[currentFelt]) currentFelt = 'tournament_green';
let currentMode: GameMode = params.get('mode') === 'snooker' ? 'snooker' : 'chinese8';
let currentCam: CameraPreset = (params.get('cam') as CameraPreset) || 'orbit';
let matchCabinet = params.get('cabinet') !== 'walnut';
let orbitAngle = 2.38;

function disposeGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}

function buildRoom(venue: VenueSpec): void {
  disposeGroup(roomRoot);
  disposeGroup(lampRoot);
  disposeGroup(lightRoot);

  scene.background = new THREE.Color(venue.bgHex);
  scene.fog = new THREE.FogExp2(venue.fogHex, venue.fogDensity);
  renderer.toneMappingExposure = venue.exposure;

  if (envTexture) envTexture.dispose();
  envTexture = createVenueEnvironment(renderer, venue.id);
  scene.environment = envTexture;

  const floorY = -0.82;

  if (venue.id === 'walnut_parlor') {
    const roomW = 9.8;
    const roomD = 7.8;
    const ceilY = 2.75;
    const wallH = ceilY - floorY;

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: hardwoodTex, roughness: 0.45, metalness: 0.05 })
    );
    floor.position.y = floorY;
    floor.receiveShadow = true;
    roomRoot.add(floor);

    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 3.0).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3b171b, roughness: 0.92 })
    );
    rug.position.y = floorY + 0.004;
    rug.receiveShadow = true;
    roomRoot.add(rug);

    const upperMat = new THREE.MeshStandardMaterial({ color: 0x1e221e, roughness: 0.85 });
    const wainscotMat = new THREE.MeshStandardMaterial({
      map: walnutTex.map,
      roughnessMap: walnutTex.roughnessMap,
      roughness: 0.48,
      color: 0x8c6850,
    });
    const addWall = (w: number, x: number, z: number, ry: number) => {
      const up = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), upperMat);
      up.position.set(x, floorY + wallH * 0.5, z);
      up.rotation.y = ry;
      roomRoot.add(up);
      const low = new THREE.Mesh(new THREE.BoxGeometry(w, 1.18, 0.05), wainscotMat);
      low.position.set(x, floorY + 0.59, z);
      low.rotation.y = ry;
      roomRoot.add(low);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.09), wainscotMat);
      rail.position.set(x, floorY + 1.21, z);
      rail.rotation.y = ry;
      roomRoot.add(rail);
    };
    addWall(roomW, 0, -roomD * 0.5, 0);
    addWall(roomW, 0, roomD * 0.5, Math.PI);
    addWall(roomD, -roomW * 0.5, 0, Math.PI / 2);
    addWall(roomD, roomW * 0.5, 0, -Math.PI / 2);

    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x16110d, roughness: 0.9 })
    );
    ceil.position.y = ceilY;
    roomRoot.add(ceil);

    // Wall cue rack
    const rack = new THREE.Group();
    rack.position.set(0, 0.55, -roomD * 0.5 + 0.09);
    rack.add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.45, 0.04), wainscotMat));
    const sMat = new THREE.MeshStandardMaterial({ color: 0xd9b884, roughness: 0.35 });
    const bMat = new THREE.MeshStandardMaterial({ color: 0x261611, roughness: 0.28 });
    for (let i = -3; i <= 3; i++) {
      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.65, 10), bMat);
      butt.position.set(i * 0.14, -0.32, 0.05);
      rack.add(butt);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.72, 10), sMat);
      shaft.position.set(i * 0.14, 0.34, 0.05);
      rack.add(shaft);
    }
    roomRoot.add(rack);

    // Classic 3-shade emerald & brass billiard lamp
    buildThreeShadeLamp(1.62, ceilY, 0x0e4f2d, 0x0a2e19, 0xc59a47);
    addPerimeterSconces(0xffcb8a, 1.85, [
      [-4.1, 1.35, -3.2],
      [4.1, 1.35, -3.2],
      [-4.1, 1.35, 3.2],
      [4.1, 1.35, 3.2],
    ]);
  } else if (venue.id === 'skyline_loft') {
    const roomW = 10.8;
    const roomD = 8.4;
    const ceilY = 3.15;
    const wallH = ceilY - floorY;

    // Dark polished concrete floor + minimalist slate rug
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.32, metalness: 0.12 })
    );
    floor.position.y = floorY;
    floor.receiveShadow = true;
    roomRoot.add(floor);

    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(5.0, 3.2).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x151922, roughness: 0.94 })
    );
    rug.position.y = floorY + 0.005;
    rug.receiveShadow = true;
    roomRoot.add(rug);

    // Panoramic Night City Skyline behind the far wall (-Z) & right corner (+X)
    const skyMat = new THREE.MeshBasicMaterial({ map: skylineTex });
    const farSky = new THREE.Mesh(new THREE.PlaneGeometry(roomW + 1.6, wallH + 0.4), skyMat);
    farSky.position.set(0, floorY + wallH * 0.5, -roomD * 0.5 - 0.55);
    roomRoot.add(farSky);

    const rightSky = new THREE.Mesh(new THREE.PlaneGeometry(roomD + 1.2, wallH + 0.4), skyMat);
    rightSky.position.set(roomW * 0.5 + 0.55, floorY + wallH * 0.5, 0);
    rightSky.rotation.y = -Math.PI / 2;
    roomRoot.add(rightSky);

    // Floor-to-ceiling black steel window mullions + subtle reflective glass
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.35, metalness: 0.85 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x7aa8e8,
      transparent: true,
      opacity: 0.09,
      roughness: 0.08,
      metalness: 0.1,
      reflectivity: 0.9,
    });
    const farGlass = new THREE.Mesh(new THREE.PlaneGeometry(roomW, wallH), glassMat);
    farGlass.position.set(0, floorY + wallH * 0.5, -roomD * 0.5 + 0.02);
    roomRoot.add(farGlass);
    for (let x = -roomW * 0.5; x <= roomW * 0.5; x += 1.35) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, wallH, 0.09), steelMat);
      m.position.set(x, floorY + wallH * 0.5, -roomD * 0.5 + 0.02);
      roomRoot.add(m);
    }
    for (const ty of [floorY + 0.25, 0.45, 1.95]) {
      const trans = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.05, 0.08), steelMat);
      trans.position.set(0, ty, -roomD * 0.5 + 0.02);
      roomRoot.add(trans);
    }
    for (let z = -roomD * 0.5; z <= roomD * 0.5; z += 1.4) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, wallH, 0.06), steelMat);
      m.position.set(roomW * 0.5 - 0.02, floorY + wallH * 0.5, z);
      roomRoot.add(m);
    }

    // Solid architectural charcoal walls on +Z and -X
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x181d26, roughness: 0.78 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(roomW, wallH), wallMat);
    backWall.position.set(0, floorY + wallH * 0.5, roomD * 0.5);
    backWall.rotation.y = Math.PI;
    roomRoot.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(roomD, wallH), wallMat);
    leftWall.position.set(-roomW * 0.5, floorY + wallH * 0.5, 0);
    leftWall.rotation.y = Math.PI / 2;
    roomRoot.add(leftWall);

    // Warm indirect cove LED strip along left lounge wall
    const coveBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.04, 4.6),
      new THREE.MeshBasicMaterial({ color: 0xffd7a1 })
    );
    coveBar.position.set(-roomW * 0.5 + 0.08, 1.65, 0);
    roomRoot.add(coveBar);

    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.85 })
    );
    ceil.position.y = ceilY;
    roomRoot.add(ceil);

    // Floating slim linear LED bar fixture
    buildLinearLedLamp(1.74, ceilY, 0x1a1d24, 0xdce4ee);
    addPerimeterSconces(0x5da4ff, 1.4, [
      [-2.8, 1.4, -3.5],
      [2.8, 1.4, -3.5],
    ]);
    addPerimeterSconces(0xffc98b, 1.2, [[-4.6, 1.5, 0]]);
  } else if (venue.id === 'crucible_arena') {
    const roomW = 14.5;
    const roomD = 12.0;
    const ceilY = 4.5;

    // Dark tournament stage carpet
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x11141c, roughness: 0.94 })
    );
    floor.position.y = floorY;
    floor.receiveShadow = true;
    roomRoot.add(floor);

    // Match stage subtle baize-edged rug
    const stageMat = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 4.4).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1a1e29, roughness: 0.88 })
    );
    stageMat.position.y = floorY + 0.006;
    stageMat.receiveShadow = true;
    roomRoot.add(stageMat);

    // Perimeter low sponsor barriers (~0.92m high, >= 2.0m clearance from table rails)
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x181c26, roughness: 0.65 });
    const trimGlowMat = new THREE.MeshBasicMaterial({ color: 0xe6be68 });
    const bx = 3.7;
    const bz = 2.75;
    const addBarrier = (len: number, x: number, z: number, ry: number) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 0.92, 0.12), barrierMat);
      wall.position.set(x, floorY + 0.46, z);
      wall.rotation.y = ry;
      roomRoot.add(wall);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(len - 0.12, 0.035, 0.135), trimGlowMat);
      glow.position.set(x, floorY + 0.86, z);
      glow.rotation.y = ry;
      roomRoot.add(glow);
    };
    addBarrier(bx * 2, 0, -bz, 0);
    addBarrier(bx * 2, 0, bz, 0);
    addBarrier(bz * 2, -bx, 0, Math.PI / 2);
    addBarrier(bz * 2, bx, 0, Math.PI / 2);

    // 3-sided Crucible tiered dark spectator stands (steep ~32° rake)
    const riserMat = new THREE.MeshStandardMaterial({ color: 0x141319, roughness: 0.92 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x2f131b, roughness: 0.85 });
    for (let row = 0; row < 6; row++) {
      const hStep = floorY + 0.55 + row * 0.44;
      const distZ = bz + 0.65 + row * 0.62;
      const riserFar = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.42, 0.58), riserMat);
      riserFar.position.set(0, hStep, -distZ);
      roomRoot.add(riserFar);
      const seatsFar = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.24, 0.34), seatMat);
      seatsFar.position.set(0, hStep + 0.31, -distZ);
      roomRoot.add(seatsFar);

      const distX = bx + 0.65 + row * 0.62;
      for (const side of [-1, 1]) {
        const riserSide = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.42, 7.2), riserMat);
        riserSide.position.set(side * distX, hStep, 0);
        roomRoot.add(riserSide);
        const seatsSide = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 6.8), seatMat);
        seatsSide.position.set(side * distX, hStep + 0.31, 0);
        roomRoot.add(seatsSide);
      }
    }

    // Elevated Broadcast Digital Scoreboards on far (-Z) and foot (+X) tiers
    const boardMat = new THREE.MeshBasicMaterial({ map: scoreboardTex });
    const boardFar = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.18), boardMat);
    boardFar.position.set(0, 2.25, -bz - 3.3);
    roomRoot.add(boardFar);
    const boardFoot = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.06), boardMat);
    boardFoot.position.set(bx + 3.3, 2.15, 0);
    boardFoot.rotation.y = -Math.PI / 2;
    roomRoot.add(boardFoot);
    // Overhead Black Steel Broadcast Box-Truss Gantry (y = 2.38m)
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x1b1e25, roughness: 0.45, metalness: 0.78 });
    const panelMat = new THREE.MeshBasicMaterial({ color: 0xf7fbff });
    const gantryY = 2.38;
    for (const gz of [-0.55, 0.55]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 0.14), trussMat);
      beam.position.set(0, gantryY, gz);
      lampRoot.add(beam);
    }
    for (const gx of [-1.75, 0, 1.75]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.24), trussMat);
      cross.position.set(gx, gantryY, 0);
      lampRoot.add(cross);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, ceilY - gantryY, 8), trussMat);
      wire.position.set(gx, (ceilY + gantryY) * 0.5, 0);
      lampRoot.add(wire);
    }
    const ledBox = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.78), trussMat);
    ledBox.position.set(0, gantryY - 0.08, 0);
    lampRoot.add(ledBox);
    const ledFace = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 0.66).rotateX(Math.PI / 2), panelMat);
    ledFace.position.set(0, gantryY - 0.125, 0);
    lampRoot.add(ledFace);
  } else if (venue.id === 'brick_pool_hall') {
    const roomW = 11.2;
    const roomD = 8.6;
    const ceilY = 3.4;
    const wallH = ceilY - floorY;

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: hardwoodTex, color: 0xa48c78, roughness: 0.58 })
    );
    floor.position.y = floorY;
    floor.receiveShadow = true;
    roomRoot.add(floor);

    const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88, metalness: 0.02 });
    const addBrickWall = (w: number, x: number, z: number, ry: number) => {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), brickMat);
      wall.position.set(x, floorY + wallH * 0.5, z);
      wall.rotation.y = ry;
      roomRoot.add(wall);
    };
    addBrickWall(roomW, 0, -roomD * 0.5, 0);
    addBrickWall(roomW, 0, roomD * 0.5, Math.PI);
    addBrickWall(roomD, -roomW * 0.5, 0, Math.PI / 2);
    addBrickWall(roomD, roomW * 0.5, 0, -Math.PI / 2);

    // Exposed timber ceiling beams
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.78 });
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1a110d, roughness: 0.92 })
    );
    ceil.position.y = ceilY;
    roomRoot.add(ceil);
    for (let bx = -4.5; bx <= 4.5; bx += 2.25) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, roomD), beamMat);
      beam.position.set(bx, ceilY - 0.14, 0);
      roomRoot.add(beam);
    }

    // Vintage Neon Signs framed above table horizon on -Z and +X walls
    const sign1 = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.82),
      new THREE.MeshBasicMaterial({ map: neonMainTex })
    );
    sign1.position.set(1.2, 1.15, -roomD * 0.5 + 0.06);
    roomRoot.add(sign1);

    const sign2 = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.76),
      new THREE.MeshBasicMaterial({ map: neonSideTex })
    );
    sign2.position.set(roomW * 0.5 - 0.06, 1.15, -0.4);
    sign2.rotation.y = -Math.PI / 2;
    roomRoot.add(sign2);
    // Neighborhood timber bar counter silhouette along left wall
    const barMat = new THREE.MeshStandardMaterial({ map: walnutTex.map, roughness: 0.55, color: 0x7c533b });
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.05, 4.2), barMat);
    barBase.position.set(-roomW * 0.5 + 0.45, floorY + 0.525, 0);
    roomRoot.add(barBase);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 4.4), barMat);
    barTop.position.set(-roomW * 0.5 + 0.5, floorY + 1.08, 0);
    roomRoot.add(barTop);

    // Industrial iron + copper-inside 3-shade pendant
    buildThreeShadeLamp(1.66, ceilY, 0x26282e, 0x3b2214, 0xb87344);
    addPerimeterSconces(0xff8e5c, 1.65, [
      [-2.3, 1.55, -3.7],
      [4.9, 1.5, -0.8],
    ]);
    addPerimeterSconces(0x52c8ff, 0.85, [[2.6, 1.5, -3.7]]);
  } else {
    // Modern Japanese Timber Studio
    const roomW = 10.2;
    const roomD = 8.0;
    const ceilY = 2.95;
    const wallH = ceilY - floorY;

    // Pale hinoki / tatami-inspired floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: hardwoodTex, color: 0xe6cda6, roughness: 0.56 })
    );
    floor.position.y = floorY;
    floor.receiveShadow = true;
    roomRoot.add(floor);

    const tatamiMat = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 3.4).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x8d8f6e, roughness: 0.92 })
    );
    tatamiMat.position.y = floorY + 0.005;
    tatamiMat.receiveShadow = true;
    roomRoot.add(tatamiMat);

    // Warm lime plaster outer walls
    const plasterMat = new THREE.MeshStandardMaterial({ color: 0x9b9283, roughness: 0.9 });
    const addPlasterWall = (w: number, x: number, z: number, ry: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), plasterMat);
      m.position.set(x, floorY + wallH * 0.5, z);
      m.rotation.y = ry;
      roomRoot.add(m);
    };
    addPlasterWall(roomW, 0, -roomD * 0.5, 0);
    addPlasterWall(roomW, 0, roomD * 0.5, Math.PI);
    addPlasterWall(roomD, -roomW * 0.5, 0, Math.PI / 2);
    addPlasterWall(roomD, roomW * 0.5, 0, -Math.PI / 2);

    // Translucent Shoji diffused daylight screen wall on -Z
    const shojiMat = new THREE.MeshStandardMaterial({
      map: shojiTex,
      emissive: new THREE.Color(0xefe3cb),
      emissiveMap: shojiTex,
      emissiveIntensity: 0.55,
      roughness: 0.95,
    });
    const shojiPanelFar = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.45), shojiMat);
    shojiPanelFar.position.set(0, floorY + 1.48, -roomD * 0.5 + 0.06);
    roomRoot.add(shojiPanelFar);

    const shojiPanelFoot = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.45), shojiMat);
    shojiPanelFoot.position.set(roomW * 0.5 - 0.06, floorY + 1.48, 0);
    shojiPanelFoot.rotation.y = -Math.PI / 2;
    roomRoot.add(shojiPanelFoot);

    // Vertical cedar slats (kumiko rhythm) flanking shoji screens & lining walls
    const cedarMat = new THREE.MeshStandardMaterial({ color: 0xb38a5e, roughness: 0.62 });
    for (let x = -4.8; x <= 4.8; x += 0.18) {
      if (Math.abs(x) < 2.95) continue;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, wallH, 0.08), cedarMat);
      slat.position.set(x, floorY + wallH * 0.5, -roomD * 0.5 + 0.06);
      roomRoot.add(slat);
    }
    for (let z = -3.6; z <= 3.6; z += 0.22) {
      const slatL = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH, 0.06), cedarMat);
      slatL.position.set(-roomW * 0.5 + 0.06, floorY + wallH * 0.5, z);
      roomRoot.add(slatL);
      if (Math.abs(z) < 2.35) continue;
      const slatR = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH, 0.06), cedarMat);
      slatR.position.set(roomW * 0.5 - 0.06, floorY + wallH * 0.5, z);
      roomRoot.add(slatR);
    }

    // Minimalist timber ceiling with subtle cross beams
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x736351, roughness: 0.88 })
    );
    ceil.position.y = ceilY;
    roomRoot.add(ceil);

    buildLinearLedLamp(1.78, ceilY, 0x2a2520, 0xc8a477);
    addPerimeterSconces(0xfff1d8, 1.3, [
      [-2.2, 1.4, -3.5],
      [2.2, 1.4, -3.5],
    ]);
  }

  // Table Lighting Rig (respecting WPA / EN 12193 contrast ratios)
  const spec = TABLE_SPECS[currentMode];
  const groundBounce =
    currentFelt === 'championship_blue' ? 0x163147 : currentFelt === 'burgundy' ? 0x3b161e : 0x183c27;
  lightRoot.add(new THREE.HemisphereLight(venue.hemiSky, groundBounce, venue.hemiIntensity));

  const keyLight = new THREE.DirectionalLight(venue.keyColor, venue.keyIntensity);
  keyLight.position.set(0, 2.55, 0.06);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.00018;
  keyLight.shadow.normalBias = 0.016;
  keyLight.shadow.radius = 5.5;
  const padX = spec.halfL + CUSHION_THICK + WOOD_BORDER + 0.22;
  const padZ = spec.halfW + CUSHION_THICK + WOOD_BORDER + 0.22;
  keyLight.shadow.camera.left = -padX;
  keyLight.shadow.camera.right = padX;
  keyLight.shadow.camera.top = padZ;
  keyLight.shadow.camera.bottom = -padZ;
  keyLight.shadow.camera.near = 0.8;
  keyLight.shadow.camera.far = 4.4;
  keyLight.shadow.camera.updateProjectionMatrix();
  lightRoot.add(keyLight, keyLight.target);

  const lampSpan = spec.mode === 'snooker' ? 1.15 : 0.82;
  for (const lx of [-lampSpan, 0, lampSpan]) {
    const spot = new THREE.SpotLight(venue.spotColor, venue.spotIntensity, 8.8, Math.PI * 0.48, 0.88, 1.35);
    spot.position.set(lx, 1.56, 0);
    spot.target.position.set(lx * 0.92, 0, 0);
    lightRoot.add(spot, spot.target);
  }
}

function buildThreeShadeLamp(
  lampY: number,
  ceilY: number,
  shadeHex: number,
  emissiveHex: number,
  metalHex: number
): void {
  const metalMat = new THREE.MeshStandardMaterial({ color: metalHex, roughness: 0.24, metalness: 0.86 });
  const shadeMat = new THREE.MeshPhysicalMaterial({
    color: shadeHex,
    roughness: 0.2,
    metalness: 0.12,
    clearcoat: 0.7,
    emissive: emissiveHex,
    emissiveIntensity: 0.45,
    side: THREE.DoubleSide,
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.25, 16), metalMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = lampY;
  lampRoot.add(bar);

  for (const dx of [-0.75, 0.75]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, ceilY - lampY, 10), metalMat);
    rod.position.set(dx, (ceilY + lampY) * 0.5, 0);
    lampRoot.add(rod);
  }
  for (const sx of [-0.88, 0, 0.88]) {
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.19, 28, 1, true), shadeMat);
    shade.position.set(sx, lampY - 0.11, 0);
    lampRoot.add(shade);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.009, 10, 28), metalMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.set(sx, lampY - 0.205, 0);
    lampRoot.add(trim);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), bulbMat);
    bulb.position.set(sx, lampY - 0.15, 0);
    lampRoot.add(bulb);
  }
}

function buildLinearLedLamp(lampY: number, ceilY: number, bodyHex: number, trimHex: number): void {
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.32, metalness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.28, metalness: 0.75 });
  const faceMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.065, 0.22), bodyMat);
  body.position.y = lampY;
  lampRoot.add(body);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.018, 0.24), trimMat);
  trim.position.y = lampY + 0.028;
  lampRoot.add(trim);
  const diff = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 0.17).rotateX(Math.PI / 2), faceMat);
  diff.position.y = lampY - 0.034;
  lampRoot.add(diff);

  for (const dx of [-0.95, 0.95]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, ceilY - lampY, 8), trimMat);
    cable.position.set(dx, (ceilY + lampY) * 0.5, 0);
    lampRoot.add(cable);
  }
}

function addPerimeterSconces(color: number, intensity: number, positions: Array<[number, number, number]>): void {
  for (const [x, y, z] of positions) {
    const pt = new THREE.PointLight(color, intensity, 9.0, 1.5);
    pt.position.set(x, y, z);
    lightRoot.add(pt);
  }
}

function buildTableAndBalls(venue: VenueSpec): void {
  disposeGroup(tableRoot);
  disposeGroup(ballsRoot);

  const spec = TABLE_SPECS[currentMode];
  if (feltTexSet) {
    feltTexSet.map.dispose();
    feltTexSet.normalMap.dispose();
    feltTexSet.roughnessMap.dispose();
    feltTexSet.bedAoMap.dispose();
    feltTexSet.bedPatinaMap.dispose();
  }
  feltTexSet = createFeltTextures(currentFelt, spec);
  const palette = FELT_PALETTES[currentFelt];
  const { halfL, halfW } = spec;
  const { cushionTopY: railH, walnutTopY: railTopY } = getTableRailHeights(spec);

  const feltMat = new THREE.MeshPhysicalMaterial({
    map: feltTexSet.map,
    normalMap: feltTexSet.normalMap,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: feltTexSet.roughnessMap,
    roughness: 1.0,
    sheen: 0.72,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(palette.sheenHex),
    envMapIntensity: 0.35,
  });

  const woodColor = matchCabinet ? venue.cabinetColor : 0xffffff;
  const woodRough = matchCabinet ? venue.cabinetRoughness : 0.42;
  const hwColor = matchCabinet ? venue.hardwareColor : 0xcba04e;
  const hwMetal = matchCabinet ? venue.hardwareMetalness : 0.9;
  const hwRough = matchCabinet ? venue.hardwareRoughness : 0.22;

  const railWoodMat = new THREE.MeshPhysicalMaterial({
    map: walnutTex.map,
    roughnessMap: walnutTex.roughnessMap,
    color: new THREE.Color(woodColor),
    roughness: woodRough,
    metalness: 0.04,
    clearcoat: 0.38,
    clearcoatRoughness: 0.3,
    envMapIntensity: 0.72,
  });
  const hwMat = new THREE.MeshStandardMaterial({
    color: hwColor,
    metalness: hwMetal,
    roughness: hwRough,
  });

  const outerHalfL = halfL + CUSHION_THICK + WOOD_BORDER;
  const outerHalfW = halfW + CUSHION_THICK + WOOD_BORDER;

  // Bed
  const bed = new THREE.Mesh(new THREE.BoxGeometry(outerHalfL * 2 - 0.03, 0.02, outerHalfW * 2 - 0.03), feltMat);
  bed.position.y = -0.01;
  bed.receiveShadow = true;
  tableRoot.add(bed);

  // Cushions & Wooden Rails
  const geom = buildCushionGeometry(spec);
  const cushionMat = new THREE.MeshPhysicalMaterial({
    map: feltTexSet.map,
    color: new THREE.Color(0xcad8cf),
    roughness: 0.96,
    sheen: 0.56,
    sheenColor: new THREE.Color(palette.sheenHex),
    envMapIntensity: 0.3,
  });
  for (const seg of geom.segments) {
    const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
    if (len < 0.02) continue;
    const midX = (seg.ax + seg.bx) * 0.5;
    const midZ = (seg.az + seg.bz) * 0.5;
    const ang = Math.atan2(seg.bz - seg.az, seg.bx - seg.ax);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(len, railH, CUSHION_THICK), cushionMat);
    bar.position.set(midX - seg.nx * CUSHION_THICK * 0.5, railH * 0.5, midZ - seg.nz * CUSHION_THICK * 0.5);
    bar.rotation.y = -ang;
    bar.castShadow = true;
    bar.receiveShadow = true;
    tableRoot.add(bar);
  }

  // Outer perimeter rails & cabinet apron
  const railLong = new THREE.BoxGeometry(outerHalfL * 2, railTopY + 0.04, WOOD_BORDER);
  for (const sz of [-1, 1]) {
    const m = new THREE.Mesh(railLong, railWoodMat);
    m.position.set(0, (railTopY - 0.04) * 0.5, sz * (halfW + CUSHION_THICK + WOOD_BORDER * 0.5));
    m.castShadow = true;
    m.receiveShadow = true;
    tableRoot.add(m);
  }
  const railShort = new THREE.BoxGeometry(WOOD_BORDER, railTopY + 0.04, outerHalfW * 2 - WOOD_BORDER * 2);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(railShort, railWoodMat);
    m.position.set(sx * (halfL + CUSHION_THICK + WOOD_BORDER * 0.5), (railTopY - 0.04) * 0.5, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    tableRoot.add(m);
  }

  // Apron & 4 Legs
  const apron = new THREE.Mesh(new THREE.BoxGeometry(outerHalfL * 1.94, 0.24, outerHalfW * 1.9), railWoodMat);
  apron.position.y = -0.14;
  apron.castShadow = true;
  tableRoot.add(apron);
  const legGeom = new THREE.CylinderGeometry(0.068, 0.052, 0.64, 16);
  for (const lx of [-halfL * 0.85, halfL * 0.85]) {
    for (const lz of [-halfW * 0.82, halfW * 0.82]) {
      const leg = new THREE.Mesh(legGeom, railWoodMat);
      leg.position.set(lx, -0.5, lz);
      leg.castShadow = true;
      tableRoot.add(leg);
    }
  }

  // Pocket rings & hardware plates
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x050404 });
  for (const p of spec.pockets) {
    const well = new THREE.Mesh(new THREE.CircleGeometry(p.dropRadius * 1.02, 24).rotateX(-Math.PI / 2), holeMat);
    well.position.set(p.dropX, 0.002, p.dropZ);
    tableRoot.add(well);
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(p.dropRadius * 1.18, 0.014, 10, 24, Math.PI * 1.25),
      hwMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(p.dropX, railTopY + 0.004, p.dropZ);
    tableRoot.add(collar);
  }

  // Real racked balls (matching production clearcoat phenolic material!)
  const engine = currentMode === 'snooker' ? new SnookerEngine() : new Chinese8BallEngine();
  const balls = engine.startNewFrame(0);
  const sphereGeom = new THREE.SphereGeometry(spec.ballRadius, 32, 24);
  for (const b of balls) {
    const tex =
      currentMode === 'snooker'
        ? createSnookerBallTexture(b.colorHex, b.kind === 'cue')
        : createPoolBallTexture(b.number, b.colorHex);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.075,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.35,
    });
    const mesh = new THREE.Mesh(sphereGeom, mat);
    mesh.position.set(b.x, spec.ballRadius, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    ballsRoot.add(mesh);
  }
}

function updateUrl(): void {
  const u = new URL(window.location.href);
  u.searchParams.set('venue', VENUES[currentVenueIdx].id);
  u.searchParams.set('felt', currentFelt);
  u.searchParams.set('mode', currentMode);
  u.searchParams.set('cam', currentCam);
  u.searchParams.set('cabinet', matchCabinet ? 'matched' : 'walnut');
  window.history.replaceState({}, '', u.toString());
}

function applyAll(): void {
  const venue = VENUES[currentVenueIdx];
  buildRoom(venue);
  buildTableAndBalls(venue);
  updateUrl();
  renderHud();
}

function renderHud(): void {
  const v = VENUES[currentVenueIdx];
  document.getElementById('proto-info')!.innerHTML = `
    <div class="proto-tag">PROTOTYPE · 5 VENUES (${currentVenueIdx + 1}/${VENUES.length})</div>
    <div class="proto-title">${v.nameZh} <span style="font-size:12px;color:#b6aa98;font-weight:500">${v.nameEn}</span></div>
    <div class="proto-meta">${v.taglineZh}<br>曝光 Exposure ${v.exposure.toFixed(2)} · 雾浓度 ${v.fogDensity} · 球桌木框: <b>${matchCabinet ? '随球室定制' : '统一经典胡桃木'}</b></div>
  `;

  document.getElementById('sw-label')!.innerHTML = `${v.nameZh}<span class="sw-sub">${v.id}</span>`;

  const top = document.getElementById('proto-top')!;
  const felts: Array<[FeltTheme, string]> = [
    ['tournament_green', '赛级绿'],
    ['championship_blue', '锦标蓝'],
    ['snooker_emerald', '祖母绿'],
    ['burgundy', '酒红'],
  ];
  const cams: Array<[CameraPreset, string]> = [
    ['orbit', '环绕球房'],
    ['aim', '击球视角'],
    ['cue_closeup', '白球反光特写'],
    ['overhead', '俯视'],
  ];
  top.innerHTML = `
    ${cams.map(([id, lbl]) => `<button class="ctrl-pill ${currentCam === id ? 'active' : ''}" data-cam="${id}">${lbl}</button>`).join('')}
    ${felts.map(([id, lbl]) => `<button class="ctrl-pill ${currentFelt === id ? 'active' : ''}" data-felt="${id}">${lbl}</button>`).join('')}
    <button class="ctrl-pill ${currentMode === 'snooker' ? 'active' : ''}" id="btn-mode">${currentMode === 'snooker' ? '12ft 斯诺克' : '9ft 中式八球'}</button>
    <button class="ctrl-pill ${matchCabinet ? 'active' : ''}" id="btn-cabinet">${matchCabinet ? '桌框: 随球室' : '桌框: 统一胡桃木'}</button>
  `;
  top.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) =>
    b.addEventListener('click', () => {
      currentCam = b.dataset.cam as CameraPreset;
      updateUrl();
      renderHud();
    })
  );
  top.querySelectorAll<HTMLButtonElement>('[data-felt]').forEach((b) =>
    b.addEventListener('click', () => {
      currentFelt = b.dataset.felt as FeltTheme;
      applyAll();
    })
  );
  top.querySelector('#btn-mode')?.addEventListener('click', () => {
    currentMode = currentMode === 'snooker' ? 'chinese8' : 'snooker';
    applyAll();
  });
  top.querySelector('#btn-cabinet')?.addEventListener('click', () => {
    matchCabinet = !matchCabinet;
    applyAll();
  });
}

function stepVenue(delta: number): void {
  currentVenueIdx = (currentVenueIdx + delta + VENUES.length) % VENUES.length;
  applyAll();
}

document.getElementById('sw-prev')!.addEventListener('click', () => stepVenue(-1));
document.getElementById('sw-next')!.addEventListener('click', () => stepVenue(1));
window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft') stepVenue(-1);
  else if (e.code === 'ArrowRight') stepVenue(1);
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Expose helper for automated visual inspection screenshots
(window as unknown as Record<string, unknown>).__protoVenues = {
  setState: (opts: { venue?: VenueId; cam?: CameraPreset; felt?: FeltTheme; mode?: GameMode; cabinet?: boolean }) => {
    if (opts.venue) {
      const idx = VENUES.findIndex((v) => v.id === opts.venue);
      if (idx >= 0) currentVenueIdx = idx;
    }
    if (opts.cam) currentCam = opts.cam;
    if (opts.felt) currentFelt = opts.felt;
    if (opts.mode) currentMode = opts.mode;
    if (typeof opts.cabinet === 'boolean') matchCabinet = opts.cabinet;
    applyAll();
  },
};

applyAll();

let lastMs = performance.now();
function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastMs) / 1000);
  lastMs = now;

  const spec = TABLE_SPECS[currentMode];
  if (currentCam === 'orbit') {
    orbitAngle += dt * 0.12;
    const dist = currentMode === 'snooker' ? 3.7 : 3.0;
    camera.position.set(Math.cos(orbitAngle) * dist, 1.05, Math.sin(orbitAngle) * dist);
    camera.lookAt(0.15, 0.32, -0.1);
  } else if (currentCam === 'aim') {
    camera.position.set(-spec.halfL - 0.72, 0.56, 0.04);
    camera.lookAt(spec.halfL * 0.55, 0.08, 0);
  } else if (currentCam === 'cue_closeup') {
    camera.position.set(-spec.halfL * 0.55 - 0.34, 0.2, 0.24);
    camera.lookAt(-spec.halfL * 0.55, 0.03, 0);
  } else {
    camera.position.set(0, currentMode === 'snooker' ? 3.9 : 2.9, 0.02);
    camera.lookAt(0, 0, 0);
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(tick);
