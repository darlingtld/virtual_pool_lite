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
  findEarliestRailJawTOI,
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

const NO_IMPACTS: ImpactEvent[] = [];

export interface StepOptions {
  /** Skip visual quaternion updates and ImpactEvent heap allocations while keeping identical mechanical physics */
  headless?: boolean;
}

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
  private railBounceCounts = new Map<number, number>();

  // Preallocated Jacobi scratch buffers for symmetric zero-allocation ball-ball cluster resolution
  private jacobiCap = 0;
  private jDpx = new Float64Array(0);
  private jDpy = new Float64Array(0);
  private jDpz = new Float64Array(0);
  private jDvx = new Float64Array(0);
  private jDvy = new Float64Array(0);
  private jDvz = new Float64Array(0);
  private jDwx = new Float64Array(0);
  private jDwy = new Float64Array(0);
  private jDwz = new Float64Array(0);
  private jDeg = new Int32Array(0);

  constructor(modeOrSpec: GameMode | TableSpec, sharedGeometry?: CushionGeometry) {
    this.spec = typeof modeOrSpec === 'string' ? TABLE_SPECS[modeOrSpec] : modeOrSpec;
    this.geometry = sharedGeometry ?? buildCushionGeometry(this.spec);
    this.shotEvents = this.createEmptyShotEvents();
  }

  private ensureJacobiBuffers(n: number): void {
    if (this.jacobiCap >= n) return;
    const cap = Math.max(n, 24);
    this.jacobiCap = cap;
    this.jDpx = new Float64Array(cap);
    this.jDpy = new Float64Array(cap);
    this.jDpz = new Float64Array(cap);
    this.jDvx = new Float64Array(cap);
    this.jDvy = new Float64Array(cap);
    this.jDvz = new Float64Array(cap);
    this.jDwx = new Float64Array(cap);
    this.jDwy = new Float64Array(cap);
    this.jDwz = new Float64Array(cap);
    this.jDeg = new Int32Array(cap);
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
    this.railBounceCounts.clear();
  }

  /**
   * Copies mechanical state from `other` in-place with zero CushionGeometry rebuilds
   * and zero BallState object allocations when ball counts match.
   */
  public copyStateFrom(other: PhysicsWorld): void {
    const src = other.balls;
    if (this.balls.length === src.length) {
      for (let i = 0; i < src.length; i++) {
        const dst = this.balls[i];
        const sb = src[i];
        dst.id = sb.id;
        dst.number = sb.number;
        dst.kind = sb.kind;
        dst.colorHex = sb.colorHex;
        dst.points = sb.points;
        dst.x = sb.x;
        dst.y = sb.y;
        dst.z = sb.z;
        dst.vx = sb.vx;
        dst.vy = sb.vy;
        dst.vz = sb.vz;
        dst.wx = sb.wx;
        dst.wy = sb.wy;
        dst.wz = sb.wz;
        dst.qx = sb.qx;
        dst.qy = sb.qy;
        dst.qz = sb.qz;
        dst.qw = sb.qw;
        dst.pocketed = sb.pocketed;
        dst.pocketIndex = sb.pocketIndex;
        dst.active = sb.active;
      }
    } else {
      this.balls = src.map((b) => ({ ...b }));
    }
    this.simTime = other.simTime;
    this.hasFirstContact = other.hasFirstContact;
    this.rngState = other.rngState;
    this.touchingBallStartPos.clear();
    for (const [k, v] of other.touchingBallStartPos.entries()) {
      this.touchingBallStartPos.set(k, { x: v.x, z: v.z });
    }
    this.pendingDoubleHitImpulse = other.pendingDoubleHitImpulse
      ? { ...other.pendingDoubleHitImpulse }
      : null;
    this.jawRattledBalls.clear();
    for (const id of other.jawRattledBalls) this.jawRattledBalls.add(id);
    this.railBounceCounts.clear();
    for (const [id, cnt] of other.railBounceCounts.entries()) this.railBounceCounts.set(id, cnt);

    const ev = this.shotEvents;
    const oev = other.shotEvents;
    ev.cueHit = oev.cueHit;
    ev.miscue = oev.miscue;
    ev.firstContactBallId = oev.firstContactBallId;
    ev.firstContactCuePos = oev.firstContactCuePos ? { ...oev.firstContactCuePos } : null;
    ev.pottedBalls = oev.pottedBalls.map((p) => ({ ...p }));
    ev.cushionContactsAfterContact.clear();
    for (const id of oev.cushionContactsAfterContact) ev.cushionContactsAfterContact.add(id);
    ev.allCushionContacts.clear();
    for (const id of oev.allCushionContacts) ev.allCushionContacts.add(id);
    if (!ev.headStringCrossings) ev.headStringCrossings = new Set<number>();
    ev.headStringCrossings.clear();
    if (oev.headStringCrossings) {
      for (const id of oev.headStringCrossings) ev.headStringCrossings.add(id);
    }
    ev.cueBallScratched = oev.cueBallScratched;
    ev.jumpedOffTable = [...oev.jumpedOffTable];
    ev.doubleHit = oev.doubleHit;
    ev.doubleHitFoul = oev.doubleHitFoul;
    ev.touchingBallIds = [...(oev.touchingBallIds ?? [])];
    ev.touchingBallMoved = oev.touchingBallMoved;
    ev.impacts = oev.impacts.map((e) => ({ ...e }));
    ev.duration = oev.duration;
  }

  public clone(): PhysicsWorld {
    const copy = new PhysicsWorld(this.spec, this.geometry);
    copy.copyStateFrom(this);
    return copy;
  }

  public getRailBounceCount(ballId: number): number {
    return this.railBounceCounts.get(ballId) ?? 0;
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
    this.railBounceCounts.clear();
    const ev = this.shotEvents;
    ev.cueHit = false;
    ev.miscue = false;
    ev.firstContactBallId = null;
    ev.firstContactCuePos = null;
    ev.pottedBalls.length = 0;
    ev.cushionContactsAfterContact.clear();
    ev.allCushionContacts.clear();
    if (!ev.headStringCrossings) ev.headStringCrossings = new Set<number>();
    ev.headStringCrossings.clear();
    ev.cueBallScratched = false;
    ev.jumpedOffTable.length = 0;
    ev.doubleHit = false;
    ev.doubleHitFoul = false;
    if (ev.touchingBallIds) ev.touchingBallIds.length = 0;
    else ev.touchingBallIds = [];
    ev.touchingBallMoved = false;
    ev.impacts.length = 0;
    ev.duration = 0;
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
      // Miscue: tip slips off phenolic ball edge (deterministicPreview skips RNG yaw scatter for steady aim lines)
      this.shotEvents.miscue = true;
      if (!strike.deterministicPreview) {
        const deflectSign = tipX !== 0 ? Math.sign(tipX) : this.nextRand() > 0.5 ? 1 : -1;
        const deflectRad = ((6 + this.nextRand() * 8) * Math.PI) / 180;
        launchYaw += deflectSign * deflectRad;
      }
      effectiveSpeed *= 0.34;
      const scale = Math.max(0.25, maxSafeTip) / Math.max(0.01, tipNorm);
      tipX *= scale * 0.45;
      tipY *= scale * 0.45;

      if (!strike.deterministicPreview) {
        this.shotEvents.impacts.push({
          type: 'miscue',
          time: 0,
          ballA: cue.id,
          speed: clampedSpeed,
          x: cue.x,
          z: cue.z,
        });
      }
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

      if (!strike.deterministicPreview) {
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

    // Continuous Walton-Braun cue-ball-slate elastic jump clearance model:
    // Jump Cue (0.28kg phenolic tip) clears rapidly from ~18°+; heavy Play Cue (0.54kg leather tip)
    // stays pinned at shallow elevations (<30°) unless steeply elevated, flagging trapped scoop double-hits.
    const mr = this.spec.ballMass / cueProfile.massKg;
    const eTip = cueProfile.tipKind === 'phenolic' ? 0.84 : 0.73;
    const tTip = cueProfile.tipKind === 'phenolic' ? 0.00068 : 0.00145;
    const tSlate = 0.00095;
    const centerCoupling = Math.max(0, 1 - 1.35 * tipX * tipX - 1.65 * Math.max(0, tipY));
    const vDown = effectiveSpeed * sinE * centerCoupling;
    const wristRelief = Math.max(0.32, 1 - 1.15 * Math.max(0, sinE - 0.38));
    const vTipRatio = ((1 - mr * eTip) / (1 + mr)) * (tTip / tSlate) * wristRelief;
    const clearance = Math.max(0, 1 - 0.78 * vTipRatio);
    const vyRaw = 0.6 * vDown * clearance * (cueProfile.type === 'jump_cue' ? 1.38 : 1.0);

    if (vyRaw > 0.39) {
      cue.vy = Math.min(3.8, vyRaw - 0.18);
    } else {
      cue.vy = 0;
    }
    if (
      cueProfile.type === 'play_cue' &&
      elevDeg >= 20 &&
      clearance < 0.35 &&
      vDown > 0.8
    ) {
      this.shotEvents.doubleHit = true;
      if (strike.enforceDoubleHit) {
        this.shotEvents.doubleHitFoul = true;
      }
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
    const linEpsSq = LINEAR_REST_EPS * LINEAR_REST_EPS;
    const spinEpsSq = SPIN_REST_EPS * SPIN_REST_EPS;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      if (b.vx === 0 && b.vy === 0 && b.vz === 0 && b.wx === 0 && b.wy === 0 && b.wz === 0 && b.y >= R * 0.85 && b.y <= R + 1e-4) {
        continue;
      }
      if (b.y > R + 1e-4 || b.y < R * 0.85) return false;
      if (b.vx * b.vx + b.vz * b.vz > linEpsSq || Math.abs(b.vy) > LINEAR_REST_EPS) return false;
      if (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz > spinEpsSq) return false;
    }
    return true;
  }

  private isBallSleeping(b: BallState, R: number): boolean {
    return (
      b.active &&
      !b.pocketed &&
      b.vx === 0 &&
      b.vy === 0 &&
      b.vz === 0 &&
      b.wx === 0 &&
      b.wy === 0 &&
      b.wz === 0 &&
      b.y >= R * 0.72 &&
      b.y <= R + 1e-6
    );
  }

  /**
   * Finds earliest continuous ball-ball OR rail/jaw/bevel Time-of-Impact in (0, maxDt)
   * while skipping sleeping-vs-sleeping pairs and interior bed balls.
   */
  private findEarliestTOI(maxDt: number): number {
    const R = this.spec.ballRadius;
    const minDistSq = 4 * R * R;
    const n = this.balls.length;
    let bestT = maxDt;

    const perimX = this.spec.halfL - this.geometry.cornerCut - 2 * R;
    const perimZ = this.spec.halfW - this.spec.jawRadius - 2 * R;
    const maxRailY = this.spec.cushionHeight + R;

    for (let i = 0; i < n; i++) {
      const a = this.balls[i];
      if (!a.active || a.pocketed) continue;
      const aSleep = this.isBallSleeping(a, R);

      if (!aSleep && a.y >= R * 0.72 && a.y <= maxRailY) {
        if (Math.abs(a.x) >= perimX || Math.abs(a.z) >= perimZ) {
          const tRail = findEarliestRailJawTOI(
            a.x,
            a.z,
            a.vx,
            a.vz,
            R,
            this.geometry,
            bestT
          );
          if (tRail < bestT) bestT = tRail;
        }
      }

      for (let j = i + 1; j < n; j++) {
        const b = this.balls[j];
        if (!b.active || b.pocketed) continue;
        if (aSleep && this.isBallSleeping(b, R)) continue;

        const px = b.x - a.x;
        const rvx = b.vx - a.vx;
        const reachX = 2 * R + Math.abs(rvx) * bestT + 1e-4;
        if (Math.abs(px) > reachX) continue;

        const pz = b.z - a.z;
        const rvz = b.vz - a.vz;
        const reachZ = 2 * R + Math.abs(rvz) * bestT + 1e-4;
        if (Math.abs(pz) > reachZ) continue;

        const rvy = b.vy - a.vy;
        const A = rvx * rvx + rvy * rvy + rvz * rvz;
        if (A < 1e-8) continue;

        const py = b.y - a.y;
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

  public step(dt: number = FIXED_DT, options?: StepOptions): ImpactEvent[] {
    const headless = Boolean(options?.headless);
    const startImpactIdx = this.shotEvents.impacts.length;
    const R = this.spec.ballRadius;

    // Swept substepping + exact continuous ball-ball & rail/jaw TOI slicing
    let maxSpeedSq = 0;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      const sSq = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      if (sSq > maxSpeedSq) maxSpeedSq = sSq;
    }
    const maxSpeed = maxSpeedSq > 1e-8 ? Math.sqrt(maxSpeedSq) : 0;

    const maxDistPerSub = 0.22 * R;
    const baseMaxSlice = maxSpeed > 1e-4 ? Math.min(dt, maxDistPerSub / maxSpeed) : dt;

    let rem = dt;
    let slices = 0;
    while (rem > 1e-7 && slices < 18) {
      const capDt = Math.min(rem, baseMaxSlice);
      const toi = maxSpeed > 1e-4 ? this.findEarliestTOI(capDt) : capDt;
      const sliceDt = toi < capDt ? Math.min(rem, toi + 2e-6) : capDt;
      this.stepSub(sliceDt, headless);
      rem -= sliceDt;
      slices++;
    }

    this.shotEvents.duration = this.simTime;
    if (headless) return NO_IMPACTS;
    return this.shotEvents.impacts.length > startImpactIdx
      ? this.shotEvents.impacts.slice(startImpactIdx)
      : NO_IMPACTS;
  }

  private stepSub(dt: number, headless: boolean): void {
    const R = this.spec.ballRadius;
    const { halfL, halfW, muSlide, muRoll, napBias, muSpin } = this.spec;
    const napLat = this.spec.napLateralCoeff ?? 0;
    const innerSafeX = halfL - R - 0.004;
    const innerSafeZ = halfW - R - 0.004;
    this.simTime += dt;

    // 1. Advance positions: 3D ballistic drop-lip / Lip Hang, airborne jump, or exact cloth sliding-to-rolling
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      if (this.isBallSleeping(b, R)) continue;

      const inFlatInterior =
        b.y === R &&
        b.vy === 0 &&
        Math.abs(b.x) < innerSafeX &&
        Math.abs(b.z) < innerSafeZ;

      const lip = inFlatInterior ? null : queryPocketLip(b.x, b.z, this.spec);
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
          if (impactVy > 0.24) {
            // Phenolic resin ball on wool-covered 45mm slate (e_slate = 0.60)
            b.vy = impactVy * 0.6;
            const vcx = b.vx + b.wz * R;
            const vcz = b.vz - b.wx * R;
            const vcMag = Math.hypot(vcx, vcz);
            if (vcMag > SLIP_EPS) {
              const jnSlate = impactVy * 1.6;
              const jtSlate = Math.min(muSlide * jnSlate, vcMag / 3.5);
              const ux = vcx / vcMag;
              const uz = vcz / vcMag;
              b.vx -= jtSlate * ux;
              b.vz -= jtSlate * uz;
              b.wz -= ((2.5 * jtSlate) / R) * ux;
              b.wx += ((2.5 * jtSlate) / R) * uz;
            }
            if (!headless && impactVy > 0.28) {
              this.shotEvents.impacts.push({
                type: 'slate_bounce',
                time: this.simTime,
                ballA: b.id,
                speed: impactVy,
                x: b.x,
                z: b.z,
              });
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
        const vcMagSq = vcx * vcx + vcz * vcz;

        let remDt = dt;

        // Phase A: Exact analytical sliding / swerve / draw-follow parabolic motion
        if (vcMagSq > SLIP_EPS * SLIP_EPS) {
          const vcMag = Math.sqrt(vcMagSq);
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

        // Phase B: Exact pure rolling with directional & slow-roll lateral Snooker Cloth Nap
        if (remDt > 1e-9) {
          const vMagSq = b.vx * b.vx + b.vz * b.vz;
          if (vMagSq > 1e-12) {
            const vMag = Math.sqrt(vMagSq);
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
              if (napLat > 0 && vMag < 0.55) {
                const aNapX = napLat * GRAVITY * (1 - vMag / 0.55) * Math.abs(dirZ);
                b.x += 0.5 * aNapX * tRoll * tRoll;
                b.vx += aNapX * tRoll;
              }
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
        const speedSqNow = b.vx * b.vx + b.vz * b.vz;
        const spinSqNow = b.wx * b.wx + b.wy * b.wy + b.wz * b.wz;
        if (speedSqNow < LINEAR_REST_EPS * LINEAR_REST_EPS && spinSqNow < SPIN_REST_EPS * SPIN_REST_EPS) {
          b.vx = 0;
          b.vz = 0;
          b.wx = 0;
          b.wy = 0;
          b.wz = 0;
        }
      }

      // Integrate 3D orientation quaternion (skipped in headless rollouts since q does not affect mechanics)
      const wMag = headless ? 0 : Math.hypot(b.wx, b.wy, b.wz);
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
        this.settlePocketedBall(b, nearestPocket, speed, headless);
      }
    }

    // 3. 3D Spin-coupled ball-rail / jaw-facing collisions & pocket back-liner cup
    const hOffset = Math.max(0.05 * R, this.spec.cushionHeight - R);
    const rHoriz = Math.sqrt(Math.max(0.5 * R * R, R * R - hOffset * hOffset));

    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.active || b.pocketed) continue;
      if (this.isBallSleeping(b, R)) continue;
      if (
        b.y === R &&
        b.vy === 0 &&
        Math.abs(b.x) < innerSafeX &&
        Math.abs(b.z) < innerSafeZ
      ) {
        continue;
      }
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
            if (!headless && impactSpeed > 0.08) {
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
          const vnIn = -vn;
          if (contact.isJaw) {
            this.jawRattledBalls.add(b.id);
          }

          // Uncompressed tangent along rail face
          const t0x = -contact.nz;
          const t0z = contact.nx;
          const vtIn = b.vx * t0x + b.vz * t0z;

          // Compressed-nose Bank Shortening on straight rails (jaw hits retain exact jaw geometry)
          let effNx = contact.nx;
          let effNz = contact.nz;
          if (!contact.isJaw && vnIn > 1.1) {
            const rotSin = Math.min(0.125, 0.022 * Math.pow(Math.max(0, vnIn - 1.1), 1.12));
            const rotCos = Math.sqrt(1 - rotSin * rotSin);
            const sSign = vtIn >= 0 ? 1 : -1;
            const candNx = contact.nx * rotCos - sSign * t0x * rotSin;
            const candNz = contact.nz * rotCos - sSign * t0z * rotSin;
            if (b.vx * candNx + b.vz * candNz < -1e-6) {
              effNx = candNx;
              effNz = candNz;
            }
          }

          const vnEff = -(b.vx * effNx + b.vz * effNz);
          const baseE = contact.isJaw ? this.spec.eJaw : this.spec.eCushion;
          const eEff = contact.isJaw
            ? Math.min(0.93, baseE * (0.94 + 0.08 * Math.exp(-0.24 * vnIn)))
            : Math.min(0.9, baseE * Math.max(0.74, 1.02 - 0.028 * Math.max(0, vnEff - 1.5)));

          // Energy-passive normal impulse along effective compressed-pocket normal
          const jn = (1 + eEff) * vnEff;
          b.vx += jn * effNx;
          b.vz += jn * effNz;

          // Effective tangent unit vector t = effN x up = (-effNz, 0, effNx)
          const tx = -effNz;
          const tz = effNx;

          // Horizontal surface slip along t at cushion nose (running/reverse English coupling)
          const vt = b.vx * tx + b.vz * tz + b.wy * rHoriz;
          const muRail = contact.isJaw
            ? CUSHION_MU * 0.85
            : (this.spec.muCushion ?? CUSHION_MU);
          const maxJt = muRail * jn;
          const noSlipDenom = 1 + (2.5 * rHoriz * rHoriz) / (R * R);
          const jt = Math.max(-maxJt, Math.min(maxJt, -vt / noSlipDenom));

          b.vx += jt * tx;
          b.vz += jt * tz;
          b.wy += ((2.5 * rHoriz) / (R * R)) * jt;

          // Vertical surface slip at cushion nose: (w x r_c)_y = rHoriz * (wx * nz - wz * nx)
          const vNoseY = rHoriz * (b.wx * effNz - b.wz * effNx);
          const maxJy = muRail * 0.65 * jn;
          const jy = Math.max(-maxJy, Math.min(maxJy, -vNoseY / noSlipDenom));

          // Torque from normal impulse at +hOffset + vertical friction jy at -rHoriz*n
          const invI = 2.5 / (R * R);
          const torqueScalar = hOffset * jn * 0.35 + rHoriz * jy;
          b.wx += invI * torqueScalar * effNz;
          b.wz -= invI * torqueScalar * effNx;

          // Over-nose vertical cushion hop on hard straight-rail drives (vnIn > 2.35 m/s)
          if (!contact.isJaw && vnIn > 2.35) {
            const hopVy = Math.min(0.48, 0.065 * (vnIn - 2.35));
            if (hopVy > b.vy) b.vy = hopVy;
          }

          this.shotEvents.allCushionContacts.add(b.id);
          if (this.hasFirstContact) {
            this.shotEvents.cushionContactsAfterContact.add(b.id);
          }
          if (vnIn > 0.04) {
            this.railBounceCounts.set(b.id, (this.railBounceCounts.get(b.id) ?? 0) + 1);
            if (!headless) {
              this.shotEvents.impacts.push({
                type: contact.isJaw ? 'jaw' : 'cushion',
                time: this.simTime,
                ballA: b.id,
                pocketIndex: contact.pocketIndex >= 0 ? contact.pocketIndex : undefined,
                speed: vnIn,
                spinSlip: Math.abs(vt),
                x: b.x - contact.nx * R,
                z: b.z - contact.nz * R,
              });
            }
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
          this.settlePocketedBall(b, dropCheck, Math.hypot(b.vx, b.vz), headless);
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

    // 4. Symmetric Jacobi-accumulated ball-ball cluster solver (order-independent break symmetry + jt*ty hop)
    const minDist = 2 * R;
    const minDistSq = minDist * minDist;
    const { eBall, muBallBall } = this.spec;
    const nBalls = this.balls.length;
    this.ensureJacobiBuffers(nBalls);

    const dpx = this.jDpx;
    const dpy = this.jDpy;
    const dpz = this.jDpz;
    const dvx = this.jDvx;
    const dvy = this.jDvy;
    const dvz = this.jDvz;
    const dwx = this.jDwx;
    const dwy = this.jDwy;
    const dwz = this.jDwz;
    const deg = this.jDeg;

    const invInertia = 2.5 / (R * R);

    // Quick pre-scan: skip Jacobi buffer zeroing and 10-pass loop completely when zero pairs overlap
    let hasAnyOverlap = false;
    outerOverlap: for (let i = 0; i < nBalls; i++) {
      const a = this.balls[i];
      if (!a.active || a.pocketed || a.y < R * 0.35) continue;
      const aSleep = this.isBallSleeping(a, R);
      for (let j = i + 1; j < nBalls; j++) {
        const b = this.balls[j];
        if (!b.active || b.pocketed || b.y < R * 0.35) continue;
        if (aSleep && this.isBallSleeping(b, R)) continue;
        const dx = b.x - a.x;
        if (Math.abs(dx) >= minDist) continue;
        const dz = b.z - a.z;
        if (Math.abs(dz) >= minDist) continue;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < minDistSq && distSq > 1e-12) {
          hasAnyOverlap = true;
          break outerOverlap;
        }
      }
    }

    for (let iter = 0; hasAnyOverlap && iter < 10; iter++) {
      let anyCollision = false;
      let maxDeg = 0;
      for (let k = 0; k < nBalls; k++) {
        dpx[k] = dpy[k] = dpz[k] = 0;
        dvx[k] = dvy[k] = dvz[k] = 0;
        dwx[k] = dwy[k] = dwz[k] = 0;
        deg[k] = 0;
      }

      for (let i = 0; i < nBalls; i++) {
        const a = this.balls[i];
        if (!a.active || a.pocketed || a.y < R * 0.35) continue;
        const aSleep = this.isBallSleeping(a, R);

        for (let j = i + 1; j < nBalls; j++) {
          const b = this.balls[j];
          if (!b.active || b.pocketed || b.y < R * 0.35) continue;
          if (aSleep && this.isBallSleeping(b, R)) continue;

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

          const overlap = minDist - dist;
          const sep = overlap * 0.502;
          dpx[i] -= nx * sep;
          dpy[i] -= ny * sep;
          dpz[i] -= nz * sep;
          dpx[j] += nx * sep;
          dpy[j] += ny * sep;
          dpz[j] += nz * sep;

          // Track exact first cue-ball contact (ball ID and exact TOI ghost-ball position)
          if (!this.hasFirstContact) {
            if (a.id === 0 || a.kind === 'cue') {
              this.hasFirstContact = true;
              this.shotEvents.firstContactBallId = b.id;
              this.shotEvents.firstContactCuePos = { x: a.x - nx * sep, z: a.z - nz * sep };
              if (this.pendingDoubleHitImpulse) {
                dvx[i] += this.pendingDoubleHitImpulse.fx * this.pendingDoubleHitImpulse.speed * 0.32;
                dvz[i] += this.pendingDoubleHitImpulse.fz * this.pendingDoubleHitImpulse.speed * 0.32;
                this.pendingDoubleHitImpulse = null;
              }
            } else if (b.id === 0 || b.kind === 'cue') {
              this.hasFirstContact = true;
              this.shotEvents.firstContactBallId = a.id;
              this.shotEvents.firstContactCuePos = { x: b.x + nx * sep, z: b.z + nz * sep };
              if (this.pendingDoubleHitImpulse) {
                dvx[j] += this.pendingDoubleHitImpulse.fx * this.pendingDoubleHitImpulse.speed * 0.32;
                dvz[j] += this.pendingDoubleHitImpulse.fz * this.pendingDoubleHitImpulse.speed * 0.32;
                this.pendingDoubleHitImpulse = null;
              }
            }
          }

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const rvz = b.vz - a.vz;
          const vn = rvx * nx + rvy * ny + rvz * nz;

          if (vn >= 0) continue;

          deg[i]++;
          deg[j]++;
          if (deg[i] > maxDeg) maxDeg = deg[i];
          if (deg[j] > maxDeg) maxDeg = deg[j];

          const jn = -(1 + eBall) * vn * 0.5;
          let pairAvx = -jn * nx;
          let pairAvy = -jn * ny;
          let pairAvz = -jn * nz;
          let pairBvx = jn * nx;
          let pairBvy = jn * ny;
          let pairBvz = jn * nz;

          // Post-normal velocity for 3D surface slip evaluation (matches exact 2-sphere mechanics)
          const postAvx = a.vx + pairAvx;
          const postAvy = a.y <= R + 1e-5 && a.vy + pairAvy < 0 ? 0 : a.vy + pairAvy;
          const postAvz = a.vz + pairAvz;
          const postBvx = b.vx + pairBvx;
          const postBvy = b.y <= R + 1e-5 && b.vy + pairBvy < 0 ? 0 : b.vy + pairBvy;
          const postBvz = b.vz + pairBvz;

          const sumWx = a.wx + b.wx;
          const sumWy = a.wy + b.wy;
          const sumWz = a.wz + b.wz;

          const spinCx = R * (sumWy * nz - sumWz * ny);
          const spinCy = R * (sumWz * nx - sumWx * nz);
          const spinCz = R * (sumWx * ny - sumWy * nx);

          const relCx = postBvx - postAvx - spinCx;
          const relCy = postBvy - postAvy - spinCy;
          const relCz = postBvz - postAvz - spinCz;

          const relCn = relCx * nx + relCy * ny + relCz * nz;
          const tanX = relCx - relCn * nx;
          const tanY = relCy - relCn * ny;
          const tanZ = relCz - relCn * nz;
          const tanMag = Math.hypot(tanX, tanY, tanZ);

          if (tanMag > 1e-5) {
            const muDynamic = muBallBall * (0.45 + 1.3 * Math.exp(-0.85 * tanMag));
            const jt = Math.min(muDynamic * jn, tanMag / 7);
            const tx = tanX / tanMag;
            const ty = tanY / tanMag;
            const tz = tanZ / tanMag;

            pairAvx += jt * tx;
            pairAvz += jt * tz;
            pairBvx -= jt * tx;
            pairBvz -= jt * tz;

            // Vertical tangential hop impulse on power draw/follow impacts (deadband 0.06 m/s)
            if (Math.abs(jt * ty) > 0.06) {
              pairAvy += jt * ty;
              pairBvy -= jt * ty;
            }

            const dwScale = (2.5 * jt) / R;
            const pDwx = dwScale * (ny * tz - nz * ty);
            const pDwy = dwScale * (nz * tx - nx * tz);
            const pDwz = dwScale * (nx * ty - ny * tx);

            dwx[i] += pDwx;
            dwy[i] += pDwy;
            dwz[i] += pDwz;
            dwx[j] += pDwx;
            dwy[j] += pDwy;
            dwz[j] += pDwz;
          }

          dvx[i] += pairAvx;
          dvy[i] += pairAvy;
          dvz[i] += pairAvz;
          dvx[j] += pairBvx;
          dvy[j] += pairBvy;
          dvz[j] += pairBvz;

          if (!headless && iter === 0 && -vn > 0.03) {
            this.shotEvents.impacts.push({
              type: 'ball_ball',
              time: this.simTime,
              ballA: a.id,
              ballB: b.id,
              speed: -vn,
              spinSlip: tanMag,
              x: (a.x + b.x) * 0.5,
              z: (a.z + b.z) * 0.5,
            });
          }
        }
      }

      if (!anyCollision) break;

      // Measure pre-pass kinetic energy only when multi-ball cluster contacts occur (maxDeg > 1)
      let keBefore = 0;
      if (maxDeg > 1) {
        for (let k = 0; k < nBalls; k++) {
          const b = this.balls[k];
          if (!b.active || b.pocketed) continue;
          const vSq = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
          const wSq = b.wx * b.wx + b.wy * b.wy + b.wz * b.wz;
          keBefore += vSq + wSq / invInertia;
        }
      }

      for (let k = 0; k < nBalls; k++) {
        const b = this.balls[k];
        if (!b.active || b.pocketed) continue;
        if (dpx[k] !== 0 || dpy[k] !== 0 || dpz[k] !== 0) {
          const posScale = deg[k] > 1 ? 1 / deg[k] : 1;
          b.x += dpx[k] * posScale;
          b.y = Math.max(Math.min(R, b.y), b.y + dpy[k] * posScale);
          b.z += dpz[k] * posScale;
        }
        if (deg[k] > 0) {
          const w = deg[k] > 1 ? 1 / Math.sqrt(deg[k]) : 1;
          b.vx += dvx[k] * w;
          b.vy += dvy[k] * w;
          b.vz += dvz[k] * w;
          b.wx += dwx[k] * w;
          b.wy += dwy[k] * w;
          b.wz += dwz[k] * w;
          if (b.y <= R + 1e-5 && b.vy < 0) b.vy = 0;
        }
      }

      if (maxDeg > 1 && keBefore > 1e-9) {
        let keAfter = 0;
        for (let k = 0; k < nBalls; k++) {
          const b = this.balls[k];
          if (!b.active || b.pocketed) continue;
          const vSq = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
          const wSq = b.wx * b.wx + b.wy * b.wy + b.wz * b.wz;
          keAfter += vSq + wSq / invInertia;
        }
        const maxAllowedKe = keBefore * 0.992;
        if (keAfter > maxAllowedKe) {
          const damp = Math.sqrt(maxAllowedKe / keAfter);
          for (let k = 0; k < nBalls; k++) {
            if (deg[k] === 0) continue;
            const b = this.balls[k];
            b.vx *= damp;
            b.vy *= damp;
            b.vz *= damp;
            b.wx *= damp;
            b.wy *= damp;
            b.wz *= damp;
          }
        }
      }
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

  private settlePocketedBall(
    b: BallState,
    pocketIdx: number,
    speed: number,
    headless: boolean = false
  ): void {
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
    if (!headless) {
      this.shotEvents.impacts.push({
        type: 'pocket',
        time: this.simTime,
        ballA: b.id,
        pocketIndex: pocketIdx,
        speed,
        jawRattled: this.jawRattledBalls.has(b.id),
        x: p.dropX,
        z: p.dropZ,
      });
    }
  }

  public simulateUntilRest(
    maxSteps: number = 4800,
    dt: number = FIXED_DT,
    options?: StepOptions
  ): ShotEvents {
    for (let i = 0; i < maxSteps; i++) {
      this.step(dt, options);
      if (i > 4 && this.isAtRest()) break;
    }
    return this.shotEvents;
  }
}
