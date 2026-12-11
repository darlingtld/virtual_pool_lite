import * as THREE from 'three';
import type { AimAssistLevel, CueStrike } from '../types/game';
import { PhysicsWorld } from '../physics/PhysicsWorld';

export interface AimPreviewInfo {
  firstContactBallId: number | null;
  predictedPocketIndex: number | null;
}

export class AimAssistOverlay {
  public readonly group = new THREE.Group();

  private readonly cueLine: THREE.Line;
  private readonly targetLine: THREE.Line;
  private readonly cueDeflectLine: THREE.Line;
  private readonly ghostRing: THREE.Mesh;
  private readonly ghostSphere: THREE.Mesh;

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

    this.cueLine = new THREE.Line(new THREE.BufferGeometry(), cueMat);
    this.targetLine = new THREE.Line(new THREE.BufferGeometry(), targetMat);
    this.cueDeflectLine = new THREE.Line(new THREE.BufferGeometry(), deflectMat);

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
    const sig = `${level}:${strike.cueType ?? ''}:${strike.cueModelId ?? ''}:${cue.x.toFixed(5)},${cue.z.toFixed(5)}:${strike.yaw.toFixed(6)}:${strike.elevationDeg.toFixed(2)}:${strike.speed.toFixed(2)}:${strike.tipX.toFixed(3)}:${strike.tipY.toFixed(3)}`;
    if (sig === this.lastSignature) {
      this.applyLegalityColors(this.lastInfo.firstContactBallId, legalTargetIds);
      return this.lastInfo;
    }
    this.lastSignature = sig;

    const R = world.spec.ballRadius;
    const scaleR = R / 0.028575;
    this.ghostRing.scale.setScalar(scaleR);
    this.ghostSphere.scale.setScalar(scaleR);

    const previewSpeed = Math.max(0.55, Math.min(8.6, strike.speed > 0.3 ? strike.speed : 2.6));
    const sim = world.clone();
    sim.applyCueStrike(0, {
      ...strike,
      speed: previewSpeed,
    });

    const lineY = 0.004;
    const cueBeforePts: THREE.Vector3[] = [new THREE.Vector3(cue.x, lineY, cue.z)];
    const cueAfterPts: THREE.Vector3[] = [];
    const targetPts: THREE.Vector3[] = [];

    let firstBallId: number | null = null;
    let contactPos: { x: number; z: number } | null = null;
    let predictedPocket: number | null = null;
    let targetRailBounces = 0;
    let cueAfterSteps = 0;
    let targetSteps = 0;

    const dt = 1 / 120;
    const maxSteps = level === 'full' ? 220 : 120;

    for (let step = 0; step < maxSteps; step++) {
      const stepImpacts = sim.step(dt);
      const sCue = sim.getCueBall();
      if (!sCue) break;

      const ev = sim.getShotEvents();
      if (firstBallId === null && ev.firstContactBallId !== null) {
        firstBallId = ev.firstContactBallId;
        // Exact TOI contact point (zero post-bounce frame drift!)
        const exactPos = ev.firstContactCuePos ?? { x: sCue.x, z: sCue.z };
        contactPos = exactPos;
        cueBeforePts.push(new THREE.Vector3(exactPos.x, lineY, exactPos.z));
        cueAfterPts.push(new THREE.Vector3(exactPos.x, lineY, exactPos.z));

        const tb = sim.getBallById(firstBallId);
        if (tb) {
          targetPts.push(new THREE.Vector3(tb.x, lineY, tb.z));
        }
      } else if (firstBallId === null) {
        if (step % 2 === 0 && sCue.active && !sCue.pocketed) {
          cueBeforePts.push(new THREE.Vector3(sCue.x, lineY, sCue.z));
        }
        // In ghost-only mode, stop at first cushion if no ball hit yet
        if (level === 'ghost' && ev.allCushionContacts.has(0)) {
          cueBeforePts.push(new THREE.Vector3(sCue.x, lineY, sCue.z));
          break;
        }
      } else {
        // Post-contact tracking
        if (level === 'full' && cueAfterSteps < 34 && sCue.active && !sCue.pocketed) {
          if (step % 2 === 0) {
            cueAfterPts.push(new THREE.Vector3(sCue.x, lineY, sCue.z));
          }
          cueAfterSteps++;
        }

        const tb = sim.getBallById(firstBallId);
        if (tb) {
          for (const imp of stepImpacts) {
            if (imp.ballA === firstBallId && (imp.type === 'cushion' || imp.type === 'jaw')) {
              targetRailBounces++;
            }
          }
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
              targetPts.push(new THREE.Vector3(p.dropX, lineY, p.dropZ));
            }
          } else if (predictedPocket === null && tb.active && !tb.pocketed) {
            const maxTargetSteps = level === 'full' ? 115 : 22;
            if (targetSteps < maxTargetSteps && targetRailBounces <= (level === 'full' ? 1 : 0)) {
              if (step % 2 === 0) {
                targetPts.push(new THREE.Vector3(tb.x, lineY, tb.z));
              }
              targetSteps++;
            }
          }
        }

        if (level === 'ghost' && targetSteps >= 22) break;
        if (predictedPocket !== null && cueAfterSteps >= 34) break;
      }

      if (sim.isAtRest()) break;
    }

    this.updateLineGeometry(this.cueLine, cueBeforePts);
    this.updateLineGeometry(this.targetLine, targetPts);
    this.updateLineGeometry(this.cueDeflectLine, level === 'full' ? cueAfterPts : []);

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

  private updateLineGeometry(line: THREE.Line, pts: THREE.Vector3[]): void {
    line.geometry.dispose();
    if (pts.length < 2) {
      line.visible = false;
      line.geometry = new THREE.BufferGeometry();
      return;
    }
    line.visible = true;
    line.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  }
}
