import * as THREE from 'three';
import type { CueType, GameMode } from '../types/game';

export class CueStickMesh {
  public readonly group = new THREE.Group();
  private readonly stickPivot = new THREE.Group();
  private currentStyleKey = '';

  constructor() {
    this.setCueStyle('play_cue', 'chinese8', false);
    this.group.add(this.stickPivot);
  }

  public setCueStyle(cueType: CueType, mode: GameMode, lowDeflection: boolean = false): void {
    const key = `${cueType}:${mode === 'snooker' ? 'snooker' : 'pool'}:${lowDeflection ? 'ld' : 'std'}`;
    if (key === this.currentStyleKey) return;
    this.currentStyleKey = key;

    while (this.stickPivot.children.length > 0) {
      const child = this.stickPivot.children[0] as THREE.Mesh;
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material?.dispose();
      this.stickPivot.remove(child);
    }

    const isSnooker = mode === 'snooker';
    const isBreak = cueType === 'break_cue' && !isSnooker;
    const isJump = cueType === 'jump_cue' && !isSnooker;

    const tipMat = new THREE.MeshStandardMaterial({
      color: isBreak ? 0xb86d28 : isJump ? 0x191a1d : 0x2a699e, // Amber phenolic Break / Dark phenolic Jump / Chalked blue Play
      roughness: isBreak || isJump ? 0.25 : 0.85,
      metalness: 0.04,
    });
    const ferruleMat = new THREE.MeshStandardMaterial({
      color: isSnooker ? 0xd0a246 : isBreak ? 0x26211e : 0xf4efe2, // Brass Snooker ferrule / Black Break ferrule / Ivory Play
      roughness: isSnooker ? 0.24 : 0.28,
      metalness: isSnooker ? 0.85 : 0.05,
    });
    const shaftMat = new THREE.MeshStandardMaterial({
      color: isBreak ? 0x292524 : lowDeflection ? 0x212328 : isSnooker ? 0xecd5a7 : 0xe2c391,
      roughness: isBreak || lowDeflection ? 0.26 : 0.32,
      metalness: isBreak || lowDeflection ? 0.14 : 0.04,
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: isJump ? 0xcfd4da : 0xc89d4c, // Quick-release silver joint on Jump Cue
      roughness: 0.22,
      metalness: 0.86,
    });
    const buttMat = new THREE.MeshStandardMaterial({
      color: isBreak ? 0x3b1f16 : isJump ? 0x1f2733 : 0x231713,
      roughness: 0.22,
      metalness: 0.08,
    });
    const wrapMat = new THREE.MeshStandardMaterial({
      color: isBreak ? 0x121010 : 0x181514,
      roughness: 0.72,
      metalness: 0.04,
    });

    const addPart = (
      rFront: number,
      rBack: number,
      len: number,
      startX: number,
      mat: THREE.Material
    ): void => {
      const geom = new THREE.CylinderGeometry(rFront, rBack, len, 20);
      geom.rotateZ(-Math.PI / 2);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.x = startX - len * 0.5;
      mesh.castShadow = true;
      this.stickPivot.add(mesh);
    };

    const tipR = isSnooker ? 0.0047 : isBreak ? 0.0066 : isJump ? 0.0064 : 0.0056;
    const shaftLen = isJump ? 0.62 : 0.71;
    const forearmLen = isJump ? 0.16 : 0.26;
    const wrapLen = isJump ? 0.16 : 0.3;
    const buttLen = isJump ? 0.07 : 0.12;

    let x = 0;
    addPart(tipR, tipR + 0.0005, 0.007, x, tipMat);
    x -= 0.007;
    addPart(tipR + 0.0005, tipR + 0.0007, isSnooker ? 0.012 : 0.022, x, ferruleMat);
    x -= isSnooker ? 0.012 : 0.022;
    addPart(tipR + 0.0007, isBreak ? 0.0112 : 0.0104, shaftLen, x, shaftMat);
    x -= shaftLen;
    addPart(isBreak ? 0.0112 : 0.0104, 0.0108, 0.016, x, jointMat);
    x -= 0.016;
    addPart(0.0108, 0.0132, forearmLen, x, buttMat);
    x -= forearmLen;
    addPart(0.0132, 0.0148, wrapLen, x, wrapMat);
    x -= wrapLen;
    addPart(0.0148, 0.0156, buttLen, x, buttMat);
    x -= buttLen;
    addPart(0.0156, 0.0152, 0.014, x, jointMat);
    x -= 0.014;
    addPart(0.0152, 0.0135, 0.02, x, wrapMat);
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
