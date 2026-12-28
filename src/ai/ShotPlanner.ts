import type { AIDifficulty, BallState, CueStrike, GameMode, TableSpec } from '../types/game';
import { FIXED_DT, PhysicsWorld } from '../physics/PhysicsWorld';
import { isSweptPathClear } from '../rules/RuleEngine';
import { getAIPersona } from './aiPersonas';

export interface PlannedShot {
  strike: CueStrike;
  targetBallId: number | null;
  targetPocketIndex: number | null;
  nominatedColorNumber: number | null;
  score: number;
  kind: 'break' | 'pot' | 'bank' | 'kick' | 'safety';
}

interface CandidateShot {
  strike: CueStrike;
  targetBallId: number;
  targetPocketIndex: number | null;
  nominatedColorNumber: number | null;
  heuristic: number;
  kind: 'pot' | 'bank' | 'kick' | 'safety';
}

export interface TierConfig {
  sigmaDeg: number;
  sigmaPct: number;
  spinPresets: Array<{ tipX: number; tipY: number }>;
  allowBanks: boolean;
  allowKicks: boolean;
  allowSafety: boolean;
  leaveDepth: number; // 0 = greedy, 1 = 1-ball leave, 2 = 2-ball leave
  maxRollouts: number;
}

export const AI_TIER_CONFIG: Record<AIDifficulty, TierConfig> = {
  novice: {
    sigmaDeg: 1.6,
    sigmaPct: 0.14,
    spinPresets: [{ tipX: 0, tipY: 0 }],
    allowBanks: false,
    allowKicks: false,
    allowSafety: false,
    leaveDepth: 0,
    maxRollouts: 16,
  },
  club: {
    sigmaDeg: 0.75,
    sigmaPct: 0.08,
    spinPresets: [
      { tipX: 0, tipY: 0 },
      { tipX: 0, tipY: 0.35 },
      { tipX: 0, tipY: -0.35 },
    ],
    allowBanks: true,
    allowKicks: false,
    allowSafety: true,
    leaveDepth: 0,
    maxRollouts: 32,
  },
  pro: {
    sigmaDeg: 0.32,
    sigmaPct: 0.04,
    spinPresets: [
      { tipX: 0, tipY: 0 },
      { tipX: 0, tipY: 0.45 },
      { tipX: 0, tipY: -0.45 },
      { tipX: 0.3, tipY: 0 },
      { tipX: -0.3, tipY: 0 },
    ],
    allowBanks: true,
    allowKicks: true,
    allowSafety: true,
    leaveDepth: 1,
    maxRollouts: 38,
  },
  master: {
    sigmaDeg: 0.1,
    sigmaPct: 0.018,
    spinPresets: [
      { tipX: 0, tipY: 0 },
      { tipX: 0, tipY: 0.5 },
      { tipX: 0, tipY: -0.5 },
      { tipX: 0.38, tipY: 0.18 },
      { tipX: -0.38, tipY: 0.18 },
    ],
    allowBanks: true,
    allowKicks: true,
    allowSafety: true,
    leaveDepth: 2,
    maxRollouts: 44,
  },
};

const AI_ROLLOUT_DT = FIXED_DT;
const AI_MAX_STEPS = 2600;

function computeAimTargetPoint(spec: TableSpec, pocketIndex: number): { x: number; z: number } {
  const p = spec.pockets[pocketIndex];
  // Aim just inside the pocket mouth toward the drop center so cut shots clear the jaw
  return {
    x: p.x * 0.45 + p.dropX * 0.55,
    z: p.z * 0.45 + p.dropZ * 0.55,
  };
}

function estimateLeaveQuality(
  ballsAfter: BallState[],
  remainingTargetIds: number[],
  spec: TableSpec
): number {
  const cue = ballsAfter.find((b) => b.id === 0);
  if (!cue || !cue.active || cue.pocketed) return -100;

  let bestLeave = 0;
  const R = spec.ballRadius;

  for (const tid of remainingTargetIds) {
    const t = ballsAfter.find((b) => b.id === tid);
    if (!t || !t.active || t.pocketed) continue;

    for (let pi = 0; pi < spec.pockets.length; pi++) {
      const aimP = computeAimTargetPoint(spec, pi);
      const px = aimP.x - t.x;
      const pz = aimP.z - t.z;
      const pDist = Math.hypot(px, pz);
      if (pDist < 1e-4) continue;
      const pux = px / pDist;
      const puz = pz / pDist;

      const gx = t.x - pux * (2 * R);
      const gz = t.z - puz * (2 * R);
      const cx = gx - cue.x;
      const cz = gz - cue.z;
      const cDist = Math.hypot(cx, cz);
      if (cDist < 1e-4) continue;
      const cux = cx / cDist;
      const cuz = cz / cDist;

      const cosCut = cux * pux + cuz * puz;
      if (cosCut < 0.35) continue;

      const exclude = new Set<number>([0, t.id]);
      if (!isSweptPathClear(cue.x, cue.z, gx, gz, ballsAfter, R, exclude)) continue;
      if (!isSweptPathClear(t.x, t.z, aimP.x, aimP.z, ballsAfter, R, exclude)) continue;

      const score = cosCut * 25 - (cDist + pDist) * 3.5;
      if (score > bestLeave) bestLeave = score;
    }
  }
  return bestLeave;
}

export class ShotSearchJob {
  private readonly world: PhysicsWorld;
  private readonly scratchSim: PhysicsWorld;
  private readonly mode: GameMode;
  private readonly difficulty: AIDifficulty;
  private readonly legalTargetIds: number[];
  private readonly candidates: CandidateShot[];
  private readonly maxRollouts: number;

  private evaluated = 0;
  private bestShot: PlannedShot | null = null;
  public done = false;

  constructor(
    world: PhysicsWorld,
    mode: GameMode,
    difficulty: AIDifficulty,
    legalTargetIds: number[],
    isBreakShot: boolean
  ) {
    this.world = world;
    this.scratchSim = new PhysicsWorld(world.spec, world.geometry);
    this.mode = mode;
    this.difficulty = difficulty;
    this.legalTargetIds = legalTargetIds;
    const cfg = AI_TIER_CONFIG[difficulty];
    this.maxRollouts = cfg.maxRollouts;

    if (isBreakShot) {
      this.bestShot = this.buildBreakShot();
      this.candidates = [];
      this.done = true;
      return;
    }

    this.candidates = this.generateCandidates();
    if (this.candidates.length === 0) {
      this.bestShot = this.buildEmergencyHit();
      this.done = true;
    }
  }

  private buildBreakShot(): PlannedShot {
    const cue = this.world.getCueBall();
    const spec = this.world.spec;
    if (!cue) {
      return {
        strike: { yaw: 0, elevationDeg: 3, speed: 6.5, tipX: 0, tipY: 0 },
        targetBallId: null,
        targetPocketIndex: null,
        nominatedColorNumber: null,
        score: 1,
        kind: 'break',
      };
    }

    const sideSign = cue.z >= 0 ? 1 : -1;

    if (this.mode === 'snooker') {
      // Classic snooker safety break: thin graze on outer corner red, sending cue ball back to baulk
      const reds = this.world.balls.filter((b) => b.active && !b.pocketed && b.kind === 'red');
      const edgeRed =
        reds.length > 0
          ? reds.reduce((acc, b) => (sideSign > 0 ? (b.z > acc.z ? b : acc) : b.z < acc.z ? b : acc), reds[0])
          : undefined;
      const aimX = edgeRed ? edgeRed.x + spec.ballRadius * 0.38 : spec.footSpotX + 0.25;
      const aimZ = edgeRed ? edgeRed.z + sideSign * spec.ballRadius * 1.18 : sideSign * 0.14;
      const breakSpeed =
        this.difficulty === 'master' ? 3.16 : this.difficulty === 'pro' ? 3.1 : 3.22;
      return {
        strike: {
          yaw: Math.atan2(aimZ - cue.z, aimX - cue.x),
          elevationDeg: 3,
          speed: breakSpeed,
          tipX: sideSign * 0.24,
          tipY: 0.12,
          cueType: 'play_cue',
        },
        targetBallId: edgeRed?.id ?? null,
        targetPocketIndex: null,
        nominatedColorNumber: null,
        score: 10,
        kind: 'break',
      };
    }

    // Persona-differentiated Pool breaks under symmetric Jacobi rack physics
    const apex = this.world.balls.find((b) => b.id === 1 && b.active && !b.pocketed);
    const tx = apex ? apex.x : spec.footSpotX;
    let tz = apex ? apex.z : 0;
    let speed = 8.4;
    let tipX = 0;
    let tipY = 0.08;

    if (this.difficulty === 'novice') {
      tz += sideSign * spec.ballRadius * 0.12;
      speed = 7.2;
      tipX = 0;
      tipY = 0.05;
    } else if (this.difficulty === 'club') {
      tz += sideSign * spec.ballRadius * 0.18;
      speed = 8.3;
      tipX = -sideSign * 0.08;
      tipY = 0.12;
    } else if (this.mode === 'nineBall') {
      // WPA side-rail Cut Break: drive wing ball toward corner while parking cue ball mid-table
      tz -= sideSign * spec.ballRadius * 0.22;
      speed = this.difficulty === 'master' ? 9.05 : 8.75;
      tipX = sideSign * 0.12;
      tipY = -0.14;
    } else {
      // Pro/Master Chinese 8-Ball controlled off-axis stun-draw power break
      tz -= sideSign * spec.ballRadius * 0.16;
      speed = this.difficulty === 'master' ? 8.95 : 8.65;
      tipX = sideSign * 0.08;
      tipY = -0.18;
    }

    return {
      strike: {
        yaw: Math.atan2(tz - cue.z, tx - cue.x),
        elevationDeg: 3.5,
        speed,
        tipX,
        tipY,
        cueType: 'break_cue',
      },
      targetBallId: apex?.id ?? null,
      targetPocketIndex: null,
      nominatedColorNumber: null,
      score: 10,
      kind: 'break',
    };
  }

  private generateCandidates(): CandidateShot[] {
    const cue = this.world.getCueBall();
    if (!cue || !cue.active || cue.pocketed) return [];

    const spec = this.world.spec;
    const R = spec.ballRadius;
    const cfg = AI_TIER_CONFIG[this.difficulty];
    const legalSet = new Set(this.legalTargetIds);
    const targets = this.world.balls.filter(
      (b) => b.active && !b.pocketed && legalSet.has(b.id)
    );
    const candidates: CandidateShot[] = [];

    // 1. Direct ghost-ball pot candidates
    for (const target of targets) {
      for (let pi = 0; pi < spec.pockets.length; pi++) {
        const aimP = computeAimTargetPoint(spec, pi);
        const px = aimP.x - target.x;
        const pz = aimP.z - target.z;
        const pDist = Math.hypot(px, pz);
        if (pDist < 1e-4) continue;

        const pux = px / pDist;
        const puz = pz / pDist;

        // Ghost ball position directly behind target along pocket line
        const gx = target.x - pux * (2 * R);
        const gz = target.z - puz * (2 * R);

        const cx = gx - cue.x;
        const cz = gz - cue.z;
        const cDist = Math.hypot(cx, cz);
        if (cDist < 1e-4) continue;

        const cux = cx / cDist;
        const cuz = cz / cDist;

        const cosCut = cux * pux + cuz * puz;
        if (cosCut < 0.24) continue; // > 76 deg cut is unrealistic

        const exclude = new Set<number>([cue.id, target.id]);
        if (!isSweptPathClear(cue.x, cue.z, gx, gz, this.world.balls, R, exclude)) continue;
        if (!isSweptPathClear(target.x, target.z, aimP.x, aimP.z, this.world.balls, R, exclude)) continue;

        const yaw = Math.atan2(cz, cx);
        // Estimate required strike speed based on cut angle and total travel distance
        const baseSpeed = Math.max(
          1.35,
          Math.min(5.6, (1.1 + cDist * 0.85 + pDist * 1.15) / Math.max(0.32, cosCut))
        );

        const valueBonus = this.mode === 'snooker' ? target.points * 2.2 : 0;
        const heuristic = cosCut * 50 - (cDist + pDist) * 7 + valueBonus;

        // Add primary speed + spin variants for higher tiers
        const speeds = cfg.leaveDepth >= 1 ? [baseSpeed, Math.min(6.2, baseSpeed * 1.24)] : [baseSpeed];
        const spins = cfg.spinPresets.slice(0, cfg.leaveDepth >= 2 ? 3 : cfg.leaveDepth === 1 ? 2 : 1);

        const napLat = spec.napLateralCoeff ?? 0;
        const compensateNap =
          this.mode === 'snooker' &&
          napLat > 0 &&
          (this.difficulty === 'pro' || this.difficulty === 'master');

        for (const sp of speeds) {
          const napYawOffset =
            compensateNap && sp < 1.6 ? -napLat * 0.42 * Math.sin(yaw) : 0;
          for (const spin of spins) {
            candidates.push({
              strike: {
                yaw: yaw + napYawOffset,
                elevationDeg: 3,
                speed: sp,
                tipX: spin.tipX,
                tipY: spin.tipY,
              },
              targetBallId: target.id,
              targetPocketIndex: pi,
              nominatedColorNumber:
                this.mode === 'snooker' && target.number >= 2 ? target.number : null,
              heuristic: heuristic - Math.abs(spin.tipX) * 2,
              kind: 'pot',
            });
          }
        }
      }
    }

    const rails: Array<{ axis: 'x' | 'z'; coord: number }> = [
      { axis: 'z', coord: -spec.halfW + R },
      { axis: 'z', coord: spec.halfW - R },
      { axis: 'x', coord: -spec.halfL + R },
      { axis: 'x', coord: spec.halfL - R },
    ];
    const fanOffsets =
      this.difficulty === 'pro' || this.difficulty === 'master'
        ? [0, 0.038, -0.038]
        : [0, 0.038];

    // 2. One-rail Bank Pot candidates (Shortening-aware mirror targets + 3-ray fan)
    if (cfg.allowBanks) {
      for (const target of targets.slice(0, 6)) {
        for (let pi = 0; pi < spec.pockets.length; pi++) {
          const aimP = computeAimTargetPoint(spec, pi);
          for (const rail of rails) {
            // Skip banking toward a rail on the same side as the destination pocket
            if (rail.axis === 'z' && Math.sign(rail.coord) === Math.sign(aimP.z)) continue;
            if (rail.axis === 'x' && Math.sign(rail.coord) === Math.sign(aimP.x) && Math.abs(aimP.x) > 0.2) {
              continue;
            }

            let mx = rail.axis === 'x' ? 2 * rail.coord - aimP.x : aimP.x;
            let mz = rail.axis === 'z' ? 2 * rail.coord - aimP.z : aimP.z;

            // Pre-shift mirror point along rail by Bank Shortening factor so firm banks aim slightly wider
            const rawDist = Math.hypot(mx - target.x, mz - target.z);
            if (rawDist < 0.25) continue;
            const estSpeed = Math.max(2.2, Math.min(5.2, 1.5 + rawDist * 0.95));
            const estVn = estSpeed * 0.65;
            const shortenFactor = Math.max(0.84, 1 - 0.045 * Math.max(0, estVn - 1.3));
            if (rail.axis === 'z') {
              mx = target.x + (mx - target.x) * shortenFactor;
            } else {
              mz = target.z + (mz - target.z) * shortenFactor;
            }

            const obDx = mx - target.x;
            const obDz = mz - target.z;
            const obDist = Math.hypot(obDx, obDz);
            if (obDist < 0.2) continue;

            const tBounce =
              rail.axis === 'x'
                ? (rail.coord - target.x) / (obDx || 1e-6)
                : (rail.coord - target.z) / (obDz || 1e-6);
            if (tBounce <= 0.08 || tBounce >= 0.92) continue;

            const bx = target.x + obDx * tBounce;
            const bz = target.z + obDz * tBounce;
            if (Math.abs(bx) > spec.halfL - 0.14 && Math.abs(bz) > spec.halfW - 0.14) continue;
            if (Math.abs(bx) < 0.12 && Math.abs(bz) > spec.halfW - 0.08) continue;

            const pux = obDx / obDist;
            const puz = obDz / obDist;
            const gx = target.x - pux * (2 * R);
            const gz = target.z - puz * (2 * R);
            const cx = gx - cue.x;
            const cz = gz - cue.z;
            const cDist = Math.hypot(cx, cz);
            if (cDist < 1e-4) continue;

            const cosCut = (cx / cDist) * pux + (cz / cDist) * puz;
            if (cosCut < 0.35) continue;

            const exclude = new Set<number>([cue.id, target.id]);
            if (!isSweptPathClear(cue.x, cue.z, gx, gz, this.world.balls, R, exclude)) continue;
            if (!isSweptPathClear(target.x, target.z, bx, bz, this.world.balls, R, exclude)) continue;
            if (!isSweptPathClear(bx, bz, aimP.x, aimP.z, this.world.balls, R, exclude)) continue;

            const baseYaw = Math.atan2(cz, cx);
            const bankSpeed = Math.max(
              2.2,
              Math.min(5.4, (1.45 + cDist * 0.8 + obDist * 0.95) / Math.max(0.4, cosCut))
            );
            const bankHeuristic = cosCut * 28 - (cDist + obDist) * 5.2;

            for (const dYaw of fanOffsets) {
              candidates.push({
                strike: {
                  yaw: baseYaw + dYaw * 0.45,
                  elevationDeg: 3,
                  speed: bankSpeed,
                  tipX: 0,
                  tipY: 0,
                },
                targetBallId: target.id,
                targetPocketIndex: pi,
                nominatedColorNumber:
                  this.mode === 'snooker' && target.number >= 2 ? target.number : null,
                heuristic: bankHeuristic - Math.abs(dYaw) * 20,
                kind: 'bank',
              });
            }
          }
        }
      }
    }

    // 3. One-rail kick shots with 3-ray angular fan (handles 1.38R Snooker L-block & Bank Shortening)
    if (cfg.allowKicks || candidates.length === 0) {
      for (const target of targets.slice(0, 6)) {
        for (const rail of rails) {
          const rx = rail.axis === 'x' ? 2 * rail.coord - target.x : target.x;
          const rz = rail.axis === 'z' ? 2 * rail.coord - target.z : target.z;
          const dx = rx - cue.x;
          const dz = rz - cue.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.15) continue;

          // Compute bounce point on rail
          const t =
            rail.axis === 'x'
              ? (rail.coord - cue.x) / (dx || 1e-6)
              : (rail.coord - cue.z) / (dz || 1e-6);
          if (t <= 0.05 || t >= 0.95) continue;
          const bx = cue.x + dx * t;
          const bz = cue.z + dz * t;

          // Ensure bounce point isn't inside a pocket mouth
          if (Math.abs(bx) > spec.halfL - 0.14 && Math.abs(bz) > spec.halfW - 0.14) continue;
          if (Math.abs(bx) < 0.12 && Math.abs(bz) > spec.halfW - 0.08) continue;

          const exclude = new Set<number>([cue.id, target.id]);
          if (!isSweptPathClear(cue.x, cue.z, bx, bz, this.world.balls, R, exclude)) continue;
          if (!isSweptPathClear(bx, bz, target.x, target.z, this.world.balls, R, exclude)) continue;

          const baseYaw = Math.atan2(dz, dx);
          const kickSpeed = Math.max(1.8, Math.min(4.8, 1.4 + dist * 0.9));
          for (const dYaw of fanOffsets) {
            candidates.push({
              strike: {
                yaw: baseYaw + dYaw,
                elevationDeg: 3,
                speed: kickSpeed,
                tipX: 0,
                tipY: 0.1,
              },
              targetBallId: target.id,
              targetPocketIndex: null,
              nominatedColorNumber:
                this.mode === 'snooker' && target.number >= 2 ? target.number : null,
              heuristic: 8 - dist * 2 - Math.abs(dYaw) * 12,
              kind: 'kick',
            });
          }
        }
      }
    }

    // 4. Direct safety contact shots (with Snooker slow-roll Cloth Nap pre-offset for Pro/Master)
    if (cfg.allowSafety || candidates.length === 0) {
      const napLat = spec.napLateralCoeff ?? 0;
      const compensateNap =
        this.mode === 'snooker' &&
        napLat > 0 &&
        (this.difficulty === 'pro' || this.difficulty === 'master');

      for (const target of targets.slice(0, 6)) {
        const dx = target.x - cue.x;
        const dz = target.z - cue.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1e-4) continue;
        const exclude = new Set<number>([cue.id, target.id]);
        if (!isSweptPathClear(cue.x, cue.z, target.x, target.z, this.world.balls, R, exclude)) {
          continue;
        }
        const baseYaw = Math.atan2(dz, dx);
        const safetySpeed = Math.max(1.5, Math.min(3.4, 1.3 + dist * 0.75));
        const napYawOffset =
          compensateNap && safetySpeed < 1.6 ? -napLat * 0.42 * Math.sin(baseYaw) : 0;
        for (const offset of [0, 0.06, -0.06]) {
          candidates.push({
            strike: {
              yaw: baseYaw + offset + napYawOffset,
              elevationDeg: 3,
              speed: safetySpeed,
              tipX: 0,
              tipY: -0.1,
            },
            targetBallId: target.id,
            targetPocketIndex: null,
            nominatedColorNumber:
              this.mode === 'snooker' && target.number >= 2 ? target.number : null,
            heuristic: 4 - dist * 1.5,
            kind: 'safety',
          });
        }
      }
    }

    candidates.sort((a, b) => b.heuristic - a.heuristic);
    return candidates.slice(0, this.maxRollouts);
  }

  private buildEmergencyHit(): PlannedShot {
    const cue = this.world.getCueBall();
    const legalSet = new Set(this.legalTargetIds);
    const target = this.world.balls.find((b) => b.active && !b.pocketed && legalSet.has(b.id));
    const yaw =
      cue && target ? Math.atan2(target.z - cue.z, target.x - cue.x) : 0;
    return {
      strike: {
        yaw,
        elevationDeg: 4,
        speed: 3.0,
        tipX: 0,
        tipY: 0,
      },
      targetBallId: target?.id ?? null,
      targetPocketIndex: null,
      nominatedColorNumber:
        this.mode === 'snooker' && target && target.number >= 2 ? target.number : null,
      score: -50,
      kind: 'safety',
    };
  }

  private evaluateCandidate(cand: CandidateShot): PlannedShot {
    const sim = this.scratchSim;
    sim.copyStateFrom(this.world);
    sim.applyCueStrike(0, cand.strike);
    const events = sim.simulateUntilRest(AI_MAX_STEPS, AI_ROLLOUT_DT, { headless: true });
    const cfg = AI_TIER_CONFIG[this.difficulty];
    const legalSet = new Set(this.legalTargetIds);

    let score = 0;

    // Check basic legality
    const scratched = events.cueBallScratched || events.jumpedOffTable.includes(0);
    const hitLegalFirst =
      events.firstContactBallId !== null && legalSet.has(events.firstContactBallId);
    const pottedTarget = events.pottedBalls.find((p) => p.ballId === cand.targetBallId);
    const pottedAnyLegal = events.pottedBalls.some((p) => legalSet.has(p.ballId));
    const pottedWrong = events.pottedBalls.some((p) => {
      if (this.mode === 'nineBall') return false; // Other balls potted legally are fine in 9-ball
      return !legalSet.has(p.ballId);
    });
    const earlyEight =
      this.mode === 'chinese8' &&
      !legalSet.has(8) &&
      events.pottedBalls.some((p) => p.ballId === 8);
    const railAfterContact = events.cushionContactsAfterContact.size > 0;

    if (scratched) score -= 220;
    if (earlyEight) score -= 500;
    if (!hitLegalFirst) score -= 180;
    if (pottedWrong) score -= 140;

    if (
      this.mode !== 'snooker' &&
      events.pottedBalls.length === 0 &&
      !railAfterContact
    ) {
      score -= 130;
    }

    if (pottedTarget && !scratched && hitLegalFirst && !earlyEight) {
      const rightPocket =
        cand.targetPocketIndex === null || pottedTarget.pocketIndex === cand.targetPocketIndex;
      if (rightPocket) {
        score += 120 + (this.mode === 'snooker' ? (cand.nominatedColorNumber ?? 1) * 5 : 15);
      } else if (this.mode === 'chinese8' && cand.targetBallId === 8) {
        score -= 400; // Wrong pocket on 8-ball loses frame
      } else {
        score += 90;
      }

      // Position / leave evaluation for Pro & Master
      if (cfg.leaveDepth >= 1) {
        const nextTargets = this.legalTargetIds.filter((id) => id !== cand.targetBallId);
        const leaveScore = estimateLeaveQuality(sim.balls, nextTargets, sim.spec);
        score += leaveScore * (cfg.leaveDepth >= 2 ? 1.15 : 0.7);
      }
    } else if (pottedAnyLegal && !scratched && hitLegalFirst && !earlyEight && !pottedWrong) {
      score += 85;
    } else if (hitLegalFirst && !scratched && !earlyEight) {
      // Persona-calibrated safety evaluation: Pro/Master reward tight safeties more strongly
      const persona = getAIPersona(this.difficulty);
      const cueAfter = sim.getCueBall();
      if (cueAfter && cueAfter.active) {
        const distFromPack = Math.abs(cueAfter.x - sim.spec.footSpotX);
        const baseSafety = 15 + distFromPack * 8 + (railAfterContact ? 10 : 0);
        score += baseSafety * (0.7 + persona.safetyPropensity * 1.15);
      }
    }
    // Small preference for lower-effort straight shots when scores tie
    score += cand.heuristic * 0.12;

    return {
      strike: cand.strike,
      targetBallId: cand.targetBallId,
      targetPocketIndex: cand.targetPocketIndex,
      nominatedColorNumber: cand.nominatedColorNumber,
      score,
      kind: cand.kind,
    };
  }

  /**
   * Run candidate rollouts within a millisecond frame budget so rendering stays 120Hz smooth.
   */
  public stepBudgetMs(budgetMs: number = 2): boolean {
    if (this.done) return true;
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

    while (this.evaluated < this.candidates.length) {
      const cand = this.candidates[this.evaluated++];
      const result = this.evaluateCandidate(cand);
      if (!this.bestShot || result.score > this.bestShot.score) {
        this.bestShot = result;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - start >= budgetMs) {
        break;
      }
    }

    if (this.evaluated >= this.candidates.length) {
      this.done = true;
      if (!this.bestShot) {
        this.bestShot = this.buildEmergencyHit();
      }
    }
    return this.done;
  }

  public getResult(): PlannedShot {
    while (!this.done) {
      this.stepBudgetMs(1000);
    }
    return this.bestShot ?? this.buildEmergencyHit();
  }
}

export class ShotPlanner {
  public startSearch(
    world: PhysicsWorld,
    mode: GameMode,
    difficulty: AIDifficulty,
    legalTargetIds: number[],
    isBreakShot: boolean
  ): ShotSearchJob {
    return new ShotSearchJob(world, mode, difficulty, legalTargetIds, isBreakShot);
  }

  public planShotSync(
    world: PhysicsWorld,
    mode: GameMode,
    difficulty: AIDifficulty,
    legalTargetIds: number[],
    isBreakShot: boolean = false
  ): PlannedShot {
    const job = this.startSearch(world, mode, difficulty, legalTargetIds, isBreakShot);
    return job.getResult();
  }
}
