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

export class CueStickMesh {
  public readonly group = new THREE.Group();
  private readonly stickPivot = new THREE.Group();
  private currentStyleKey = '';

  constructor() {
    this.setCueModel('classic_maple');
    this.group.add(this.stickPivot);
  }

  public setCueModel(modelId: CueModelId): void {
    const key = `model:${modelId}`;
    if (key === this.currentStyleKey) return;
    this.currentStyleKey = key;
    populateCueModelPivot(this.stickPivot, modelId, { radiusScale: 1.0, centered: false, castShadow: true });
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
  }): void {
    this.group.visible = params.visible;
    if (!params.visible) return;

    const R = params.ballRadius;
    const clampedTipX = Math.max(-0.82, Math.min(0.82, params.tipX));
    const clampedTipY = Math.max(-0.82, Math.min(0.82, params.tipY));

    // Shot frame: f = (cos yaw, 0, sin yaw), r = (-sin yaw, 0, cos yaw)
    const fx = Math.cos(params.yaw);
    const fz = Math.sin(params.yaw);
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
      contactX - fx * backH,
      contactY + backV,
      contactZ - fz * backH
    );

    // Orient stickPivot: local +X points along f = (cos yaw, 0, sin yaw), tilted down by elevRad
    // In Three.js Y-up, rotating around Y by -yaw turns +X to (cos yaw, 0, sin yaw)
    this.group.rotation.set(0, -params.yaw, 0);
    // Rotating around local Z by -elevRad raises the -X butt end upward (+Y)
    this.stickPivot.rotation.set(0, 0, -elevRad);
  }
}
