import * as THREE from 'three';
import type { CueModelId, CueType, GameMode } from '../types/game';
import {
  resolveCueModelSpec,
  type CueButtStyle,
  type CueShaftStyle,
  type CueWrapStyle,
} from '../physics/cueKit';
import { createCueButtTexture, createCueShaftTexture, createCueWrapTexture } from './ProceduralTextures';

const shaftTextureCache = new Map<CueShaftStyle, THREE.CanvasTexture>();
const buttTextureCache = new Map<CueButtStyle, THREE.CanvasTexture>();
const wrapTextureCache = new Map<Exclude<CueWrapStyle, 'wrapless'>, THREE.CanvasTexture>();

function getCachedShaftTexture(style: CueShaftStyle): THREE.CanvasTexture {
  let tex = shaftTextureCache.get(style);
  if (!tex) {
    tex = createCueShaftTexture(style);
    shaftTextureCache.set(style, tex);
  }
  return tex;
}

function getCachedButtTexture(style: CueButtStyle): THREE.CanvasTexture {
  let tex = buttTextureCache.get(style);
  if (!tex) {
    tex = createCueButtTexture(style);
    buttTextureCache.set(style, tex);
  }
  return tex;
}

function getCachedWrapTexture(style: Exclude<CueWrapStyle, 'wrapless'>): THREE.CanvasTexture {
  let tex = wrapTextureCache.get(style);
  if (!tex) {
    tex = createCueWrapTexture(style);
    wrapTextureCache.set(style, tex);
  }
  return tex;
}

export function disposeCueMeshes(group: THREE.Group): void {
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

/**
 * Shared hybrid procedural 3D cue builder (cached Canvas cylindrical PBR textures + true 3D metal/ferrule rings).
 * Used both by in-game CueStickMesh (tip anchored at x=0 extending along -X) and CuePreviewStage (centered).
 */
export function populateCueModelPivot(
  targetPivot: THREE.Group,
  modelId: CueModelId,
  opts?: { radiusScale?: number; centered?: boolean; castShadow?: boolean }
): void {
  disposeCueMeshes(targetPivot);
  const spec = resolveCueModelSpec(modelId);
  const rScale = opts?.radiusScale ?? 1.0;
  const castShadow = opts?.castShadow ?? true;

  const isJump = spec.type === 'jump_cue';
  const tipLen = 0.007 * (rScale > 1.2 ? 1.5 : 1.0);
  const ferruleLen = spec.ferruleLenMeters * (rScale > 1.2 ? 1.35 : 1.0);
  const shaftLen = isJump ? 0.62 : 0.71;
  const jointLen = 0.016 * (rScale > 1.2 ? 1.4 : 1.0);
  const forearmLen = isJump ? 0.16 : 0.26;
  const wrapLen = isJump ? 0.16 : 0.3;
  const buttSleeveLen = isJump ? 0.07 : 0.12;
  const buttRingLen = 0.014;
  const bumperLen = 0.02;
  const totalLen =
    tipLen + ferruleLen + shaftLen + jointLen + forearmLen + wrapLen + buttSleeveLen + buttRingLen + bumperLen;

  const tipMat = new THREE.MeshStandardMaterial({
    color: spec.tipHex,
    roughness: spec.tipKind === 'phenolic' ? 0.24 : 0.84,
    metalness: 0.04,
  });
  const ferruleMat = new THREE.MeshStandardMaterial({
    color: spec.ferruleHex,
    roughness: spec.ferruleMetalness > 0.5 ? 0.22 : 0.28,
    metalness: spec.ferruleMetalness,
  });
  const shaftMat = new THREE.MeshStandardMaterial({
    map: getCachedShaftTexture(spec.shaftStyle),
    roughness: spec.shaftStyle === 'carbon' || spec.shaftStyle === 'graphite' ? 0.26 : 0.3,
    metalness: spec.shaftStyle === 'carbon' || spec.shaftStyle === 'graphite' ? 0.16 : 0.04,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: spec.jointHex,
    roughness: 0.2,
    metalness: 0.88,
  });
  const buttMat = new THREE.MeshPhysicalMaterial({
    map: getCachedButtTexture(spec.buttStyle),
    roughness: 0.22,
    metalness: 0.06,
    clearcoat: 0.72,
    clearcoatRoughness: 0.18,
  });
  const wrapMat =
    spec.wrapStyle === 'wrapless'
      ? buttMat
      : new THREE.MeshStandardMaterial({
          map: getCachedWrapTexture(spec.wrapStyle),
          roughness: spec.wrapStyle === 'linen' ? 0.82 : 0.54,
          metalness: 0.04,
        });
  const bumperMat = new THREE.MeshStandardMaterial({
    color: 0x131315,
    roughness: 0.88,
    metalness: 0.02,
  });

  const radialSegs = rScale > 1.2 ? 28 : 20;
  let x = opts?.centered ? totalLen * 0.5 : 0;
  const addPart = (rFront: number, rBack: number, len: number, mat: THREE.Material): void => {
    const geom = new THREE.CylinderGeometry(rFront * rScale, rBack * rScale, len, radialSegs);
    geom.rotateZ(-Math.PI / 2);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.x = x - len * 0.5;
    mesh.castShadow = castShadow;
    targetPivot.add(mesh);
    x -= len;
  };

  const tipR = spec.tipRadiusMeters;
  const jointR = spec.type === 'break_cue' ? 0.0112 : 0.0104;
  addPart(tipR * 0.92, tipR + 0.0004, tipLen, tipMat);
  addPart(tipR + 0.0004, tipR + 0.0006, ferruleLen, ferruleMat);
  addPart(tipR + 0.0006, jointR, shaftLen, shaftMat);
  addPart(jointR, 0.0108, jointLen, jointMat);
  if (spec.wrapStyle === 'wrapless') {
    addPart(0.0108, 0.0156, forearmLen + wrapLen + buttSleeveLen, buttMat);
  } else {
    addPart(0.0108, 0.0132, forearmLen, buttMat);
    addPart(0.0132, 0.0148, wrapLen, wrapMat);
    addPart(0.0148, 0.0156, buttSleeveLen, buttMat);
  }
  addPart(0.0156, 0.0152, buttRingLen, jointMat);
  addPart(0.0152, 0.0135, bumperLen, bumperMat);
}

const CHALK_MIST_COUNT = 28;
const CHALK_BLUE_COLOR = new THREE.Color(0x3b86d1);
const TEMP_COLOR = new THREE.Color();

export interface ShaftVibrationProfile {
  freqHz: number;
  decay: number;
  ampScale: number;
}

export function getShaftVibrationProfile(modelId: CueModelId): ShaftVibrationProfile {
  switch (modelId) {
    case 'ash_heritage':
    case 'master_ebony_ash':
      return { freqHz: 48, decay: 10.5, ampScale: 0.92 };
    case 'pro_ld_maple':
      return { freqHz: 54, decay: 11.5, ampScale: 0.78 };
    case 'carbon_revo':
    case 'thunder_break':
    case 'aero_jump':
      return { freqHz: 68, decay: 14.5, ampScale: 0.52 };
    default:
      return { freqHz: 45, decay: 9.5, ampScale: 1.0 };
  }
}

function createChalkMistTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size * 0.5;
  const grad = ctx.createRadialGradient(c, c, 1, c, c, c);
  grad.addColorStop(0.0, 'rgba(122, 186, 245, 0.72)');
  grad.addColorStop(0.42, 'rgba(98, 166, 232, 0.36)');
  grad.addColorStop(1.0, 'rgba(78, 145, 218, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ChalkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale0: number;
  scale1: number;
}

export class CueStickMesh {
  public readonly group = new THREE.Group();
  public readonly chalkMistMesh: THREE.InstancedMesh;
  private readonly stickPivot = new THREE.Group();
  private currentModelId: CueModelId = 'classic_maple';
  private currentStyleKey = '';
  private tipMaterial: THREE.MeshStandardMaterial | null = null;
  private baseTipColor = new THREE.Color(0x2a5a8a);
  private isPhenolicTip = false;
  private currentOpacity = 1;

  private readonly chalkParticles: ChalkParticle[] = [];
  private readonly chalkDummy = new THREE.Object3D();
  private chalkMistAge = 0;
  private chalkMistDuration = 0;
  private chalkMistBaseAlpha = 0;
  private readonly chalkMistMat: THREE.MeshBasicMaterial;

  constructor() {
    this.group.add(this.stickPivot);

    const mistGeom = new THREE.PlaneGeometry(1, 1);
    this.chalkMistMat = new THREE.MeshBasicMaterial({
      map: createChalkMistTexture(),
      color: 0x8cc8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chalkMistMesh = new THREE.InstancedMesh(mistGeom, this.chalkMistMat, CHALK_MIST_COUNT);
    this.chalkMistMesh.visible = false;
    this.chalkMistMesh.frustumCulled = false;
    for (let i = 0; i < CHALK_MIST_COUNT; i++) {
      this.chalkParticles.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, scale0: 0.006, scale1: 0.022 });
    }

    this.setCueModel('classic_maple');
  }

  public getActiveModelId(): CueModelId {
    return this.currentModelId;
  }

  public setCueModel(modelId: CueModelId): void {
    const key = `model:${modelId}`;
    if (key === this.currentStyleKey) return;
    this.currentStyleKey = key;
    this.currentModelId = modelId;
    populateCueModelPivot(this.stickPivot, modelId, { radiusScale: 1.0, centered: false, castShadow: true });
    const spec = resolveCueModelSpec(modelId);
    this.baseTipColor.setHex(spec.tipHex);
    this.isPhenolicTip = spec.tipKind === 'phenolic';
    const firstMesh = this.stickPivot.children[0];
    this.tipMaterial =
      firstMesh instanceof THREE.Mesh && firstMesh.material instanceof THREE.MeshStandardMaterial
        ? firstMesh.material
        : null;
    this.currentOpacity = 1;
    this.setChalkLevel(1.0);
  }

  public setChalkLevel(chalkLevel: number): void {
    if (!this.tipMaterial) return;
    const clamped = Math.max(0, Math.min(1, chalkLevel));
    const chalkMix = this.isPhenolicTip ? clamped * 0.34 : 0.12 + clamped * 0.88;
    TEMP_COLOR.copy(this.baseTipColor).lerp(CHALK_BLUE_COLOR, chalkMix);
    this.tipMaterial.color.copy(TEMP_COLOR);
    this.tipMaterial.roughness = this.isPhenolicTip
      ? 0.24 + clamped * 0.18
      : 0.62 + clamped * 0.28;
  }

  public setOpacity(opacity: number): void {
    const clamped = Math.max(0, Math.min(1, opacity));
    if (Math.abs(clamped - this.currentOpacity) < 0.004) return;
    this.currentOpacity = clamped;
    const isTrans = clamped < 0.995;
    const seen = new Set<THREE.Material>();
    this.stickPivot.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material && !seen.has(obj.material)) {
        seen.add(obj.material);
        obj.material.transparent = isTrans;
        obj.material.opacity = clamped;
        obj.material.needsUpdate = true;
      }
    });
  }

  public spawnChalkMist(params: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    tipX: number;
    tipY: number;
    miscue?: boolean;
    chalkLevel?: number;
  }): void {
    const spinMag = Math.hypot(params.tipX, params.tipY);
    const intensity = (params.speed / 7.5) * (0.35 + 0.85 * spinMag);
    const chalkAvail = Math.max(0.2, params.chalkLevel ?? 1.0);
    if (!params.miscue && intensity < 0.14) return;

    const fx = Math.cos(params.yaw);
    const fz = Math.sin(params.yaw);
    const rx = -fz;
    const rz = fx;

    this.chalkMistAge = 0;
    this.chalkMistDuration = params.miscue ? 0.58 : 0.42;
    this.chalkMistBaseAlpha = Math.min(
      0.52,
      (params.miscue ? 0.46 : 0.16 + intensity * 0.28) * chalkAvail
    );
    this.chalkMistMesh.visible = true;

    for (let i = 0; i < CHALK_MIST_COUNT; i++) {
      const p = this.chalkParticles[i];
      const ang = (i / CHALK_MIST_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const radial = (0.04 + Math.random() * 0.14) * (params.miscue ? 1.35 : 0.65 + intensity * 0.6);
      p.x = params.x + (Math.random() - 0.5) * 0.008;
      p.y = params.y + (Math.random() - 0.5) * 0.008;
      p.z = params.z + (Math.random() - 0.5) * 0.008;
      p.vx = fx * (0.04 + Math.random() * 0.12) + rx * Math.cos(ang) * radial;
      p.vy = 0.035 + Math.abs(Math.sin(ang)) * radial * 0.85 + Math.random() * 0.05;
      p.vz = fz * (0.04 + Math.random() * 0.12) + rz * Math.cos(ang) * radial;
      p.scale0 = 0.005 + Math.random() * 0.004;
      p.scale1 = 0.018 + Math.random() * 0.016;
    }
  }

  public updateChalkMist(dt: number, camera: THREE.Camera): void {
    if (!this.chalkMistMesh.visible) return;
    this.chalkMistAge += dt;
    if (this.chalkMistAge >= this.chalkMistDuration) {
      this.chalkMistMesh.visible = false;
      this.chalkMistMat.opacity = 0;
      return;
    }
    const u = this.chalkMistAge / this.chalkMistDuration;
    const drag = Math.exp(-5.5 * dt);
    this.chalkMistMat.opacity = this.chalkMistBaseAlpha * Math.pow(1 - u, 1.65);

    for (let i = 0; i < CHALK_MIST_COUNT; i++) {
      const p = this.chalkParticles[i];
      p.vx *= drag;
      p.vy = p.vy * drag + 0.018 * dt; // warm buoyant thermal drift
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.scale0 + (p.scale1 - p.scale0) * Math.sqrt(u);
      this.chalkDummy.position.set(p.x, p.y, p.z);
      this.chalkDummy.quaternion.copy(camera.quaternion);
      this.chalkDummy.scale.setScalar(s);
      this.chalkDummy.updateMatrix();
      this.chalkMistMesh.setMatrixAt(i, this.chalkDummy.matrix);
    }
    this.chalkMistMesh.instanceMatrix.needsUpdate = true;
  }

  public setCueStyle(cueType: CueType, mode: GameMode, lowDeflection: boolean = false): void {
    const fallbackId: CueModelId =
      mode === 'snooker'
        ? 'ash_heritage'
        : cueType === 'break_cue'
          ? 'thunder_break'
          : cueType === 'jump_cue'
            ? 'aero_jump'
            : lowDeflection
              ? 'pro_ld_maple'
              : 'classic_maple';
    this.setCueModel(fallbackId);
  }
  public updatePose(params: {
    visible: boolean;
    ballX: number;
    ballY: number;
    ballZ: number;
    ballRadius: number;
    yaw: number;
    elevationDeg: number;
    tipX: number;
    tipY: number;
    pullback: number;
    opacity?: number;
    flexOffsetMeters?: number;
  }): void {
    this.group.visible = params.visible;
    if (!params.visible) {
      this.setOpacity(1);
      return;
    }
    this.setOpacity(params.opacity ?? 1);

    const R = params.ballRadius;
    const clampedTipX = Math.max(-0.82, Math.min(0.82, params.tipX));
    const clampedTipY = Math.max(-0.82, Math.min(0.82, params.tipY));

    // Shot frame: f = (cos yaw, 0, sin yaw), r = (-sin yaw, 0, cos yaw)
    const flexDisp = params.flexOffsetMeters ?? 0;
    const effYaw = params.yaw + flexDisp / 0.72;
    const fx = Math.cos(effYaw);
    const fz = Math.sin(effYaw);
    const rx = -fz;
    const rz = fx;

    const elevRad = (Math.max(2, Math.min(78, params.elevationDeg)) * Math.PI) / 180;
    const clearance = R + 0.014 + params.pullback;

    // Tip world target just behind the cue ball contact point, offset by (tipX, tipY)
    const contactX = params.ballX + rx * (clampedTipX * R);
    const contactY = params.ballY + clampedTipY * R;
    const contactZ = params.ballZ + rz * (clampedTipX * R);

    // Pull tip back along elevated cue line
    const backH = clearance * Math.cos(elevRad);
    const backV = clearance * Math.sin(elevRad);

    this.group.position.set(
      contactX - fx * backH + rx * flexDisp,
      contactY + backV,
      contactZ - fz * backH + rz * flexDisp
    );

    // Orient stickPivot: local +X points along f = (cos effYaw, 0, sin effYaw), tilted down by elevRad
    this.group.rotation.set(0, -effYaw, 0);
    // Rotating around local Z by -elevRad raises the -X butt end upward (+Y)
    this.stickPivot.rotation.set(0, 0, -elevRad);
  }
}
