import * as THREE from 'three';
import type { BallState, CameraMode, TableSpec } from '../types/game';

export class CameraRig {
  public mode: CameraMode = 'aim';
  public aimPitchDeg = 11; // 1.5..65 deg (drops all the way to chin-on-cue sighting)
  public aimDistance = 1.08;

  public walkYaw = -Math.PI * 0.5;
  public walkPitchDeg = 34;
  public walkDistance = 2.65;

  public overheadZoom = 1.0; // 0.42..1.38
  public followZoom = 1.0; // 0.55..1.65

  private readonly currentPos = new THREE.Vector3(-2.1, 0.72, 0);
  private readonly currentTarget = new THREE.Vector3(0.4, 0.03, 0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private followAnchorPos = new THREE.Vector3(-2.0, 0.72, 0);
  private followBaseTarget = new THREE.Vector3(0.4, 0.03, 0);
  private followLookYaw = 0;
  private followLookPitchDeg = -14;
  private followUserLooked = false;

  // Target-Ball Sighting camera state (aimYaw stays 100% untouched!)
  private sightBallPos = new THREE.Vector3(0, 0.03, 0);
  private sightPocketPos = new THREE.Vector3(1.27, 0.03, -0.635);
  private sightOrbitOffsetYaw = 0;
  private sightPitchDeg = 16;
  private sightDistance = 0.78;

  // Deterministic Shot Replay camera state
  private replayStanceBallPos = new THREE.Vector3(-0.6, 0.03, 0);
  private replayStanceYaw = 0;
  private replayPocketIndex = 2;
  private replayOrbitOffsetYaw = 0;
  private replayOrbitPitchOffset = 0;

  // Aim-safe Camera Presence (idle breathing + post-contact t>0 strike/break micro-impulse)
  private readonly baseFov = 42;
  private breathPhaseSec = 0;
  private strikeImpulseIntensity = 0;
  private strikeImpulseAge = 99;
  private rackSmashIntensity = 0;
  private rackSmashAge = 99;
  private initFollowFromCurrent(): void {
    this.followAnchorPos.copy(this.currentPos);
    this.followBaseTarget.copy(this.currentTarget);
    this.followZoom = 1.0;
    this.followUserLooked = false;
    const dx = this.currentTarget.x - this.currentPos.x;
    const dy = this.currentTarget.y - this.currentPos.y;
    const dz = this.currentTarget.z - this.currentPos.z;
    const dist = Math.max(0.01, Math.hypot(dx, dy, dz));
    this.followLookYaw = Math.atan2(dz, dx);
    this.followLookPitchDeg = (Math.asin(Math.max(-0.98, Math.min(0.98, dy / dist))) * 180) / Math.PI;
  }

  public setMode(mode: CameraMode, spec: TableSpec, _cueBall?: BallState, aimYaw: number = 0): void {
    this.mode = mode;
    if (mode === 'walk') {
      this.walkYaw = aimYaw;
      this.walkDistance = spec.mode === 'snooker' ? 3.55 : 2.6;
      this.walkPitchDeg = 34;
    } else if (mode === 'overhead') {
      this.overheadZoom = 1.0;
    } else if (mode === 'follow') {
      this.initFollowFromCurrent();
    }
  }

  /**
   * Keep the player's exact current first-person viewpoint after striking the ball.
   * If player was in overhead or walk view, stay in that exact view without switching.
   */
  public holdCurrentStanceAfterStrike(): void {
    if (this.mode === 'aim') {
      this.mode = 'follow';
      this.initFollowFromCurrent();
    }
  }
  public snapToAim(cueBall: BallState | undefined, aimYaw: number, spec: TableSpec): void {
    this.mode = 'aim';
    this.computeAimGoal(cueBall, aimYaw, spec, this.desiredPos, this.desiredTarget);
    this.currentPos.copy(this.desiredPos);
    this.currentTarget.copy(this.desiredTarget);
  }
  public setTargetSightFocus(ballX: number, ballZ: number, pocketX: number, pocketZ: number, resetOrbit: boolean = true): void {
    this.sightBallPos.set(ballX, 0.03, ballZ);
    this.sightPocketPos.set(pocketX, 0.03, pocketZ);
    if (resetOrbit) {
      this.sightOrbitOffsetYaw = 0;
      this.sightPitchDeg = 16;
      this.sightDistance = 0.78;
    }
  }

  public configureReplay(
    stanceBallX: number,
    stanceBallZ: number,
    stanceYaw: number,
    targetPocketIndex: number,
    camMode: 'replay_stance' | 'replay_pocket' | 'replay_overhead'
  ): void {
    this.replayStanceBallPos.set(stanceBallX, 0.03, stanceBallZ);
    this.replayStanceYaw = stanceYaw;
    this.replayPocketIndex = targetPocketIndex;
    this.replayOrbitOffsetYaw = 0;
    this.replayOrbitPitchOffset = 0;
    this.mode = camMode;
  }

  public setReplayCameraMode(camMode: 'replay_stance' | 'replay_pocket' | 'replay_overhead'): void {
    this.mode = camMode;
    this.replayOrbitOffsetYaw = 0;
    this.replayOrbitPitchOffset = 0;
  }

  public adjustAimPitch(deltaDeg: number): void {
    this.aimPitchDeg = Math.max(1.5, Math.min(65, this.aimPitchDeg + deltaDeg));
  }

  public adjustWalkOrbit(deltaYaw: number, deltaPitchDeg: number): void {
    if (this.mode === 'target_sight') {
      this.sightOrbitOffsetYaw += deltaYaw;
      this.sightPitchDeg = Math.max(2, Math.min(62, this.sightPitchDeg + deltaPitchDeg));
      return;
    }
    if (this.mode === 'replay_stance' || this.mode === 'replay_pocket' || this.mode === 'replay_overhead') {
      this.replayOrbitOffsetYaw += deltaYaw;
      this.replayOrbitPitchOffset = Math.max(-22, Math.min(38, this.replayOrbitPitchOffset + deltaPitchDeg));
      return;
    }
    this.walkYaw += deltaYaw;
    this.walkPitchDeg = Math.max(10, Math.min(78, this.walkPitchDeg + deltaPitchDeg));
  }

  public adjustFirstPersonLook(deltaYaw: number, deltaPitchDeg: number): void {
    if (
      this.mode === 'walk' ||
      this.mode === 'target_sight' ||
      this.mode === 'replay_stance' ||
      this.mode === 'replay_pocket' ||
      this.mode === 'replay_overhead'
    ) {
      this.adjustWalkOrbit(deltaYaw, deltaPitchDeg);
      return;
    }
    if (this.mode === 'follow') {
      this.followUserLooked = true;
      this.followLookYaw += deltaYaw;
      this.followLookPitchDeg = Math.max(-72, Math.min(32, this.followLookPitchDeg - deltaPitchDeg));
    }
  }
  public adjustZoom(delta: number, spec: TableSpec): void {
    // delta < 0 zooms IN (closer), delta > 0 zooms OUT (farther)
    if (this.mode === 'aim') {
      const maxD = spec.mode === 'snooker' ? 3.5 : 3.0;
      this.aimDistance = Math.max(0.42, Math.min(maxD, this.aimDistance + delta * 0.16));
    } else if (this.mode === 'target_sight') {
      this.sightDistance = Math.max(0.36, Math.min(2.4, this.sightDistance + delta * 0.14));
    } else if (this.mode === 'walk') {
      const maxD = spec.mode === 'snooker' ? 4.8 : 4.2;
      this.walkDistance = Math.max(0.55, Math.min(maxD, this.walkDistance + delta * 0.24));
    } else if (this.mode === 'overhead' || this.mode === 'replay_overhead') {
      this.overheadZoom = Math.max(0.42, Math.min(1.38, this.overheadZoom + delta * 0.12));
    } else {
      this.followZoom = Math.max(0.55, Math.min(1.65, this.followZoom + delta * 0.14));
    }
  }
  private computeAimGoal(
    cueBall: BallState | undefined,
    aimYaw: number,
    spec: TableSpec,
    outPos: THREE.Vector3,
    outTarget: THREE.Vector3
  ): void {
    const cx = cueBall?.x ?? spec.headStringX;
    const cy = cueBall?.y ?? spec.ballRadius;
    const cz = cueBall?.z ?? 0;

    const fx = Math.cos(aimYaw);
    const fz = Math.sin(aimYaw);
    const pitch = (this.aimPitchDeg * Math.PI) / 180;
    const dist = this.aimDistance * (spec.mode === 'snooker' ? 1.12 : 1.0);

    const horiz = Math.cos(pitch) * dist;
    const vert = Math.sin(pitch) * dist;

    // Smoothly drop eye offset as player gets down chin-on-cue (1.5 deg -> ~7.5cm above cloth)
    const pitchFrac = Math.max(0, Math.min(1, (this.aimPitchDeg - 1.5) / 14.5));
    const eyeOffset = 0.022 + 0.048 * pitchFrac;
    // Clamp comfortably inside 9.8m x 7.8m room walls
    const px = Math.max(-4.45, Math.min(4.45, cx - fx * horiz));
    const pz = Math.max(-3.45, Math.min(3.45, cz - fz * horiz));
    const py = Math.max(0.068, Math.min(2.35, cy + vert + eyeOffset));

    outPos.set(px, py, pz);
    outTarget.set(cx + fx * 0.48, cy + 0.002 + 0.01 * pitchFrac, cz + fz * 0.48);
  }

  /**
   * Triggers post-contact (t > 0) camera micro-impulse scaled by launch speed.
   * Never fires before or during aim, preserving 0.0000° aim-ray lock.
   */
  public triggerStrikeImpulse(speed: number): void {
    const norm = Math.max(0, Math.min(1, (speed - 1.4) / 7.8));
    if (norm <= 0.01) return;
    this.strikeImpulseIntensity = norm;
    this.strikeImpulseAge = 0;
  }

  /**
   * Secondary subtle pulse when a power break smashes into the rack (ball_ball > 5.5 m/s).
   */
  public triggerRackSmashImpulse(impactSpeed: number): void {
    const norm = Math.max(0, Math.min(1, (impactSpeed - 5.2) / 4.2));
    if (norm <= 0.01) return;
    this.rackSmashIntensity = Math.max(this.rackSmashIntensity * 0.5, norm);
    this.rackSmashAge = 0;
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    spec: TableSpec,
    cueBall: BallState | undefined,
    aimYaw: number,
    presenceOpts?: {
      enabled: boolean;
      canBreathe: boolean;
    }
  ): void {
    if (this.mode === 'aim') {
      this.computeAimGoal(cueBall, aimYaw, spec, this.desiredPos, this.desiredTarget);
    } else if (this.mode === 'target_sight') {
      // Stand behind the object ball looking straight down the potting line toward the pocket!
      const baseYaw = Math.atan2(
        this.sightPocketPos.z - this.sightBallPos.z,
        this.sightPocketPos.x - this.sightBallPos.x
      );
      const yaw = baseYaw + this.sightOrbitOffsetYaw;
      const pitchRad = (this.sightPitchDeg * Math.PI) / 180;
      const horiz = Math.cos(pitchRad) * this.sightDistance;
      const vert = Math.sin(pitchRad) * this.sightDistance;
      const fx = Math.cos(yaw);
      const fz = Math.sin(yaw);
      const sightFrac = Math.max(0, Math.min(1, (this.sightPitchDeg - 2) / 14));
      this.desiredPos.set(
        Math.max(-4.45, Math.min(4.45, this.sightBallPos.x - fx * horiz)),
        Math.max(0.072, Math.min(2.2, 0.03 + vert + 0.022 + 0.038 * sightFrac)),
        Math.max(-3.45, Math.min(3.45, this.sightBallPos.z - fz * horiz))
      );
      this.desiredTarget.set(
        this.sightBallPos.x + fx * 0.65,
        0.028,
        this.sightBallPos.z + fz * 0.65
      );
    } else if (this.mode === 'replay_pocket') {
      // Pocket-Cam: positioned just behind target pocket looking back through the jaws!
      const p = spec.pockets[this.replayPocketIndex] ?? spec.pockets[2];
      const baseOutYaw = Math.atan2(p.inZ, p.inX) + this.replayOrbitOffsetYaw;
      const dist = 0.64 * this.followZoom;
      const pitchRad = ((32 + this.replayOrbitPitchOffset) * Math.PI) / 180;
      const horiz = Math.cos(pitchRad) * dist;
      const vert = Math.sin(pitchRad) * dist;
      this.desiredPos.set(
        Math.max(-4.45, Math.min(4.45, p.dropX + Math.cos(baseOutYaw) * horiz)),
        Math.max(0.18, Math.min(2.1, vert + 0.08)),
        Math.max(-3.45, Math.min(3.45, p.dropZ + Math.sin(baseOutYaw) * horiz))
      );
      this.desiredTarget.set(p.mouthX - p.inX * 0.14, 0.02, p.mouthZ - p.inZ * 0.14);
    } else if (this.mode === 'replay_stance') {
      const yaw = this.replayStanceYaw + this.replayOrbitOffsetYaw;
      const dist = 1.05 * this.followZoom;
      const pitchRad = ((18 + this.replayOrbitPitchOffset) * Math.PI) / 180;
      const horiz = Math.cos(pitchRad) * dist;
      const vert = Math.sin(pitchRad) * dist;
      this.desiredPos.set(
        Math.max(-4.45, Math.min(4.45, this.replayStanceBallPos.x - Math.cos(yaw) * horiz)),
        Math.max(0.16, Math.min(2.2, vert + 0.08)),
        Math.max(-3.45, Math.min(3.45, this.replayStanceBallPos.z - Math.sin(yaw) * horiz))
      );
      this.desiredTarget.set(
        this.replayStanceBallPos.x + Math.cos(this.replayStanceYaw) * 0.55,
        0.025,
        this.replayStanceBallPos.z + Math.sin(this.replayStanceYaw) * 0.55
      );
    } else if (this.mode === 'walk') {
      const pitch = (this.walkPitchDeg * Math.PI) / 180;
      const horiz = Math.cos(pitch) * this.walkDistance;
      const vert = Math.sin(pitch) * this.walkDistance;
      this.desiredPos.set(
        Math.max(-4.45, Math.min(4.45, -Math.cos(this.walkYaw) * horiz)),
        Math.max(0.25, Math.min(2.45, vert + 0.12)),
        Math.max(-3.45, Math.min(3.45, -Math.sin(this.walkYaw) * horiz))
      );
      this.desiredTarget.set(0, 0.02, 0);
    } else if (this.mode === 'overhead' || this.mode === 'replay_overhead') {
      const baseH = spec.mode === 'snooker' ? 3.95 : 2.95;
      const h = baseH * this.overheadZoom;
      const focusAmt = this.mode === 'replay_overhead' ? 0 : Math.max(0, Math.min(1, (1.0 - this.overheadZoom) / 0.58));
      const fx = cueBall && cueBall.active ? cueBall.x * focusAmt * 0.75 : 0;
      const fz = cueBall && cueBall.active ? cueBall.z * focusAmt * 0.75 : 0;
      this.desiredPos.set(fx, h, fz + 0.02);
      this.desiredTarget.set(fx, 0, fz);
    } else {
      // First-person stay-down stance: head stays planted at strike position;
      // player can move mouse freely at any time to look around the table/room!
      if (this.followUserLooked) {
        const pitchRad = (this.followLookPitchDeg * Math.PI) / 180;
        const cosP = Math.cos(pitchRad);
        const lookDirX = Math.cos(this.followLookYaw) * cosP;
        const lookDirY = Math.sin(pitchRad);
        const lookDirZ = Math.sin(this.followLookYaw) * cosP;

        const slide = (1.0 - this.followZoom) * 1.1;
        const px = Math.max(-4.45, Math.min(4.45, this.followAnchorPos.x + lookDirX * slide));
        const py = Math.max(0.068, Math.min(2.45, this.followAnchorPos.y + lookDirY * slide));
        const pz = Math.max(-3.45, Math.min(3.45, this.followAnchorPos.z + lookDirZ * slide));
        this.desiredPos.set(px, py, pz);
        this.desiredTarget.set(px + lookDirX * 1.5, py + lookDirY * 1.5, pz + lookDirZ * 1.5);
      } else {
        const cueActive = Boolean(cueBall && cueBall.active && !cueBall.pocketed);
        const gazeX = cueActive
          ? this.followBaseTarget.x * 0.78 + cueBall!.x * 0.22
          : this.followBaseTarget.x;
        const gazeZ = cueActive
          ? this.followBaseTarget.z * 0.78 + cueBall!.z * 0.22
          : this.followBaseTarget.z;

        const dx = this.followAnchorPos.x - this.followBaseTarget.x;
        const dy = this.followAnchorPos.y - this.followBaseTarget.y;
        const dz = this.followAnchorPos.z - this.followBaseTarget.z;
        this.desiredPos.set(
          Math.max(-4.45, Math.min(4.45, this.followBaseTarget.x + dx * this.followZoom)),
          Math.max(0.068, Math.min(2.45, this.followBaseTarget.y + dy * this.followZoom)),
          Math.max(-3.45, Math.min(3.45, this.followBaseTarget.z + dz * this.followZoom))
        );
        this.desiredTarget.set(gazeX, this.followBaseTarget.y, gazeZ);
      }
    }

    // Critically damped exponential smoothing
    const lambda = this.mode === 'aim' || this.followUserLooked ? 16 : 6.5;
    const alpha = 1 - Math.exp(-lambda * Math.min(0.05, dt));
    this.currentPos.lerp(this.desiredPos, alpha);
    this.currentTarget.lerp(this.desiredTarget, alpha);

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentTarget);

    // Visual-only Camera Presence applied strictly AFTER camera.lookAt (0.0000° physical aim perturbation)
    const presenceEnabled = presenceOpts?.enabled ?? true;
    if (!presenceEnabled) {
      if (Math.abs(camera.fov - this.baseFov) > 0.001) {
        camera.fov = this.baseFov;
        camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.mode === 'aim' && presenceOpts?.canBreathe) {
      this.breathPhaseSec += dt;
      // ±1.1 mm gentle stance breathing at 0.23 Hz (freezes immediately on Shift or stroke)
      camera.position.y += 0.0011 * Math.sin(2 * Math.PI * 0.23 * this.breathPhaseSec);
    }

    let pitchKickRad = 0;
    let fovKickDeg = 0;

    if (this.strikeImpulseAge < 0.45 && this.strikeImpulseIntensity > 0) {
      this.strikeImpulseAge += dt;
      const t = this.strikeImpulseAge;
      const env = Math.exp(-18 * t);
      pitchKickRad +=
        this.strikeImpulseIntensity * ((0.42 * Math.PI) / 180) * env * Math.sin(2 * Math.PI * 14 * t);
      fovKickDeg += this.strikeImpulseIntensity * 0.55 * Math.exp(-16 * t);
    }

    if (this.rackSmashAge < 0.45 && this.rackSmashIntensity > 0) {
      this.rackSmashAge += dt;
      const t = this.rackSmashAge;
      pitchKickRad +=
        this.rackSmashIntensity * ((0.28 * Math.PI) / 180) * Math.exp(-16 * t) * Math.sin(2 * Math.PI * 18 * t);
      fovKickDeg += this.rackSmashIntensity * 0.32 * Math.exp(-14 * t);
    }

    if (Math.abs(pitchKickRad) > 1e-6) {
      camera.rotateX(pitchKickRad);
    }

    const nextFov = this.baseFov + fovKickDeg;
    if (Math.abs(camera.fov - nextFov) > 0.002) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }
}
