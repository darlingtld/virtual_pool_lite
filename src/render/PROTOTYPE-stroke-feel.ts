/**
 * PROTOTYPE (throwaway): Three tactile stroke-feel variants in the live 3D table view,
 * switchable via `?variant=A|B|C` and the floating bottom bar (`←` / `→`).
 */
import * as THREE from 'three';
import { LoungeScene } from './LoungeScene';
import { CameraRig } from './CameraRig';
import { PhysicsWorld, FIXED_DT, createBallState } from '../physics/PhysicsWorld';
import { TABLE_SPECS } from '../physics/tableSpecs';
import { SoundEngine } from '../audio/SoundEngine';
import type { BallState } from '../types/game';

type VariantKey = 'A' | 'B' | 'C';

interface VariantProfile {
  key: VariantKey;
  title: string;
  desc: string;
  oneEuroMinCutoff: number;
  oneEuroBeta: number;
  wristSpringLambda: number; // 0 = raw 1:1
  followThroughScale: number;
  followDurationSec: number;
  gracefulWithdraw: boolean;
  shaftFlexAmpMm: number;
  shaftFreqHz: number;
  breathAmpMm: number;
  breathHz: number;
  impulsePitchDegMax: number;
  impulseFovKickMax: number;
  chalkPuffCount: number;
  settleHoldSec: number;
}

const VARIANTS: Record<VariantKey, VariantProfile> = {
  A: {
    key: 'A',
    title: 'A · 现版刚性基线 (v1.2.5 Legacy)',
    desc: '1:1 原始像素跟随；0.28s 跟进后直接 visible=false 瞬移消失；无杆身横振与巧粉微粒；镜头绝对死寂；停球 0ms 瞬切回瞄准。',
    oneEuroMinCutoff: 999,
    oneEuroBeta: 0,
    wristSpringLambda: 0,
    followThroughScale: 0.72,
    followDurationSec: 0.28,
    gracefulWithdraw: false,
    shaftFlexAmpMm: 0,
    shaftFreqHz: 45,
    breathAmpMm: 0,
    breathHz: 0.22,
    impulsePitchDegMax: 0,
    impulseFovKickMax: 0,
    chalkPuffCount: 0,
    settleHoldSec: 0,
  },
  B: {
    key: 'B',
    title: 'B · 均衡赛事拟真 (VP4 Balanced Sim · 推荐)',
    desc: '1€ 自适应滤波 + 轻柔腕部阻尼；真实触球帧对齐 + 10–22cm 跟进 + 46Hz 偏心微颤 + 顺滑抽杆渐隐；1.1mm 视觉呼吸（Shift 屏息且瞄准角 0.000° 零扰动）；击球后轻巧微冲量 + 0.45s 停球留白 + 细腻巧粉雾。',
    oneEuroMinCutoff: 1.2,
    oneEuroBeta: 0.018,
    wristSpringLambda: 42,
    followThroughScale: 1.0,
    followDurationSec: 0.62,
    gracefulWithdraw: true,
    shaftFlexAmpMm: 2.6,
    shaftFreqHz: 46,
    breathAmpMm: 1.1,
    breathHz: 0.23,
    impulsePitchDegMax: 0.42,
    impulseFovKickMax: 0.55,
    chalkPuffCount: 28,
    settleHoldSec: 0.45,
  },
  C: {
    key: 'C',
    title: 'C · 电影重感官冲击 (Broadcast Heavy)',
    desc: '更强腕部惯性与重杆阻尼；长达 0.85s 深跟进与明显杆身弹性弯曲；2.6mm 明显站姿呼吸起伏；冲球/大力击球强烈镜头后坐与视野冲击 + 浓密巧粉烟雾 + 0.75s 慢节奏留白。',
    oneEuroMinCutoff: 0.9,
    oneEuroBeta: 0.011,
    wristSpringLambda: 22,
    followThroughScale: 1.28,
    followDurationSec: 0.85,
    gracefulWithdraw: true,
    shaftFlexAmpMm: 5.4,
    shaftFreqHz: 42,
    breathAmpMm: 2.6,
    breathHz: 0.25,
    impulsePitchDegMax: 1.15,
    impulseFovKickMax: 1.45,
    chalkPuffCount: 56,
    settleHoldSec: 0.75,
  },
};

/* ---------- Pure 1-Euro Filter (Casiez et al. CHI 2012) ---------- */
class OneEuroFilter1D {
  private xPrev: number | null = null;
  private dxPrev = 0;

  public reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
  }

  private alpha(cutoffHz: number, dtSec: number): number {
    const tau = 1 / (2 * Math.PI * Math.max(0.05, cutoffHz));
    return 1 / (1 + tau / Math.max(0.0005, dtSec));
  }

  public filter(x: number, dtSec: number, minCutoff: number, beta: number): number {
    if (minCutoff > 200 || this.xPrev === null) {
      this.xPrev = x;
      return x;
    }
    const dx = (x - this.xPrev) / Math.max(0.001, dtSec);
    const edx = this.dxPrev + this.alpha(1.0, dtSec) * (dx - this.dxPrev);
    this.dxPrev = edx;
    const cutoff = minCutoff + beta * Math.abs(edx);
    const out = this.xPrev + this.alpha(cutoff, dtSec) * (x - this.xPrev);
    this.xPrev = out;
    return out;
  }
}

/* ---------- Setup Live 3D Scene ---------- */
const host = document.getElementById('canvas-host')!;
const lounge = new LoungeScene(host);
const spec = TABLE_SPECS.chinese8;
lounge.setVenue('skyline_loft');
lounge.setVenue('walnut_parlor');
lounge.rebuildTable(spec, 'tournament_green');
const cameraRig = new CameraRig();
const world = new PhysicsWorld(spec);
const sound = new SoundEngine();

const params = new URLSearchParams(window.location.search);
const initV = (params.get('variant')?.toUpperCase() ?? 'B') as VariantKey;
let currentVariant: VariantKey = initV === 'A' || initV === 'B' || initV === 'C' ? initV : 'B';

// Chalk puff instanced soft billboard mist (zero external assets)
function createChalkMistTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(130, 192, 245, 0.42)');
  grad.addColorStop(0.45, 'rgba(105, 170, 232, 0.16)');
  grad.addColorStop(1, 'rgba(90, 150, 215, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  return tex;
}
const MAX_PUFF = 64;
const puffGeo = new THREE.PlaneGeometry(0.011, 0.011);
const puffMat = new THREE.MeshBasicMaterial({
  map: createChalkMistTexture(),
  transparent: true,
  opacity: 0,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const puffInst = new THREE.InstancedMesh(puffGeo, puffMat, MAX_PUFF);
puffInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
puffInst.visible = false;
lounge.scene.add(puffInst);

interface PuffParticle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  scale: number;
}
let puffParticles: PuffParticle[] = [];
let puffElapsed = 0;
let puffDuration = 0.42;

function spawnChalkPuff(bx: number, by: number, bz: number, yaw: number, tipX: number, tipY: number, speed: number, miscue: boolean): void {
  const prof = VARIANTS[currentVariant];
  if (prof.chalkPuffCount <= 0) {
    puffInst.visible = false;
    return;
  }
  const intensity = miscue ? 1.0 : Math.min(1, (speed / 7.5) * (0.35 + 0.85 * Math.hypot(tipX, tipY)));
  if (intensity < 0.14) {
    puffInst.visible = false;
    return;
  }
  const fx = Math.cos(yaw), fz = Math.sin(yaw);
  const rx = -fz, rz = fx;
  const R = spec.ballRadius;
  const ox = bx - fx * R * 0.92 + rx * tipX * R;
  const oy = by + tipY * R;
  const oz = bz - fz * R * 0.92 + rz * tipX * R;

  puffParticles = [];
  for (let i = 0; i < prof.chalkPuffCount; i++) {
    const a = (i / prof.chalkPuffCount) * Math.PI * 2 + (i % 5) * 0.37;
    const spread = 0.08 + ((i * 17) % 19) * 0.014;
    puffParticles.push({
      x: ox,
      y: oy,
      z: oz,
      vx: -fx * (0.06 + spread * 0.4) + Math.cos(a) * spread * intensity,
      vy: 0.08 + Math.abs(Math.sin(a * 1.7)) * 0.22 * intensity,
      vz: -fz * (0.06 + spread * 0.4) + Math.sin(a) * spread * intensity,
      scale: (0.6 + (i % 4) * 0.32) * (miscue ? 1.35 : 1.0),
    });
  }
  puffElapsed = 0;
  puffDuration = miscue ? 0.58 : 0.42;
  puffMat.opacity = 0.48 * intensity;
  puffInst.count = puffParticles.length;
  puffInst.visible = true;
}

// Cue opacity helper for smooth withdrawal fade
function setCueOpacity(alpha: number): void {
  lounge.cueStick.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m.transparent = alpha < 0.995;
        m.opacity = alpha;
      }
    }
  });
}

/* ---------- Layouts ---------- */
let physicalAimYaw = 0;
let currentTipX = 0;
let currentTipY = 0;
let currentElevDeg = 4;
let shiftFineHeld = false;
let activeShotLabel = '待击球 (AIMING)';

const BALL_COLORS: Record<number, number> = {
  0: 0xf7f3e6, 1: 0xf2c230, 2: 0x1e5bc6, 3: 0xd93025, 4: 0x6a2c91,
  5: 0xe8711a, 6: 0x1b7f4b, 7: 0x7b241c, 8: 0x171717,
  9: 0xf2c230, 10: 0x1e5bc6, 11: 0xd93025, 12: 0x6a2c91,
  13: 0xe8711a, 14: 0x1b7f4b, 15: 0x7b241c,
};

function loadCutLayout(): void {
  const R = spec.ballRadius;
  const balls: BallState[] = [
    createBallState({ id: 0, number: 0, kind: 'cue', colorHex: BALL_COLORS[0], x: -0.58, z: 0.06, radius: R }),
    createBallState({ id: 1, number: 1, kind: 'solid', colorHex: BALL_COLORS[1], x: 0.42, z: -0.22, radius: R }),
    createBallState({ id: 8, number: 8, kind: 'eight', colorHex: BALL_COLORS[8], x: 0.78, z: 0.24, radius: R }),
  ];
  world.reset(balls);
  // Aim cue ball cleanly to pot the 1-ball into top-right corner pocket (#2)
  const p2 = spec.pockets[2];
  const pdx = p2.dropX - 0.42, pdz = p2.dropZ - (-0.22);
  const pd = Math.hypot(pdx, pdz);
  const gx = 0.42 - (pdx / pd) * 2 * R;
  const gz = -0.22 - (pdz / pd) * 2 * R;
  physicalAimYaw = Math.atan2(gz - 0.06, gx - (-0.58));
  cameraRig.aimPitchDeg = 9.5;
  cameraRig.aimDistance = 1.02;
  cameraRig.snapToAim(world.getCueBall(), physicalAimYaw, spec);
  lounge.syncBalls(world.balls, spec);
}

function loadBreakLayout(): void {
  const R = spec.ballRadius;
  const balls: BallState[] = [
    createBallState({ id: 0, number: 0, kind: 'cue', colorHex: BALL_COLORS[0], x: spec.headStringX, z: 0.02, radius: R }),
  ];
  let id = 1;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      balls.push(
        createBallState({
          id: id,
          number: id,
          kind: id === 8 ? 'eight' : id < 8 ? 'solid' : 'stripe',
          colorHex: BALL_COLORS[id],
          x: spec.footSpotX + row * R * Math.sqrt(3) * 1.001,
          z: (col - row / 2) * 2 * R * 1.001,
          radius: R,
        })
      );
      id++;
    }
  }
  world.reset(balls);
  physicalAimYaw = Math.atan2(0 - 0.02, spec.footSpotX - spec.headStringX);
  cameraRig.aimPitchDeg = 12;
  cameraRig.aimDistance = 1.12;
  cameraRig.snapToAim(world.getCueBall(), physicalAimYaw, spec);
  lounge.syncBalls(world.balls, spec);
}

/* ---------- Feel State Machine ---------- */
type Phase = 'AIMING' | 'AUTO_WINDUP' | 'SIMULATING' | 'SETTLE_HOLD';
let phase: Phase = 'AIMING';
let rawPullbackM = 0;
let dampedPullbackM = 0;
let isDraggingStroke = false;
let lastPointerY = 0;
let lastPointerT = 0;
const strokeFilter = new OneEuroFilter1D();
let dragSamples: Array<{ t: number; pos: number }> = [];

// Auto-windup preview state (for one-click comparison buttons)
let autoWindup: { elapsed: number; backM: number; speed: number; tipX: number; tipY: number; elev: number; miscue: boolean; label: string } | null = null;

// Post-impact Follow-Through + Shaft Flex + Withdrawal state
let followState: {
  elapsed: number;
  duration: number;
  maxFollowM: number;
  ballX: number; ballY: number; ballZ: number;
  yaw: number; elev: number; tipX: number; tipY: number;
  speed: number;
  miscue: boolean;
} | null = null;

// Post-contact Camera Impulse (strictly t > 0, zero aimYaw perturbation!)
let camImpulseElapsed = 99;
let camImpulseStrength = 0;
let settleElapsed = 0;
let lastFilterLagMs = 0;
let lastFollowPeakCm = 0;
let lastFlexPeakMm = 0;

function fireStrike(speed: number, tipX: number, tipY: number, elev: number, miscue: boolean, label: string): void {
  const cue = world.getCueBall();
  if (!cue) return;
  const prof = VARIANTS[currentVariant];
  currentTipX = tipX;
  currentTipY = tipY;
  currentElevDeg = elev;
  activeShotLabel = label;

  const bx = cue.x, by = cue.y, bz = cue.z;
  world.applyCueStrike(0, {
    yaw: physicalAimYaw,
    elevationDeg: elev,
    speed,
    tipX: miscue ? 0.86 : tipX,
    tipY,
    cueType: speed > 8 ? 'break_cue' : 'play_cue',
    safeTipRadius: miscue ? 0.65 : 0.78,
  });
  sound.playImpacts(world.getShotEvents().impacts, spec.halfL);

  const naturalFollow = Math.min(0.22, 0.065 + speed * 0.017) * prof.followThroughScale;
  lastFollowPeakCm = naturalFollow * 100;
  const offCenter = Math.max(0.18, Math.hypot(tipX, tipY));
  lastFlexPeakMm = prof.shaftFlexAmpMm * Math.min(1.25, (speed / 6.5) * (0.35 + 0.9 * offCenter));

  followState = {
    elapsed: 0,
    duration: prof.followDurationSec,
    maxFollowM: naturalFollow,
    ballX: bx, ballY: by, ballZ: bz,
    yaw: physicalAimYaw,
    elev,
    tipX, tipY,
    speed,
    miscue,
  };

  // Post-contact camera impulse (strictly t >= 0 after strike!)
  camImpulseElapsed = 0;
  camImpulseStrength = Math.min(1, Math.max(0, (speed - 1.4) / 7.8));

  spawnChalkPuff(bx, by, bz, physicalAimYaw, tipX, tipY, speed, miscue);
  cameraRig.holdCurrentStanceAfterStrike();
  phase = 'SIMULATING';
}

function triggerPresetShot(kind: 'touch' | 'draw' | 'side' | 'break' | 'miscue'): void {
  setCueOpacity(1);
  if (kind === 'break') {
    loadBreakLayout();
    lounge.cueStick.setCueModel('thunder_break');
    autoWindup = { elapsed: 0, backM: 0.36, speed: 9.4, tipX: 0, tipY: 0.12, elev: 5, miscue: false, label: '雷霆冲球 9.4 m/s' };
  } else {
    loadCutLayout();
    lounge.cueStick.setCueModel('classic_maple');
    if (kind === 'touch') {
      autoWindup = { elapsed: 0, backM: 0.11, speed: 1.5, tipX: 0, tipY: 0.15, elev: 4, miscue: false, label: '轻推薄切 1.5 m/s' };
    } else if (kind === 'draw') {
      autoWindup = { elapsed: 0, backM: 0.27, speed: 5.4, tipX: 0, tipY: -0.62, elev: 5, miscue: false, label: '强烈低杆 5.4 m/s' };
    } else if (kind === 'side') {
      autoWindup = { elapsed: 0, backM: 0.30, speed: 6.4, tipX: 0.58, tipY: 0.1, elev: 4, miscue: false, label: '大力右塞 6.4 m/s' };
    } else {
      autoWindup = { elapsed: 0, backM: 0.25, speed: 5.0, tipX: 0.78, tipY: 0.42, elev: 6, miscue: true, label: '边缘滑杆 Miscue' };
    }
  }
  currentTipX = autoWindup.tipX;
  currentTipY = autoWindup.tipY;
  currentElevDeg = autoWindup.elev;
  phase = 'AUTO_WINDUP';
}

/* ---------- Manual Mouse Push-Pull with Coalesced Events & 1-Euro Filter ---------- */
host.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (phase === 'SETTLE_HOLD') {
    // Skippable settle beat on any click!
    loadCutLayout();
    phase = 'AIMING';
  }
  if (phase !== 'AIMING') return;
  isDraggingStroke = true;
  rawPullbackM = 0;
  dampedPullbackM = 0;
  lastPointerY = e.clientY;
  lastPointerT = performance.now();
  strokeFilter.reset();
  dragSamples = [{ t: lastPointerT, pos: 0 }];
  host.setPointerCapture(e.pointerId);
});

host.addEventListener('pointermove', (e) => {
  if (!isDraggingStroke || phase !== 'AIMING') return;
  const prof = VARIANTS[currentVariant];
  const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
  const sampleList = events.length > 0 ? events : [e];
  // DPI / viewport height normalized sensitivity (42% viewport drag = 38 cm backswing)
  const metersPerCssPx = 0.38 / Math.max(320, window.innerHeight * 0.42);

  for (const ev of sampleList) {
    const now = ev.timeStamp > 0 ? ev.timeStamp : performance.now();
    const dtSec = Math.max(0.001, (now - lastPointerT) / 1000);
    const dy = ev.clientY - lastPointerY;
    lastPointerY = ev.clientY;
    lastPointerT = now;

    rawPullbackM = Math.max(-0.04, Math.min(0.42, rawPullbackM + dy * metersPerCssPx));
    const filteredPos = strokeFilter.filter(rawPullbackM, dtSec, prof.oneEuroMinCutoff, prof.oneEuroBeta);
    const estCutoff = prof.oneEuroMinCutoff > 200 ? 999 : prof.oneEuroMinCutoff + prof.oneEuroBeta * Math.abs(dy / dtSec);
    lastFilterLagMs = estCutoff > 200 ? 0 : (1000 / (2 * Math.PI * estCutoff));

    dragSamples.push({ t: now, pos: filteredPos });
    while (dragSamples.length > 2 && now - dragSamples[0].t > 75) dragSamples.shift();

    if (filteredPos <= 0 && dragSamples[0].pos > 0.015) {
      isDraggingStroke = false;
      const dtWindow = Math.max(0.012, (now - dragSamples[0].t) / 1000);
      const vCue = Math.max(0.4, (dragSamples[0].pos - Math.max(-0.04, filteredPos)) / dtWindow);
      const shotSpeed = Math.min(9.2, Math.max(0.6, vCue * 1.85));
      fireStrike(shotSpeed, currentTipX, currentTipY, currentElevDeg, false, `手拉出杆 ${shotSpeed.toFixed(1)} m/s`);
      return;
    }
  }
});

window.addEventListener('pointerup', () => {
  isDraggingStroke = false;
  rawPullbackM = 0;
});

/* ---------- UI & Variant Switcher ---------- */
function applyVariant(v: VariantKey): void {
  currentVariant = v;
  const url = new URL(window.location.href);
  url.searchParams.set('variant', v);
  window.history.replaceState({}, '', url.toString());

  const prof = VARIANTS[v];
  document.getElementById('sw-label')!.textContent = prof.title;
  document.getElementById('variant-desc')!.textContent = prof.desc;
  setCueOpacity(1);
  loadCutLayout();
  phase = 'AIMING';
}

document.getElementById('sw-prev')!.addEventListener('click', () => {
  const order: VariantKey[] = ['A', 'B', 'C'];
  applyVariant(order[(order.indexOf(currentVariant) + 2) % 3]);
});
document.getElementById('sw-next')!.addEventListener('click', () => {
  const order: VariantKey[] = ['A', 'B', 'C'];
  applyVariant(order[(order.indexOf(currentVariant) + 1) % 3]);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') document.getElementById('sw-prev')!.click();
  if (e.key === 'ArrowRight') document.getElementById('sw-next')!.click();
  if (e.key === 'Shift') { shiftFineHeld = true; syncShiftBtn(); }
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') { shiftFineHeld = false; syncShiftBtn(); }
});

function syncShiftBtn(): void {
  const btn = document.getElementById('toggle-shift')!;
  btn.textContent = `Shift 狙击屏息：${shiftFineHeld ? '开 (静止)' : '关'}`;
  btn.classList.toggle('active', shiftFineHeld);
}

document.getElementById('shot-touch')!.addEventListener('click', () => triggerPresetShot('touch'));
document.getElementById('shot-draw')!.addEventListener('click', () => triggerPresetShot('draw'));
document.getElementById('shot-side')!.addEventListener('click', () => triggerPresetShot('side'));
document.getElementById('shot-break')!.addEventListener('click', () => triggerPresetShot('break'));
document.getElementById('shot-miscue')!.addEventListener('click', () => triggerPresetShot('miscue'));
document.getElementById('toggle-shift')!.addEventListener('click', () => {
  shiftFineHeld = !shiftFineHeld;
  syncShiftBtn();
});
window.addEventListener('resize', () => lounge.resize(window.innerWidth, window.innerHeight));

/* ---------- Main Render Loop ---------- */
let prevNow = performance.now();
let physAccum = 0;
let breathClock = 0;
const dummyObj = new THREE.Object3D();

applyVariant(currentVariant);

function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - prevNow) / 1000);
  prevNow = now;
  const prof = VARIANTS[currentVariant];

  // 1. Auto-windup (backswing + pause + smooth forward delivery to exact contact frame)
  if (phase === 'AUTO_WINDUP' && autoWindup) {
    autoWindup.elapsed += dt;
    const t = autoWindup.elapsed;
    let pos = 0;
    if (t < 0.34) {
      // Smooth pullback
      const u = t / 0.34;
      pos = autoWindup.backM * (1 - Math.pow(1 - u, 2.4));
    } else if (t < 0.52) {
      // Biomechanical 180ms backswing pause (TP A.9)
      pos = autoWindup.backM;
    } else if (t < 0.65) {
      // Accelerating forward surge into contact at pos === 0!
      const u = (t - 0.52) / 0.13;
      pos = autoWindup.backM * (1 - u * u * u);
    } else {
      const aw = autoWindup;
      autoWindup = null;
      dampedPullbackM = 0;
      fireStrike(aw.speed, aw.tipX, aw.tipY, aw.elev, aw.miscue, aw.label);
    }
    if (autoWindup) dampedPullbackM = pos;
  } else if (phase === 'AIMING') {
    if (prof.wristSpringLambda <= 0) {
      dampedPullbackM = Math.max(0, rawPullbackM);
    } else {
      const k = 1 - Math.exp(-prof.wristSpringLambda * dt);
      dampedPullbackM += (Math.max(0, rawPullbackM) - dampedPullbackM) * k;
    }
  }

  // 2. Step 240Hz physics during SIMULATING & transition into post-shot SETTLE_HOLD
  if (phase === 'SIMULATING') {
    physAccum += dt;
    let steps = 0;
    while (physAccum >= FIXED_DT && steps < 16) {
      const imp = world.step(FIXED_DT);
      if (imp.length > 0) {
        sound.playImpacts(imp, spec.halfL);
        // Subtle secondary break-cluster camera thump when cue ball smashes rack!
        for (const ev of imp) {
          if (ev.type === 'ball_ball' && ev.speed > 5.5) {
            camImpulseElapsed = 0;
            camImpulseStrength = Math.max(camImpulseStrength, Math.min(1, ev.speed / 9.2));
          }
        }
      }
      physAccum -= FIXED_DT;
      steps++;
    }
    lounge.syncBalls(world.balls, spec);
    if (world.isAtRest() && (!followState || followState.elapsed > 0.25)) {
      if (prof.settleHoldSec <= 0.001) {
        loadCutLayout();
        activeShotLabel = '瞬切回瞄准 (0ms 留白)';
        phase = 'AIMING';
      } else {
        settleElapsed = 0;
        activeShotLabel = `停球自然留白 (${prof.settleHoldSec.toFixed(2)}s)`;
        phase = 'SETTLE_HOLD';
      }
    }
  } else if (phase === 'SETTLE_HOLD') {
    settleElapsed += dt;
    if (settleElapsed >= prof.settleHoldSec) {
      loadCutLayout();
      activeShotLabel = '待击球 (AIMING)';
      phase = 'AIMING';
    }
  }

  // 3. Cue Stick Pose: Follow-Through + Transverse Shaft Flex + Graceful Withdrawal
  const cue = world.getCueBall();
  if (followState) {
    followState.elapsed += dt;
    const ft = followState;
    if (ft.elapsed >= ft.duration) {
      followState = null;
      setCueOpacity(1);
      lounge.cueStick.updatePose({
        visible: false, ballX: ft.ballX, ballY: ft.ballY, ballZ: ft.ballZ,
        ballRadius: spec.ballRadius, yaw: ft.yaw, elevationDeg: ft.elev, tipX: ft.tipX, tipY: ft.tipY, pullback: 0,
      });
    } else {
      const u = ft.elapsed / ft.duration;
      let pullback = 0;
      let alpha = 1;
      if (!prof.gracefulWithdraw) {
        // Variant A legacy pop-off
        const drive = u < 0.35 ? 1 - Math.pow(1 - u / 0.35, 3) : 1 - ((u - 0.35) / 0.65) * 0.25;
        pullback = -ft.maxFollowM * drive;
      } else {
        // Tip dwell (~3ms) -> smooth forward follow-through -> hold -> graceful withdrawal + opacity fade
        if (u < 0.28) {
          const d = 1 - Math.pow(1 - u / 0.28, 2.8);
          pullback = -ft.maxFollowM * d;
        } else if (u < 0.56) {
          pullback = -ft.maxFollowM * (1 - 0.08 * ((u - 0.28) / 0.28));
        } else {
          const w = (u - 0.56) / 0.44;
          const ease = w * w * (3 - 2 * w);
          pullback = -ft.maxFollowM * 0.92 * (1 - ease * 1.45);
          alpha = Math.max(0, 1 - Math.pow(w, 1.5));
        }
      }
      // Damped 46Hz shaft transverse vibration on off-center/power strikes
      const offCenter = (ft.tipX !== 0 ? Math.sign(ft.tipX) : 1) * Math.max(0.15, Math.hypot(ft.tipX, ft.tipY));
      const flexAmpM = (prof.shaftFlexAmpMm / 1000) * Math.min(1.25, (ft.speed / 6.5)) * offCenter;
      const flexDisp = flexAmpM * Math.exp(-9.5 * ft.elapsed) * Math.sin(2 * Math.PI * prof.shaftFreqHz * ft.elapsed);
      const flexYaw = ft.yaw + flexDisp / 0.72;

      setCueOpacity(alpha);
      lounge.cueStick.updatePose({
        visible: true,
        ballX: ft.ballX, ballY: ft.ballY, ballZ: ft.ballZ,
        ballRadius: spec.ballRadius,
        yaw: flexYaw,
        elevationDeg: ft.elev,
        tipX: ft.tipX, tipY: ft.tipY,
        pullback,
      });
    }
  } else if (cue && (phase === 'AIMING' || phase === 'AUTO_WINDUP')) {
    setCueOpacity(1);
    lounge.cueStick.updatePose({
      visible: true,
      ballX: cue.x, ballY: cue.y, ballZ: cue.z,
      ballRadius: spec.ballRadius,
      yaw: physicalAimYaw,
      elevationDeg: currentElevDeg,
      tipX: currentTipX, tipY: currentTipY,
      pullback: dampedPullbackM,
    });
  }

  // 4. Chalk Puff Particles Update
  if (puffInst.visible) {
    puffElapsed += dt;
    if (puffElapsed >= puffDuration) {
      puffInst.visible = false;
    } else {
      const u = puffElapsed / puffDuration;
      puffMat.opacity = 0.46 * (1 - u) * (1 - u);
      for (let i = 0; i < puffParticles.length; i++) {
        const p = puffParticles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= 0.94; p.vy = p.vy * 0.94 - 0.18 * dt; p.vz *= 0.94;
        dummyObj.position.set(p.x, p.y, p.z);
        dummyObj.quaternion.copy(lounge.camera.quaternion);
        dummyObj.scale.setScalar(p.scale * (1 + u * 2.1));
        dummyObj.updateMatrix();
        puffInst.setMatrixAt(i, dummyObj.matrix);
      }
      puffInst.instanceMatrix.needsUpdate = true;
    }
  }

  // 5. Camera Presence: Visual-Only Breathing (0.000° aimYaw perturbation!) + Post-Contact Micro-Impulse
  cameraRig.update(dt, lounge.camera, spec, cue, physicalAimYaw);

  let breathOffsetMm = 0;
  if (phase === 'AIMING' && !shiftFineHeld && !isDraggingStroke && prof.breathAmpMm > 0) {
    breathClock += dt;
    breathOffsetMm = prof.breathAmpMm * Math.sin(2 * Math.PI * prof.breathHz * breathClock);
    lounge.camera.position.y += breathOffsetMm / 1000;
  }

  let impulseDeg = 0;
  if (camImpulseElapsed < 0.28 && prof.impulsePitchDegMax > 0) {
    camImpulseElapsed += dt;
    const env = Math.exp(-18 * camImpulseElapsed) * Math.sin(2 * Math.PI * 14 * camImpulseElapsed);
    impulseDeg = prof.impulsePitchDegMax * camImpulseStrength * env;
    lounge.camera.rotation.x += (impulseDeg * Math.PI) / 180;
    lounge.camera.fov = 42 + prof.impulseFovKickMax * camImpulseStrength * Math.exp(-16 * camImpulseElapsed);
    lounge.camera.updateProjectionMatrix();
  } else if (lounge.camera.fov !== 42) {
    lounge.camera.fov = 42;
    lounge.camera.updateProjectionMatrix();
  }

  lounge.render();

  // 6. Live Telemetry Panel
  const metricsEl = document.getElementById('metrics')!;
  metricsEl.innerHTML = `
    <div class="m-cell"><div class="m-k">当前阶段</div><div class="m-v">${activeShotLabel}</div></div>
    <div class="m-k" style="display:none"></div>
    <div class="m-cell"><div class="m-k">物理瞄准角扰动</div><div class="m-v ok">0.0000° (绝对锁定)</div></div>
    <div class="m-cell"><div class="m-k">视觉呼吸起伏</div><div class="m-v">${breathOffsetMm.toFixed(2)} mm ${shiftFineHeld ? '(屏息)' : ''}</div></div>
    <div class="m-cell"><div class="m-k">1€ 滤波相位延迟</div><div class="m-v">${lastFilterLagMs.toFixed(1)} ms</div></div>
    <div class="m-cell"><div class="m-k">跟进行程 / 杆身横振</div><div class="m-v">${lastFollowPeakCm.toFixed(1)} cm / ${lastFlexPeakMm.toFixed(1)} mm</div></div>
    <div class="m-cell"><div class="m-k">击球后镜头微冲量</div><div class="m-v ${Math.abs(impulseDeg) > 0.02 ? 'warn' : ''}">${impulseDeg.toFixed(2)}° (t &gt; 0)</div></div>
  `;
}

requestAnimationFrame(tick);
