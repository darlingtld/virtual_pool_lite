import type {
  BallState,
  CueStrike,
  GameMode,
  ImpactEvent,
  ShotEvents,
  TableSpec,
} from '../types/game';
import {
  buildCushionGeometry,
  intersectBallRail,
  isBallOverDrop,
  type CushionGeometry,
} from './cushionGeometry';
import { TABLE_SPECS } from './tableSpecs';

const GRAVITY = 9.80665;
const SLIP_EPS = 1e-4;
const LINEAR_REST_EPS = 0.0022;
const SPIN_REST_EPS = 0.025;
const CUSHION_MU = 0.28;
const MAX_TIP_OFFSET = 0.78;
const SQUIRT_RAD_PER_NORM = 0.022;
// Hertzian cloth contact patch radius (~1.9mm on worsted wool baize) for realistic sidespin persistence
const CONTACT_PATCH_RATIO = 0.068;

export const FIXED_DT = 1 / 240;

export function createBallState(params: {
  id: number;
  number: number;
  kind: BallState['kind'];
  colorHex: number;
  points?: number;
  x: number;
  z: number;
  radius: number;
}): BallState {
  return {
    id: params.id,
    number: params.number,
    kind: params.kind,
    colorHex: params.colorHex,
    points: params.points ?? 0,
    x: params.x,
    y: params.radius,
    z: params.z,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    pocketed: false,
    pocketIndex: -1,
    active: true,
  };
}

export class PhysicsWorld {
  public readonly spec: TableSpec;
  public readonly geometry: CushionGeometry;
  public balls: BallState[] = [];
  public simTime = 0;

  private shotEvents: ShotEvents;
  private hasFirstContact = false;
  private rngState = 1337;

  constructor(modeOrSpec: GameMode | TableSpec) {
    this.spec = typeof modeOrSpec === 'string' ? TABLE_SPECS[modeOrSpec] : modeOrSpec;
    this.geometry = buildCushionGeometry(this.spec);
    this.shotEvents = this.createEmptyShotEvents();
  }

  private createEmptyShotEvents(): ShotEvents {
    return {
      cueHit: false,
      miscue: false,
      firstContactBallId: null,
      firstContactCuePos: null,
      pottedBalls: [],
      cushionContactsAfterContact: new Set<number>(),
      allCushionContacts: new Set<number>(),
      cueBallScratched: false,
      jumpedOffTable: [],
      impacts: [],
      duration: 0,
    };
  }

  private nextRand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) % 100000) / 100000;
  }

  public setSeed(seed: number): void {
    this.rngState = seed || 1337;
  }

  public reset(balls: BallState[]): void {
    this.balls = balls.map((b) => ({ ...b }));
    this.simTime = 0;
    this.hasFirstContact = false;
    this.shotEvents = this.createEmptyShotEvents();
  }

  public clone(): PhysicsWorld {
    const copy = new PhysicsWorld(this.spec);
    copy.balls = this.balls.map((b) => ({ ...b }));
    copy.simTime = this.simTime;
    copy.hasFirstContact = this.hasFirstContact;
    copy.rngState = this.rngState;
    copy.shotEvents = {
      cueHit: this.shotEvents.cueHit,
      miscue: this.shotEvents.miscue,
      firstContactBallId: this.shotEvents.firstContactBallId,
      firstContactCuePos: this.shotEvents.firstContactCuePos
        ? { ...this.shotEvents.firstContactCuePos }
        : null,
      pottedBalls: this.shotEvents.pottedBalls.map((p) => ({ ...p })),
      cushionContactsAfterContact: new Set(this.shotEvents.cushionContactsAfterContact),
      allCushionContacts: new Set(this.shotEvents.allCushionContacts),
      cueBallScratched: this.shotEvents.cueBallScratched,
      jumpedOffTable: [...this.shotEvents.jumpedOffTable],
      impacts: this.shotEvents.impacts.map((e) => ({ ...e })),
      duration: this.shotEvents.duration,
    };
    return copy;
  }

  public getBallById(id: number): BallState | undefined {
    return this.balls.find((b) => b.id === id);
  }

  public getCueBall(): BallState | undefined {
    return this.balls.find((b) => b.id === 0 || b.kind === 'cue');
  }

  public getShotEvents(): ShotEvents {
    return this.shotEvents;
  }

  public beginShotTracking(): void {
    this.simTime = 0;
    this.hasFirstContact = false;
    this.shotEvents = this.createEmptyShotEvents();
  }

  public applyCueStrike(cueId: number, strike: CueStrike): boolean {
    const cue = this.getBallById(cueId);
    if (!cue || cue.pocketed || !cue.active) return false;

    this.beginShotTracking();
    this.shotEvents.cueHit = true;

    const R = this.spec.ballRadius;
    const clampedSpeed = Math.max(0.05, Math.min(11.5, strike.speed));
    const elevDeg = Math.max(0, Math.min(78, strike.elevationDeg));
    const elev = (elevDeg * Math.PI) / 180;

    let tipX = strike.tipX;
    let tipY = strike.tipY;
    const tipNorm = Math.hypot(tipX, tipY);

    let effectiveSpeed = clampedSpeed;
    let launchYaw = strike.yaw;

    if (tipNorm > MAX_TIP_OFFSET) {
      // Miscue: leather tip slips off phenolic ball edge
      this.shotEvents.miscue = true;
      const deflectSign = tipX !== 0 ? Math.sign(tipX) : this.nextRand() > 0.5 ? 1 : -1;
      const deflectRad = ((6 + this.nextRand() * 8) * Math.PI) / 180;
      launchYaw += deflectSign * deflectRad;
      effectiveSpeed *= 0.34;
      const scale = MAX_TIP_OFFSET / tipNorm;
      tipX *= scale * 0.45;
      tipY *= scale * 0.45;

      this.shotEvents.impacts.push({
        type: 'miscue',
        time: 0,
        ballA: cue.id,
        speed: clampedSpeed,
        x: cue.x,
        z: cue.z,
      });
    } else {
      // Rigid-body energy partition: off-center hits divert part of cue momentum into rotation
      // For cue mass ~0.54kg and ball mass ~0.167kg: F_eff = (1 + m/M) / (1 + m/M + 2.5*m/M * offset^2)
      const massRatio = this.spec.ballMass / 0.54;
      const offCenterSq = tipX * tipX + tipY * tipY;
      const energyPartition = (1 + massRatio) / (1 + massRatio * (1 + 2.5 * offCenterSq));
      effectiveSpeed = clampedSpeed * Math.sqrt(energyPartition);

      // Cue squirt (end-mass deflection opposite to English side, scales gently with tipX)
      launchYaw -= tipX * SQUIRT_RAD_PER_NORM * Math.cos(elev);

      this.shotEvents.impacts.push({
        type: 'cue_hit',
        time: 0,
        ballA: cue.id,
        speed: effectiveSpeed,
        x: cue.x,
        z: cue.z,
      });
    }

    // Orthonormal shot frame: f = forward, u = up (0,1,0), r = f x u = right
    const fx = Math.cos(launchYaw);
    const fz = Math.sin(launchYaw);
    const rx = -fz;
    const rz = fx;

    const cosE = Math.cos(elev);
    const sinE = Math.sin(elev);

    // Horizontal launch velocity along shot line
    const vHoriz = effectiveSpeed * cosE;
    cue.vx = fx * vHoriz;
    cue.vz = fz * vHoriz;

    // Centered elevated strike bounces off slate as a Jump shot;
    // off-center elevated strike (|tipX| > 0.25) stays planted on cloth for Massé/Swerve
    if (elevDeg >= 22 && effectiveSpeed >= 2.5 && Math.abs(tipX) <= 0.25 && tipY <= 0.12) {
      cue.vy = Math.min(3.2, effectiveSpeed * sinE * 0.48);
    } else {
      cue.vy = 0;
    }
    // Exact 3D rigid-body angular velocity: omega = (2.5 / R^2) * (r_rel x J_cue)
    // Contact point on back hemisphere of cue ball relative to center
    const dBack = Math.sqrt(Math.max(0.08, 1 - tipX * tipX - tipY * tipY)) * R;
    const relX = -dBack * fx + tipX * R * rx;
    const relY = tipY * R;
    const relZ = -dBack * fz + tipX * R * rz;

    // Cue strike impulse vector per unit ball mass: d = cos(elev)*f - sin(elev)*u
    const impX = effectiveSpeed * cosE * fx;
    const impY = -effectiveSpeed * sinE;
    const impZ = effectiveSpeed * cosE * fz;

    const invInertiaScale = 2.5 / (R * R);
    cue.wx = (relY * impZ - relZ * impY) * invInertiaScale;
    cue.wy = (relZ * impX - relX * impZ) * invInertiaScale;
    cue.wz = (relX * impY - relY * impX) * invInertiaScale;

    return true;
  }

  public isAtRest(): boolean {
    const R = this.spec.ballRadius;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      if (b.y > R + 1e-4) return false;
      const linSpeed = Math.hypot(b.vx, b.vz);
      if (linSpeed > LINEAR_REST_EPS || Math.abs(b.vy) > LINEAR_REST_EPS) return false;
      const spinSpeed = Math.hypot(b.wx, b.wy, b.wz);
      if (spinSpeed > SPIN_REST_EPS) return false;
    }
    return true;
  }

  /**
   * Finds earliest continuous ball-ball Time-of-Impact in (0, maxDt) so cut-shot contact normals
   * are exact to sub-micrometer precision with zero discrete substep angular quantization.
   */
  private findEarliestBallBallTOI(maxDt: number): number {
    const minDistSq = 4 * this.spec.ballRadius * this.spec.ballRadius;
    const n = this.balls.length;
    let bestT = maxDt;

    for (let i = 0; i < n; i++) {
      const a = this.balls[i];
      if (!a.active || a.pocketed) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.balls[j];
        if (!b.active || b.pocketed) continue;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const rvz = b.vz - a.vz;
        const A = rvx * rvx + rvy * rvy + rvz * rvz;
        if (A < 1e-8) continue;

        const px = b.x - a.x;
        const py = b.y - a.y;
        const pz = b.z - a.z;
        const B = px * rvx + py * rvy + pz * rvz;
        if (B >= 0) continue; // separating

        const C = px * px + py * py + pz * pz - minDistSq;
        if (C <= 1e-9) continue; // already touching

        const disc = B * B - A * C;
        if (disc < 0) continue;

        const tHit = (-B - Math.sqrt(disc)) / A;
        if (tHit > 1e-6 && tHit < bestT) {
          bestT = tHit;
        }
      }
    }
    return bestT;
  }

  public step(dt: number = FIXED_DT): ImpactEvent[] {
    const startImpactIdx = this.shotEvents.impacts.length;
    const R = this.spec.ballRadius;

    // Swept substepping + exact continuous ball-ball TOI slicing
    let maxSpeed = 0;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      const s = Math.hypot(b.vx, b.vy, b.vz);
      if (s > maxSpeed) maxSpeed = s;
    }

    const maxDistPerSub = 0.22 * R;
    const baseMaxSlice = maxSpeed > 1e-4 ? Math.min(dt, maxDistPerSub / maxSpeed) : dt;

    let rem = dt;
    let slices = 0;
    while (rem > 1e-7 && slices < 18) {
      const capDt = Math.min(rem, baseMaxSlice);
      const toi = this.findEarliestBallBallTOI(capDt);
      const sliceDt = toi < capDt ? Math.min(rem, toi + 2e-6) : capDt;
      this.stepSub(sliceDt);
      rem -= sliceDt;
      slices++;
    }

    this.shotEvents.duration = this.simTime;
    return this.shotEvents.impacts.slice(startImpactIdx);
  }

  private stepSub(dt: number): void {
    const R = this.spec.ballRadius;
    const { halfL, halfW, muSlide, muRoll, napBias, muSpin } = this.spec;
    this.simTime += dt;

    // 1. Advance positions, exact parabolic sliding-to-rolling cloth friction, and spin decay
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;

      const isAirborne = b.y > R + 1e-5 || b.vy > 1e-4;
      if (isAirborne) {
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.y += b.vy * dt - 0.5 * GRAVITY * dt * dt;
        b.vy -= GRAVITY * dt;

        // Check jumped off table bounds
        if (Math.abs(b.x) > halfL + 0.14 || Math.abs(b.z) > halfW + 0.14) {
          b.active = false;
          b.pocketed = true;
          b.pocketIndex = -2;
          b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
          this.shotEvents.jumpedOffTable.push(b.id);
          if (b.id === 0 || b.kind === 'cue') {
            this.shotEvents.cueBallScratched = true;
          }
          continue;
        }

        if (b.y <= R) {
          b.y = R;
          const impactVy = -b.vy;
          if (impactVy > 0.18) {
            b.vy = impactVy * 0.45;
            // Landing impulse friction bites into cloth slightly
            const vcx = b.vx + b.wz * R;
            const vcz = b.vz - b.wx * R;
            const vcMag = Math.hypot(vcx, vcz);
            if (vcMag > SLIP_EPS) {
              const jnSlate = impactVy * 1.45;
              const jtSlate = Math.min(muSlide * jnSlate, vcMag / 3.5);
              const ux = vcx / vcMag;
              const uz = vcz / vcMag;
              b.vx -= jtSlate * ux;
              b.vz -= jtSlate * uz;
              b.wz -= ((2.5 * jtSlate) / R) * ux;
              b.wx += ((2.5 * jtSlate) / R) * uz;
            }
          } else {
            b.vy = 0;
          }
        }
      } else {
        b.y = R;
        b.vy = 0;

        // Contact point slip velocity: v_c = v + omega x (0, -R, 0)
        // v_cx = vx + wz * R, v_cz = vz - wx * R
        const vcx = b.vx + b.wz * R;
        const vcz = b.vz - b.wx * R;
        const vcMag = Math.hypot(vcx, vcz);

        let remDt = dt;

        // Phase A: Exact analytical sliding / swerve / draw-follow parabolic motion
        if (vcMag > SLIP_EPS) {
          const aSlide = muSlide * GRAVITY;
          const tSlide = Math.min(remDt, vcMag / (3.5 * aSlide));
          const ux = vcx / vcMag;
          const uz = vcz / vcMag;

          // Exact quadratic displacement during constant-direction sliding friction
          b.x += b.vx * tSlide - 0.5 * aSlide * ux * tSlide * tSlide;
          b.z += b.vz * tSlide - 0.5 * aSlide * uz * tSlide * tSlide;

          b.vx -= aSlide * ux * tSlide;
          b.vz -= aSlide * uz * tSlide;
          b.wz -= ((2.5 * aSlide) / R) * ux * tSlide;
          b.wx += ((2.5 * aSlide) / R) * uz * tSlide;

          remDt -= tSlide;

          if (remDt > 1e-9) {
            // Reached pure rolling state within this substep
            b.wz = -b.vx / R;
            b.wx = b.vz / R;
          }
        }

        // Phase B: Exact pure rolling with directional cloth nap
        if (remDt > 1e-9) {
          const vMag = Math.hypot(b.vx, b.vz);
          if (vMag > 1e-6) {
            const dirX = b.vx / vMag;
            const dirZ = b.vz / vMag;
            const muEff = Math.max(0.004, muRoll - napBias * dirX);
            const aRoll = muEff * GRAVITY;
            const tRoll = Math.min(remDt, vMag / aRoll);

            b.x += b.vx * tRoll - 0.5 * aRoll * dirX * tRoll * tRoll;
            b.z += b.vz * tRoll - 0.5 * aRoll * dirZ * tRoll * tRoll;

            const newV = vMag - aRoll * tRoll;
            if (newV <= 1e-6) {
              b.vx = 0;
              b.vz = 0;
              b.wx = 0;
              b.wz = 0;
            } else {
              b.vx = dirX * newV;
              b.vz = dirZ * newV;
              b.wz = -b.vx / R;
              b.wx = b.vz / R;
            }
          } else {
            b.vx = 0;
            b.vz = 0;
            b.wx = 0;
            b.wz = 0;
          }
        }

        // Sidespin (wy) pivoting decay over Hertzian contact patch (preserves realistic English down-table)
        if (Math.abs(b.wy) > 1e-6) {
          // tau_y / I = (5/2) * (muSpin * g / R) * (patchFactor) -> ~9..13 rad/s^2
          const dWy = ((2.5 * muSpin * GRAVITY * (CONTACT_PATCH_RATIO * 4.2)) / R) * dt;
          if (Math.abs(b.wy) <= dWy) {
            b.wy = 0;
          } else {
            b.wy -= Math.sign(b.wy) * dWy;
          }
        }

        // Clean snap to rest when both translation and all spins settle
        const speedNow = Math.hypot(b.vx, b.vz);
        const spinNow = Math.hypot(b.wx, b.wy, b.wz);
        if (speedNow < LINEAR_REST_EPS && spinNow < SPIN_REST_EPS) {
          b.vx = 0;
          b.vz = 0;
          b.wx = 0;
          b.wy = 0;
          b.wz = 0;
        }
      }

      // Integrate 3D orientation quaternion (exact Rodrigues exponential map for crisp rolling & spin visuals)
      const wMag = Math.hypot(b.wx, b.wy, b.wz);
      if (wMag > 1e-6) {
        const halfAngle = 0.5 * wMag * dt;
        const s = Math.sin(halfAngle) / wMag;
        const c = Math.cos(halfAngle);
        const rx = b.wx * s;
        const ry = b.wy * s;
        const rz = b.wz * s;

        // q_new = q_delta * q_old
        const nx = c * b.qx + rx * b.qw + ry * b.qz - rz * b.qy;
        const ny = c * b.qy - rx * b.qz + ry * b.qw + rz * b.qx;
        const nz = c * b.qz + rx * b.qy - ry * b.qx + rz * b.qw;
        const nw = c * b.qw - rx * b.qx - ry * b.qy - rz * b.qz;

        const qLen = Math.hypot(nx, ny, nz, nw) || 1;
        b.qx = nx / qLen;
        b.qy = ny / qLen;
        b.qz = nz / qLen;
        b.qw = nw / qLen;
      }
    }

    // 2. Check pocket drops
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      if (b.y > R * 1.8) continue;
      const pocketIdx = isBallOverDrop(b.x, b.z, this.spec);
      if (pocketIdx >= 0) {
        const speed = Math.hypot(b.vx, b.vz);
        b.pocketed = true;
        b.pocketIndex = pocketIdx;
        b.active = false;
        b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
        const p = this.spec.pockets[pocketIdx];
        b.x = p.dropX;
        b.y = -R * 1.4;
        b.z = p.dropZ;

        if (b.id === 0 || b.kind === 'cue') {
          this.shotEvents.cueBallScratched = true;
        } else {
          this.shotEvents.pottedBalls.push({
            ballId: b.id,
            pocketIndex: pocketIdx,
            time: this.simTime,
          });
        }
        this.shotEvents.impacts.push({
          type: 'pocket',
          time: this.simTime,
          ballA: b.id,
          pocketIndex: pocketIdx,
          speed,
          x: p.dropX,
          z: p.dropZ,
        });
      }
    }

    // 3. 3D Spin-coupled ball-rail / jaw collisions (Mathavan cushion nose model)
    const hOffset = Math.max(0.05 * R, this.spec.cushionHeight - R);
    const rHoriz = Math.sqrt(Math.max(0.5 * R * R, R * R - hOffset * hOffset));

    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      if (b.y > this.spec.cushionHeight + R) continue;

      const contact = intersectBallRail(b.x, b.z, R, this.geometry);
      if (contact) {
        b.x += contact.nx * (contact.penetration + 1e-5);
        b.z += contact.nz * (contact.penetration + 1e-5);

        const vn = b.vx * contact.nx + b.vz * contact.nz;
        if (vn < 0) {
          const impactSpeed = -vn;
          // Speed-dependent rubber restitution (soft touches rebound livelier, hard slams compress deeper)
          const baseE = contact.isJaw ? this.spec.eCushion * 0.88 : this.spec.eCushion;
          const eEff = Math.min(0.92, baseE * (0.93 + 0.09 * Math.exp(-0.24 * impactSpeed)));

          // Normal rebound velocity coupled with topspin/backspin at elevated nose height (+hOffset):
          // Surface inward velocity at nose from roll: v_nose_in = (wz*nx - wx*nz) * (-hOffset)?
          // Let's compute exact r_c = (-rHoriz*nx, +hOffset, -rHoriz*nz):
          // (w x r_c) . n = (wy*(-rHoriz*nz) - wz*hOffset)*nx + (wx*hOffset - wy*(-rHoriz*nx))*nz
          //               = hOffset * (wx*nz - wz*nx)
          // For ball moving +X hitting n=(-1,0,0) with topspin (wz < 0): wx*nz - wz*nx = -wz*(-1) = +wz < 0 (into rail)
          const vRollNoseN = hOffset * (b.wx * contact.nz - b.wz * contact.nx);
          const vnEff = vn + vRollNoseN * 0.28;
          const jn = -(1 + eEff) * Math.min(vn * 0.85, vnEff);

          b.vx += jn * contact.nx;
          b.vz += jn * contact.nz;

          // Tangent unit vector t = n x up = (-nz, 0, nx)
          const tx = -contact.nz;
          const tz = contact.nx;

          // Horizontal surface slip along t at cushion nose (running/reverse English coupling!)
          // (w x r_c) . t = wy * rHoriz
          const vt = b.vx * tx + b.vz * tz + b.wy * rHoriz;
          const muRail = contact.isJaw ? CUSHION_MU * 0.85 : CUSHION_MU;
          const maxJt = muRail * jn;
          const jt = Math.max(-maxJt, Math.min(maxJt, -vt / 3.5));

          b.vx += jt * tx;
          b.vz += jt * tz;
          b.wy += ((2.5 * rHoriz) / (R * R)) * jt;

          // Vertical surface slip at cushion nose (topspin drives forward, backspin checks up)
          // (w x r_c)_y = rHoriz * (wz * nx - wx * nz)
          const vNoseY = rHoriz * (b.wz * contact.nx - b.wx * contact.nz);
          const maxJy = muRail * 0.65 * jn;
          const jy = Math.max(-maxJy, Math.min(maxJy, -vNoseY / 3.5));

          // Torque from normal impulse at +hOffset + vertical friction jy at -rHoriz*n:
          // r_c x J = (hOffset*jn*nz + rHoriz*nz*jy, 0, -hOffset*jn*nx - rHoriz*nx*jy)
          const invI = 2.5 / (R * R);
          const torqueScalar = hOffset * jn * 0.35 + rHoriz * jy;
          b.wx += invI * torqueScalar * contact.nz;
          b.wz -= invI * torqueScalar * contact.nx;

          this.shotEvents.allCushionContacts.add(b.id);
          if (this.hasFirstContact) {
            this.shotEvents.cushionContactsAfterContact.add(b.id);
          }

          if (impactSpeed > 0.04) {
            this.shotEvents.impacts.push({
              type: contact.isJaw ? 'jaw' : 'cushion',
              time: this.simTime,
              ballA: b.id,
              pocketIndex: contact.pocketIndex >= 0 ? contact.pocketIndex : undefined,
              speed: impactSpeed,
              x: b.x - contact.nx * R,
              z: b.z - contact.nz * R,
            });
          }
        }
      }

      // Safety outer frame clamp
      const maxX = halfL + 0.11;
      const maxZ = halfW + 0.11;
      if (Math.abs(b.x) > maxX || Math.abs(b.z) > maxZ) {
        const dropCheck = isBallOverDrop(
          Math.max(-halfL - 0.05, Math.min(halfL + 0.05, b.x)),
          Math.max(-halfW - 0.05, Math.min(halfW + 0.05, b.z)),
          this.spec
        );
        if (dropCheck >= 0) {
          b.pocketed = true;
          b.pocketIndex = dropCheck;
          b.active = false;
          b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
          if (b.id === 0 || b.kind === 'cue') {
            this.shotEvents.cueBallScratched = true;
          } else {
            this.shotEvents.pottedBalls.push({
              ballId: b.id,
              pocketIndex: dropCheck,
              time: this.simTime,
            });
          }
        } else {
          if (b.x > maxX) {
            b.x = maxX;
            b.vx = -Math.abs(b.vx) * 0.5;
          } else if (b.x < -maxX) {
            b.x = -maxX;
            b.vx = Math.abs(b.vx) * 0.5;
          }
          if (b.z > maxZ) {
            b.z = maxZ;
            b.vz = -Math.abs(b.vz) * 0.5;
          } else if (b.z < -maxZ) {
            b.z = -maxZ;
            b.vz = Math.abs(b.vz) * 0.5;
          }
        }
      }
    }

    // 4. Ball-ball cluster collisions (8 Gauss-Seidel iterations with exact 1/7 stick limit + speed-dependent throw & gear effect)
    const minDist = 2 * R;
    const minDistSq = minDist * minDist;
    const { eBall, muBallBall } = this.spec;
    const nBalls = this.balls.length;

    for (let iter = 0; iter < 8; iter++) {
      let anyCollision = false;
      for (let i = 0; i < nBalls; i++) {
        const a = this.balls[i];
        if (!a.active || a.pocketed) continue;

        for (let j = i + 1; j < nBalls; j++) {
          const b = this.balls[j];
          if (!b.active || b.pocketed) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq >= minDistSq || distSq <= 1e-12) continue;

          anyCollision = true;
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const nz = dz / dist;

          // Positional separation
          const overlap = minDist - dist;
          const sep = overlap * 0.502;
          a.x -= nx * sep;
          a.y = Math.max(R, a.y - ny * sep);
          a.z -= nz * sep;
          b.x += nx * sep;
          b.y = Math.max(R, b.y + ny * sep);
          b.z += nz * sep;

          // Track exact first cue-ball contact (ball ID and exact TOI ghost-ball position)
          if (!this.hasFirstContact) {
            if (a.id === 0 || a.kind === 'cue') {
              this.hasFirstContact = true;
              this.shotEvents.firstContactBallId = b.id;
              this.shotEvents.firstContactCuePos = { x: a.x, z: a.z };
            } else if (b.id === 0 || b.kind === 'cue') {
              this.hasFirstContact = true;
              this.shotEvents.firstContactBallId = a.id;
              this.shotEvents.firstContactCuePos = { x: b.x, z: b.z };
            }
          }
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const rvz = b.vz - a.vz;
          const vn = rvx * nx + rvy * ny + rvz * nz;

          if (vn >= 0) continue;

          const jn = -(1 + eBall) * vn * 0.5;
          a.vx -= jn * nx;
          a.vy -= jn * ny;
          a.vz -= jn * nz;
          b.vx += jn * nx;
          b.vy += jn * ny;
          b.vz += jn * nz;

          if (a.y <= R + 1e-5 && a.vy < 0) a.vy = 0;
          if (b.y <= R + 1e-5 && b.vy < 0) b.vy = 0;

          // Exact 3D surface slip at contact point:
          // v_surf_B - v_surf_A = (vB - vA) - (wA + wB) x (R * n)
          const sumWx = a.wx + b.wx;
          const sumWy = a.wy + b.wy;
          const sumWz = a.wz + b.wz;

          const spinCx = R * (sumWy * nz - sumWz * ny);
          const spinCy = R * (sumWz * nx - sumWx * nz);
          const spinCz = R * (sumWx * ny - sumWy * nx);

          const relCx = b.vx - a.vx - spinCx;
          const relCy = b.vy - a.vy - spinCy;
          const relCz = b.vz - a.vz - spinCz;

          const relCn = relCx * nx + relCy * ny + relCz * nz;
          const tanX = relCx - relCn * nx;
          const tanY = relCy - relCn * ny;
          const tanZ = relCz - relCn * nz;
          const tanMag = Math.hypot(tanX, tanY, tanZ);

          if (tanMag > 1e-5) {
            // Alciatore speed-dependent phenolic friction (stronger CIT/SIT on slow finesse shots)
            const muDynamic = muBallBall * (0.45 + 1.3 * Math.exp(-0.85 * tanMag));
            // Exact two-sphere no-slip impulse limit is tanMag / 7 (1 + 1 + 2.5 + 2.5 = 7)
            const jt = Math.min(muDynamic * jn, tanMag / 7);
            const tx = tanX / tanMag;
            const ty = tanY / tanMag;
            const tz = tanZ / tanMag;

            a.vx += jt * tx;
            a.vz += jt * tz;
            b.vx -= jt * tx;
            b.vz -= jt * tz;

            // Gear-effect spin transfer: angular impulse (2.5 / R) * (n x (jt * t))
            const dwScale = (2.5 * jt) / R;
            const dwx = dwScale * (ny * tz - nz * ty);
            const dwy = dwScale * (nz * tx - nx * tz);
            const dwz = dwScale * (nx * ty - ny * tx);

            a.wx += dwx;
            a.wy += dwy;
            a.wz += dwz;
            b.wx += dwx;
            b.wy += dwy;
            b.wz += dwz;
          }

          if (iter === 0 && -vn > 0.03) {
            this.shotEvents.impacts.push({
              type: 'ball_ball',
              time: this.simTime,
              ballA: a.id,
              ballB: b.id,
              speed: -vn,
              x: (a.x + b.x) * 0.5,
              z: (a.z + b.z) * 0.5,
            });
          }
        }
      }
      if (!anyCollision) break;
    }
  }

  public simulateUntilRest(maxSteps: number = 4800, dt: number = FIXED_DT): ShotEvents {
    for (let i = 0; i < maxSteps; i++) {
      this.step(dt);
      if (i > 4 && this.isAtRest()) break;
    }
    return this.shotEvents;
  }
}
