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
  queryPocketLip,
  type CushionGeometry,
} from './cushionGeometry';
import { TABLE_SPECS } from './tableSpecs';
import { resolveCueProfile } from './cueKit';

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

export interface DoubleHitHazard {
  ballId: number;
  gapMm: number;
  minSafeElevDeg: number;
}

export interface CloseBallState {
  /** Active object balls resting directly against cue ball (gap <= 0.5 mm) */
  touchingBallIds: number[];
  /** Non-null when aiming flat into a close (0.5..15 mm) non-frozen ball below safe elevation */
  doubleHitHazard: DoubleHitHazard | null;
}

const FROZEN_GAP_M = 0.0005; // 0.5 mm surface gap
const DOUBLE_HIT_MAX_GAP_M = 0.015; // 15 mm (~half chalk width)
const DOUBLE_HIT_EXEMPT_ANGLE_COS = Math.cos((42 * Math.PI) / 180);
export const POCKET_SETTLE_Y = -0.122; // -122 mm at bottom of recessed leather pocket well

/**
 * Evaluates Frozen / Touching Ball proximity and deterministic Double-Hit risk
 * for both live HUD pre-strike warnings and PhysicsWorld strike adjudication.
 */
export function evaluateCloseBallState(
  balls: readonly BallState[],
  cueId: number,
  yaw: number,
  elevationDeg: number,
  spec: TableSpec
): CloseBallState {
  const cue = balls.find((b) => b.id === cueId || b.kind === 'cue');
  if (!cue || !cue.active || cue.pocketed) {
    return { touchingBallIds: [], doubleHitHazard: null };
  }

  const R = spec.ballRadius;
  const fx = Math.cos(yaw);
  const fz = Math.sin(yaw);
  const touchingBallIds: number[] = [];
  let worstHazard: DoubleHitHazard | null = null;

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active || b.pocketed || b.id === cue.id) continue;
    const dx = b.x - cue.x;
    const dz = b.z - cue.z;
    const dist = Math.hypot(dx, dz);
    const gap = dist - 2 * R;

    if (gap <= FROZEN_GAP_M) {
      touchingBallIds.push(b.id);
      continue;
    }
    if (gap <= DOUBLE_HIT_MAX_GAP_M && dist > 1e-6) {
      const cosAng = (dx * fx + dz * fz) / dist;
      if (cosAng > DOUBLE_HIT_EXEMPT_ANGLE_COS) {
        const minSafeElevDeg = Math.max(6, Math.ceil(42 * (1 - gap / DOUBLE_HIT_MAX_GAP_M)));
        if (elevationDeg < minSafeElevDeg) {
          if (!worstHazard || minSafeElevDeg > worstHazard.minSafeElevDeg) {
            worstHazard = {
              ballId: b.id,
              gapMm: gap * 1000,
              minSafeElevDeg,
            };
          }
        }
      }
    }
  }

  return { touchingBallIds, doubleHitHazard: worstHazard };
}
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
  private touchingBallStartPos = new Map<number, { x: number; z: number }>();
  private pendingDoubleHitImpulse: { fx: number; fz: number; speed: number } | null = null;
  private jawRattledBalls = new Set<number>();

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
      headStringCrossings: new Set<number>(),
      cueBallScratched: false,
      jumpedOffTable: [],
      doubleHit: false,
      doubleHitFoul: false,
      touchingBallIds: [],
      touchingBallMoved: false,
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
    this.jawRattledBalls.clear();
  }

  public clone(): PhysicsWorld {
    const copy = new PhysicsWorld(this.spec);
    copy.balls = this.balls.map((b) => ({ ...b }));
    copy.simTime = this.simTime;
    copy.hasFirstContact = this.hasFirstContact;
    copy.rngState = this.rngState;
    copy.jawRattledBalls = new Set(this.jawRattledBalls);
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
      doubleHit: this.shotEvents.doubleHit,
      doubleHitFoul: this.shotEvents.doubleHitFoul,
      touchingBallIds: [...(this.shotEvents.touchingBallIds ?? [])],
      touchingBallMoved: this.shotEvents.touchingBallMoved,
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
    this.touchingBallStartPos.clear();
    this.pendingDoubleHitImpulse = null;
    this.jawRattledBalls.clear();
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

    // Evaluate close-ball Frozen / Touching Ball & Double-Hit state at address
    const closeState = evaluateCloseBallState(this.balls, cueId, strike.yaw, elevDeg, this.spec);
    this.shotEvents.touchingBallIds = [...closeState.touchingBallIds];
    for (const tid of closeState.touchingBallIds) {
      const tb = this.getBallById(tid);
      if (tb) this.touchingBallStartPos.set(tid, { x: tb.x, z: tb.z });
    }
    if (closeState.doubleHitHazard !== null) {
      this.shotEvents.doubleHit = true;
      if (strike.enforceDoubleHit) {
        this.shotEvents.doubleHitFoul = true;
        this.pendingDoubleHitImpulse = {
          fx: Math.cos(strike.yaw),
          fz: Math.sin(strike.yaw),
          speed: clampedSpeed,
        };
      }
    }

    const cueProfile = resolveCueProfile(
      strike.cueType ?? 'play_cue',
      Boolean(strike.lowDeflectionShaft),
      strike.cueModelId
    );
    const maxSafeTip = Math.min(
      cueProfile.maxSafeTipR,
      strike.safeTipRadius !== undefined ? strike.safeTipRadius : MAX_TIP_OFFSET
    );

    let tipX = strike.tipX;
    let tipY = strike.tipY;
    const tipNorm = Math.hypot(tipX, tipY);

    let effectiveSpeed = Math.min(12.2, clampedSpeed * cueProfile.speedScale);
    let launchYaw = strike.yaw;

    if (tipNorm > maxSafeTip) {
      // Miscue: tip slips off phenolic ball edge (triggered earlier when chalk wears down or on Break/Jump hard tips)
      this.shotEvents.miscue = true;
      const deflectSign = tipX !== 0 ? Math.sign(tipX) : this.nextRand() > 0.5 ? 1 : -1;
      const deflectRad = ((6 + this.nextRand() * 8) * Math.PI) / 180;
      launchYaw += deflectSign * deflectRad;
      effectiveSpeed *= 0.34;
      const scale = Math.max(0.25, maxSafeTip) / Math.max(0.01, tipNorm);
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
      // Rigid-body energy partition using actual active cue mass (Play 0.54kg, Break 0.57kg, Jump 0.28kg)
      const massRatio = this.spec.ballMass / cueProfile.massKg;
      const offCenterSq = tipX * tipX + tipY * tipY;
      const energyPartition = (1 + massRatio) / (1 + massRatio * (1 + 2.5 * offCenterSq));
      effectiveSpeed = effectiveSpeed * Math.sqrt(energyPartition);

      // Cue squirt scaled by active shaft profile (standard maple 2.4° vs LD 1.8° vs carbon 1.45° vs Break 2.8°)
      const squirtCoeff =
        strike.cueModelId || strike.cueType ? cueProfile.squirtRadPerNorm * 0.55 : SQUIRT_RAD_PER_NORM;
      launchYaw -= tipX * squirtCoeff * Math.cos(elev);

      this.shotEvents.impacts.push({
        type: cueProfile.tipKind === 'phenolic' ? 'cue_hit_phenolic' : 'cue_hit',
        time: 0,
        ballA: cue.id,
        cueTimbre: cueProfile.timbre,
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

    // Jump shot threshold & vertical impulse governed by active Cue Kit profile:
    // Jump Cue launches cleanly from elev >= 20° with +45% vertical impulse boost!
    const minJumpSpeed = cueProfile.type === 'jump_cue' ? 1.8 : 2.5;
    if (elevDeg >= cueProfile.jumpMinElevDeg && effectiveSpeed >= minJumpSpeed && Math.abs(tipX) <= 0.25 && tipY <= 0.12) {
      cue.vy = Math.min(3.8, effectiveSpeed * sinE * 0.48 * cueProfile.jumpVyBoost);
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
      // Still airborne or actively falling inside a pocket basket
      if (b.y > R + 1e-4 || b.y < R * 0.85) return false;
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

    // 1. Advance positions: 3D ballistic drop-lip / Lip Hang, airborne jump, or exact cloth sliding-to-rolling
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;

      const lip = queryPocketLip(b.x, b.z, this.spec);
      const overLip = lip !== null && lip.overhang > 0;
      const insideHole = lip !== null && lip.overhang >= R * 0.92;
      const isFallingInPocket = b.y < R * 0.72 || (insideHole && b.y <= R + 0.008);

      if (isFallingInPocket) {
        // Unsupported inside pocket opening: real 3D free fall into recessed leather basket
        b.vy -= GRAVITY * dt;
        const drag = Math.max(0, 1 - 2.2 * dt);
        b.vx *= drag;
        b.vz *= drag;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
      } else if (overLip && lip !== null && b.y <= R + 0.008) {
        // Crossing curved circular slate drop lip: one-sided ballistic support
        b.vy -= GRAVITY * dt;
        const sinTheta = Math.max(0, Math.min(0.95, lip.overhang / R));
        const cosTheta = Math.sqrt(Math.max(0.05, 1 - sinTheta * sinTheta));
        const lipSupportY = R * cosTheta;
        const vToDrop = b.vx * lip.toDropX + b.vz * lip.toDropZ;

        if (b.y <= lipSupportY) {
          b.y = lipSupportY;
          if (vToDrop >= 0) {
            const vnLip = vToDrop * sinTheta + b.vy * cosTheta;
            if (vnLip < 0) {
              b.vx -= vnLip * lip.toDropX * sinTheta;
              b.vz -= vnLip * lip.toDropZ * sinTheta;
              b.vy -= vnLip * cosTheta;
            }
          } else {
            // Rim-high jaw spit-out exiting over shallow lip bevel stays level on the cloth
            b.vy = 0;
            const stepLoss = Math.max(0.88, 1 - 0.18 * sinTheta);
            b.vx *= stepLoss;
            b.vz *= stepLoss;
          }
          const lipResistSin = 0.14; // ~4 mm cloth-over-slate bevel Lip Hang friction band
          if (sinTheta > lipResistSin) {
            const aRoll = GRAVITY * (sinTheta - lipResistSin) * cosTheta * 1.15;
            b.vx += lip.toDropX * aRoll * dt;
            b.vz += lip.toDropZ * aRoll * dt;
          } else {
            const spd = Math.hypot(b.vx, b.vz);
            if (spd > 1e-4) {
              const decel = Math.max(muRoll, 0.055) * GRAVITY * dt;
              const ratio = Math.max(0, spd - decel) / spd;
              b.vx *= ratio;
              b.vz *= ratio;
            } else {
              b.vx = 0;
              b.vz = 0;
              b.vy = 0;
              b.wx = 0;
              b.wy = 0;
              b.wz = 0;
            }
          }
          // Keep rolling spin coupled smoothly while tipping over lip
          b.wz = -b.vx / R;
          b.wx = b.vz / R;
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;

        // If a jaw/liner rebound carries the ball back onto the slate shelf, climb back cleanly to y = R
        const postLip = queryPocketLip(b.x, b.z, this.spec);
        if ((!postLip || postLip.overhang <= 0) && b.y < R && b.y >= R * 0.72) {
          b.y = R;
          b.vy = 0;
        }
      } else if (b.y > R + 1e-5 || b.vy > 1e-4) {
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

        if (b.y <= R && !overLip) {
          b.y = R;
          const impactVy = -b.vy;
          if (impactVy > 0.18) {
            b.vy = impactVy * 0.45;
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

    // 2. Check 3D pocket settlement (ball reaches bottom of pocket basket y <= -75 mm)
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      if (b.y <= POCKET_SETTLE_Y) {
        const nearestPocket = this.findNearestPocketIndex(b.x, b.z);
        const speed = Math.hypot(b.vx, b.vy, b.vz);
        this.settlePocketedBall(b, nearestPocket, speed);
      }
    }

    // 3. 3D Spin-coupled ball-rail / jaw-facing collisions & pocket back-liner cup
    const hOffset = Math.max(0.05 * R, this.spec.cushionHeight - R);
    const rHoriz = Math.sqrt(Math.max(0.5 * R * R, R * R - hOffset * hOffset));

    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      // Once committed below slate rim (b.y < 0.72R), enforce 360-degree tapered leather well containment
      // and skip 2D above-bed rail/jaw checks so falling balls never clip walls or rattle jaws underground
      if (b.y < R * 0.72) {
        const nearIdx = this.findNearestPocketIndex(b.x, b.z);
        const nearP = this.spec.pockets[nearIdx];
        const tDepth = Math.max(0, Math.min(1, Math.max(0, -b.y) / 0.156));
        const wellR = nearP.dropRadius * (1.0 - 0.12 * tDepth);
        const effBallR = b.y > 0 ? Math.sqrt(Math.max(0, R * R - b.y * b.y)) : R;
        const maxCenterR = Math.max(0.004, wellR - effBallR - 0.0005);
        const dx = b.x - nearP.dropX;
        const dz = b.z - nearP.dropZ;
        const dist = Math.hypot(dx, dz);
        if (dist > maxCenterR && dist > 1e-6) {
          const nx = -dx / dist;
          const nz = -dz / dist;
          b.x = nearP.dropX - nx * maxCenterR;
          b.z = nearP.dropZ - nz * maxCenterR;
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0) {
            b.vx -= 1.2 * vn * nx;
            b.vz -= 1.2 * vn * nz;
            b.vx *= 0.82;
            b.vz *= 0.82;
          }
        }
        if (b.y < -0.04) {
          const pull = Math.min(1, (-b.y - 0.04) * 18 * dt);
          b.x += (nearP.dropX - b.x) * pull;
          b.z += (nearP.dropZ - b.z) * pull;
        }
        continue;
      }

      if (b.y > this.spec.cushionHeight + R) continue;

      // 3a. Curved pocket back-liner cup collision (bounds pocket throat & drives back-draft downward)
      for (let pi = 0; pi < this.spec.pockets.length; pi++) {
        const p = this.spec.pockets[pi];
        const depthFromMouth = (b.x - p.mouthX) * p.inX + (b.z - p.mouthZ) * p.inZ;
        if (depthFromMouth <= p.shelfDepth * 0.35) continue;
        const lx = b.x - p.linerX;
        const lz = b.z - p.linerZ;
        const lDist = Math.hypot(lx, lz);
        // Only test this pocket's liner cup when ball is actually near this pocket
        if (lDist > p.linerRadius + R * 1.4) continue;
        const backDot = lx * p.inX + lz * p.inZ;
        // Strictly the back semicircle of the pocket cup (never block the front throat entrance)
        if (backDot < 0) continue;
        const maxCenterInLiner = p.linerRadius - R;
        if (lDist > maxCenterInLiner && lDist > 1e-6) {
          const nx = -lx / lDist;
          const nz = -lz / lDist;
          const pen = lDist - maxCenterInLiner;
          b.x += nx * pen;
          b.z += nz * pen;
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0) {
            const impactSpeed = -vn;
            const isRimHigh = b.y > R * 0.82;
            const rattledJaw = this.jawRattledBalls.has(b.id);
            const axialAlign = -(nx * p.inX + nz * p.inZ);
            // Only hard jaw-rattled or grazing shoulder rim-high hits (> 3.2 m/s) can spit out; normal pace drives downward
            const canSpitRim =
              isRimHigh && impactSpeed > 3.2 && (rattledJaw || axialAlign < 0.84);
            const eLin = canSpitRim
              ? Math.min(0.78, this.spec.eLiner + 0.34)
              : this.spec.eLiner * 0.82;
            b.vx -= (1 + eLin) * vn * nx;
            b.vz -= (1 + eLin) * vn * nz;
            if (!canSpitRim) {
              b.vy =
                Math.min(b.vy, 0) - Math.max(0.35, impactSpeed) * Math.sin(p.backDraftRad) * 1.35;
            }
            // Pocket back-liner contact does NOT count as a table rail/cushion contact
            if (impactSpeed > 0.08) {
              this.shotEvents.impacts.push({
                type: 'liner',
                time: this.simTime,
                ballA: b.id,
                pocketIndex: p.index,
                speed: impactSpeed,
                x: b.x - nx * R,
                z: b.z - nz * R,
              });
            }
          }
          break;
        }
      }
      const contact = intersectBallRail(b.x, b.z, R, this.geometry);
      if (contact) {
        b.x += contact.nx * (contact.penetration + 1e-5);
        b.z += contact.nz * (contact.penetration + 1e-5);

        const vn = b.vx * contact.nx + b.vz * contact.nz;
        if (vn < 0) {
          const impactSpeed = -vn;
          if (contact.isJaw) {
            this.jawRattledBalls.add(b.id);
          }
          // Hard jaw facings use spec.eJaw (higher restitution for high-speed jaw rattle / Spit-Out)
          const baseE = contact.isJaw ? this.spec.eJaw : this.spec.eCushion;
          const eEff = Math.min(0.93, baseE * (0.94 + 0.08 * Math.exp(-0.24 * impactSpeed)));
          // Energy-passive normal impulse along contact normal
          const jn = -(1 + eEff) * vn;

          b.vx += jn * contact.nx;
          b.vz += jn * contact.nz;

          // Tangent unit vector t = n x up = (-nz, 0, nx)
          const tx = -contact.nz;
          const tz = contact.nx;

          // Horizontal surface slip along t at cushion nose (running/reverse English coupling)
          // (w x r_c) . t = wy * rHoriz
          const vt = b.vx * tx + b.vz * tz + b.wy * rHoriz;
          const muRail = contact.isJaw ? CUSHION_MU * 0.85 : CUSHION_MU;
          const maxJt = muRail * jn;
          const noSlipDenom = 1 + (2.5 * rHoriz * rHoriz) / (R * R);
          const jt = Math.max(-maxJt, Math.min(maxJt, -vt / noSlipDenom));

          b.vx += jt * tx;
          b.vz += jt * tz;
          b.wy += ((2.5 * rHoriz) / (R * R)) * jt;

          // Vertical surface slip at cushion nose: (w x r_c)_y = rHoriz * (wx * nz - wz * nx)
          const vNoseY = rHoriz * (b.wx * contact.nz - b.wz * contact.nx);
          const maxJy = muRail * 0.65 * jn;
          const jy = Math.max(-maxJy, Math.min(maxJy, -vNoseY / noSlipDenom));

          // Torque from normal impulse at +hOffset + vertical friction jy at -rHoriz*n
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

      // Safety outer frame clamp (keeps extreme breaks cleanly inside pocket wells or table bounds)
      const maxX = halfL + 0.16;
      const maxZ = halfW + 0.16;
      if (Math.abs(b.x) > maxX || Math.abs(b.z) > maxZ) {
        const dropCheck = isBallOverDrop(
          Math.max(-halfL - 0.08, Math.min(halfL + 0.08, b.x)),
          Math.max(-halfW - 0.08, Math.min(halfW + 0.08, b.z)),
          this.spec
        );
        if (dropCheck >= 0) {
          this.settlePocketedBall(b, dropCheck, Math.hypot(b.vx, b.vz));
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
        if (!a.active || a.pocketed || a.y < R * 0.35) continue;

        for (let j = i + 1; j < nBalls; j++) {
          const b = this.balls[j];
          if (!b.active || b.pocketed || b.y < R * 0.35) continue;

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

          // Positional separation (preserve lip-tip height instead of forcing up to R if over drop lip)
          const overlap = minDist - dist;
          const sep = overlap * 0.502;
          a.x -= nx * sep;
          a.y = Math.max(Math.min(R, a.y), a.y - ny * sep);
          a.z -= nz * sep;
          b.x += nx * sep;
          b.y = Math.max(Math.min(R, b.y), b.y + ny * sep);
          b.z += nz * sep;

          // Track exact first cue-ball contact (ball ID and exact TOI ghost-ball position)
          if (!this.hasFirstContact) {
            if (a.id === 0 || a.kind === 'cue') {
              this.hasFirstContact = true;
              this.shotEvents.firstContactBallId = b.id;
              this.shotEvents.firstContactCuePos = { x: a.x, z: a.z };
              if (this.pendingDoubleHitImpulse) {
                a.vx += this.pendingDoubleHitImpulse.fx * this.pendingDoubleHitImpulse.speed * 0.32;
                a.vz += this.pendingDoubleHitImpulse.fz * this.pendingDoubleHitImpulse.speed * 0.32;
                this.pendingDoubleHitImpulse = null;
              }
            } else if (b.id === 0 || b.kind === 'cue') {
              this.hasFirstContact = true;
              this.shotEvents.firstContactBallId = a.id;
              this.shotEvents.firstContactCuePos = { x: b.x, z: b.z };
              if (this.pendingDoubleHitImpulse) {
                b.vx += this.pendingDoubleHitImpulse.fx * this.pendingDoubleHitImpulse.speed * 0.32;
                b.vz += this.pendingDoubleHitImpulse.fz * this.pendingDoubleHitImpulse.speed * 0.32;
                this.pendingDoubleHitImpulse = null;
              }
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
    // 5. Track WPA 3-Point Break head-string crossings and initial Touching Ball push displacement
    if (this.shotEvents.headStringCrossings) {
      for (let i = 0; i < nBalls; i++) {
        const b = this.balls[i];
        if (b.active && !b.pocketed && b.id !== 0 && b.x < this.spec.headStringX) {
          this.shotEvents.headStringCrossings.add(b.id);
        }
      }
    }
    if (this.simTime <= 0.08 && this.touchingBallStartPos.size > 0 && !this.shotEvents.touchingBallMoved) {
      for (const [tid, start] of this.touchingBallStartPos.entries()) {
        const tb = this.getBallById(tid);
        if (tb && Math.hypot(tb.x - start.x, tb.z - start.z) > 0.0003) {
          this.shotEvents.touchingBallMoved = true;
          break;
        }
      }
    }
  }

  private findNearestPocketIndex(x: number, z: number): number {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.spec.pockets.length; i++) {
      const p = this.spec.pockets[i];
      const dx = x - p.dropX;
      const dz = z - p.dropZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = p.index;
      }
    }
    return bestIdx;
  }

  private settlePocketedBall(b: BallState, pocketIdx: number, speed: number): void {
    const p = this.spec.pockets[pocketIdx] ?? this.spec.pockets[0];
    b.pocketed = true;
    b.pocketIndex = pocketIdx;
    b.active = false;
    b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
    b.x = p.dropX;
    b.y = POCKET_SETTLE_Y;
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

  public simulateUntilRest(maxSteps: number = 4800, dt: number = FIXED_DT): ShotEvents {
    for (let i = 0; i < maxSteps; i++) {
      this.step(dt);
      if (i > 4 && this.isAtRest()) break;
    }
    return this.shotEvents;
  }
}
