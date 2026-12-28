import * as THREE from 'three';
import type { AimAssistLevel, CueStrike } from '../types/game';
import { FIXED_DT, PhysicsWorld } from '../physics/PhysicsWorld';

export interface AimPreviewInfo {
  firstContactBallId: number | null;
  predictedPocketIndex: number | null;
}

const MAX_LINE_PTS = 300;

export class AimAssistOverlay {
  public readonly group = new THREE.Group();

  private readonly cueLine: THREE.Line;
  private readonly targetLine: THREE.Line;
  private readonly cueDeflectLine: THREE.Line;
  private readonly cuePosBuf = new Float32Array(MAX_LINE_PTS * 3);
  private readonly targetPosBuf = new Float32Array(MAX_LINE_PTS * 3);
  private readonly deflectPosBuf = new Float32Array(MAX_LINE_PTS * 3);
  private cuePtCount = 0;
  private targetPtCount = 0;
  private deflectPtCount = 0;

  private readonly ghostRing: THREE.Mesh;
  private readonly ghostSphere: THREE.Mesh;

  private scratchSim: PhysicsWorld | null = null;
  private lastSignature = '';
  private lastInfo: AimPreviewInfo = { firstContactBallId: null, predictedPocketIndex: null };

  constructor() {
    const cueMat = new THREE.LineBasicMaterial({
      color: 0xf4f7fa,
      transparent: true,
      opacity: 0.82,
    });
    const targetMat = new THREE.LineBasicMaterial({
      color: 0xf5cf56,
      transparent: true,
      opacity: 0.9,
    });
    const deflectMat = new THREE.LineBasicMaterial({
      color: 0x62d6ff,
      transparent: true,
      opacity: 0.65,
    });

    this.cueLine = this.createDynamicLine(this.cuePosBuf, cueMat);
    this.targetLine = this.createDynamicLine(this.targetPosBuf, targetMat);
    this.cueDeflectLine = this.createDynamicLine(this.deflectPosBuf, deflectMat);

    const ringGeom = new THREE.RingGeometry(0.025, 0.029, 32);
    ringGeom.rotateX(-Math.PI / 2);
    this.ghostRing = new THREE.Mesh(
      ringGeom,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );

    this.ghostSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.0285, 20, 14),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      })
    );

    this.group.add(
      this.cueLine,
      this.targetLine,
      this.cueDeflectLine,
      this.ghostRing,
      this.ghostSphere
    );
    this.group.visible = false;
  }

  private createDynamicLine(buf: Float32Array, mat: THREE.LineBasicMaterial): THREE.Line {
    const geom = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(buf, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('position', attr);
    geom.setDrawRange(0, 0);
    const line = new THREE.Line(geom, mat);
    line.frustumCulled = false;
    return line;
  }

  private pushPt(buf: Float32Array, count: number, x: number, y: number, z: number): number {
    if (count >= MAX_LINE_PTS) return count;
    const base = count * 3;
    buf[base] = x;
    buf[base + 1] = y;
    buf[base + 2] = z;
    return count + 1;
  }

  private commitLine(line: THREE.Line, count: number): void {
    if (count < 2) {
      line.visible = false;
      line.geometry.setDrawRange(0, 0);
      return;
    }
    line.visible = true;
    const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    line.geometry.setDrawRange(0, count);
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public update(
    world: PhysicsWorld,
    strike: CueStrike,
    level: AimAssistLevel,
    visible: boolean,
    legalTargetIds?: ReadonlySet<number>
  ): AimPreviewInfo {
    if (!visible || level === 'off') {
      this.group.visible = false;
      return { firstContactBallId: null, predictedPocketIndex: null };
    }

    const cue = world.getCueBall();
    if (!cue || !cue.active || cue.pocketed) {
      this.group.visible = false;
      return { firstContactBallId: null, predictedPocketIndex: null };
    }

    this.group.visible = true;

    // Cache check to avoid re-running rollout when camera/aim is stationary
    const sig = `${level}:${strike.cueType ?? ''}:${strike.cueModelId ?? ''}:${(strike.safeTipRadius ?? 0.78).toFixed(3)}:${strike.enforceDoubleHit ? 1 : 0}:${cue.x.toFixed(5)},${cue.z.toFixed(5)}:${strike.yaw.toFixed(6)}:${strike.elevationDeg.toFixed(2)}:${strike.speed.toFixed(3)}:${strike.tipX.toFixed(3)}:${strike.tipY.toFixed(3)}`;
    if (sig === this.lastSignature) {
      this.applyLegalityColors(this.lastInfo.firstContactBallId, legalTargetIds);
      return this.lastInfo;
    }
    this.lastSignature = sig;

    const R = world.spec.ballRadius;
    const scaleR = R / 0.028575;
    this.ghostRing.scale.setScalar(scaleR);
    this.ghostSphere.scale.setScalar(scaleR);

    if (!this.scratchSim || this.scratchSim.spec !== world.spec) {
      this.scratchSim = new PhysicsWorld(world.spec, world.geometry);
    }
    const sim = this.scratchSim;
    sim.copyStateFrom(world);

    const previewSpeed = strike.speed > 0.05 ? strike.speed : 2.6;
    sim.applyCueStrike(0, {
      ...strike,
      speed: previewSpeed,
      deterministicPreview: true,
    });

    const lineY = 0.004;
    this.cuePtCount = 0;
    this.targetPtCount = 0;
    this.deflectPtCount = 0;
    this.cuePtCount = this.pushPt(this.cuePosBuf, this.cuePtCount, cue.x, lineY, cue.z);

    let firstBallId: number | null = null;
    let contactPos: { x: number; z: number } | null = null;
    let predictedPocket: number | null = null;
    let targetRailBouncesBase = 0;
    let cueAfterSteps = 0;
    let targetSteps = 0;

    // Exact 240Hz Trajectory Parity with live PhysicsWorld.step(FIXED_DT)
    const maxSteps = level === 'full' ? 440 : 240;

    for (let step = 0; step < maxSteps; step++) {
      sim.step(FIXED_DT, { headless: true });
      const sCue = sim.getCueBall();
      if (!sCue) break;

      const ev = sim.getShotEvents();
      if (firstBallId === null && ev.firstContactBallId !== null) {
        firstBallId = ev.firstContactBallId;
        const exactPos = ev.firstContactCuePos ?? { x: sCue.x, z: sCue.z };
        contactPos = exactPos;
        const elevBeforeY = Math.max(lineY, sCue.y - R + lineY);
        this.cuePtCount = this.pushPt(this.cuePosBuf, this.cuePtCount, exactPos.x, elevBeforeY, exactPos.z);
        this.deflectPtCount = this.pushPt(this.deflectPosBuf, this.deflectPtCount, exactPos.x, elevBeforeY, exactPos.z);

        const tb = sim.getBallById(firstBallId);
        if (tb) {
          targetRailBouncesBase = sim.getRailBounceCount(firstBallId);
          this.targetPtCount = this.pushPt(this.targetPosBuf, this.targetPtCount, tb.x, lineY, tb.z);
        }
      } else if (firstBallId === null) {
        if (step % 4 === 0 && sCue.active && !sCue.pocketed) {
          const yVis = Math.max(lineY, sCue.y - R + lineY);
          this.cuePtCount = this.pushPt(this.cuePosBuf, this.cuePtCount, sCue.x, yVis, sCue.z);
        }
        // In ghost-only mode, stop at first cushion if no ball hit yet
        if (level === 'ghost' && ev.allCushionContacts.has(0)) {
          this.cuePtCount = this.pushPt(this.cuePosBuf, this.cuePtCount, sCue.x, lineY, sCue.z);
          break;
        }
      } else {
        // Post-contact tracking at 240Hz (68 steps = 0.283s, matching 34 steps @ 120Hz)
        if (level === 'full' && cueAfterSteps < 68 && sCue.active && !sCue.pocketed) {
          if (step % 4 === 0) {
            const yVis = Math.max(lineY, sCue.y - R + lineY);
            this.deflectPtCount = this.pushPt(this.deflectPosBuf, this.deflectPtCount, sCue.x, yVis, sCue.z);
          }
          cueAfterSteps++;
        }

        const tb = sim.getBallById(firstBallId);
        if (tb) {
          const targetRailBounces = sim.getRailBounceCount(firstBallId) - targetRailBouncesBase;
          if (predictedPocket === null && (tb.pocketed || tb.y < R * 0.72)) {
            let pIdx = tb.pocketIndex;
            if (pIdx < 0) {
              let bestDSq = Infinity;
              for (const pk of world.spec.pockets) {
                const dSq = (tb.x - pk.dropX) * (tb.x - pk.dropX) + (tb.z - pk.dropZ) * (tb.z - pk.dropZ);
                if (dSq < bestDSq) {
                  bestDSq = dSq;
                  pIdx = pk.index;
                }
              }
            }
            if (pIdx >= 0) {
              predictedPocket = pIdx;
              const p = world.spec.pockets[pIdx];
              this.targetPtCount = this.pushPt(this.targetPosBuf, this.targetPtCount, p.dropX, lineY, p.dropZ);
            }
          } else if (predictedPocket === null && tb.active && !tb.pocketed) {
            const maxTargetSteps = level === 'full' ? 230 : 44;
            if (targetSteps < maxTargetSteps && targetRailBounces <= (level === 'full' ? 1 : 0)) {
              if (step % 4 === 0) {
                this.targetPtCount = this.pushPt(this.targetPosBuf, this.targetPtCount, tb.x, lineY, tb.z);
              }
              targetSteps++;
            }
          }
        }

        if (level === 'ghost' && targetSteps >= 44) break;
        if (predictedPocket !== null && cueAfterSteps >= 68) break;
      }

      if (sim.isAtRest()) break;
    }

    this.commitLine(this.cueLine, this.cuePtCount);
    this.commitLine(this.targetLine, this.targetPtCount);
    this.commitLine(this.cueDeflectLine, level === 'full' ? this.deflectPtCount : 0);

    if (contactPos) {
      this.ghostRing.visible = true;
      this.ghostSphere.visible = true;
      this.ghostRing.position.set(contactPos.x, lineY + 0.001, contactPos.z);
      this.ghostSphere.position.set(contactPos.x, R, contactPos.z);
    } else {
      this.ghostRing.visible = false;
      this.ghostSphere.visible = false;
    }

    this.lastInfo = {
      firstContactBallId: firstBallId,
      predictedPocketIndex: predictedPocket,
    };
    this.applyLegalityColors(firstBallId, legalTargetIds);
    return this.lastInfo;
  }
  private applyLegalityColors(
    firstBallId: number | null,
    legalTargetIds?: ReadonlySet<number>
  ): void {
    const targetMat = this.targetLine.material as THREE.LineBasicMaterial;
    const ringMat = this.ghostRing.material as THREE.MeshBasicMaterial;
    const sphereMat = this.ghostSphere.material as THREE.MeshBasicMaterial;
    if (firstBallId === null || !legalTargetIds || legalTargetIds.size === 0) {
      targetMat.color.setHex(0xf5cf56);
      ringMat.color.setHex(0xffffff);
      sphereMat.color.setHex(0xffffff);
      sphereMat.opacity = 0.16;
      return;
    }
    if (legalTargetIds.has(firstBallId)) {
      targetMat.color.setHex(0xf5cf56);
      ringMat.color.setHex(0x5ef0a5);
      sphereMat.color.setHex(0x5ef0a5);
      sphereMat.opacity = 0.18;
    } else {
      targetMat.color.setHex(0xff5252);
      ringMat.color.setHex(0xff4d4f);
      sphereMat.color.setHex(0xff4d4f);
      sphereMat.opacity = 0.26;
    }
  }

}
