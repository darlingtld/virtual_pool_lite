import type {
  AIDifficulty,
  AIPace,
  BallState,
  CueStrike,
  GameMode,
  PendingDecision,
  TableSpec,
} from '../types/game';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { isCueInsideBounds, isSweptPathClear } from '../rules/RuleEngine';
import { getAIThinkDurationSec } from './aiPersonas';
import { AI_TIER_CONFIG, ShotPlanner, type PlannedShot, type ShotSearchJob } from './ShotPlanner';
function gaussianRandom(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export interface AIAnimationState {
  yaw: number;
  elevationDeg: number;
  tipX: number;
  tipY: number;
  pullback: number; // meters, visual cue pullback
  readyToStrike: boolean;
  finalStrike: CueStrike | null;
  targetPocketIndex: number | null;
  nominatedColorNumber: number | null;
}

export class AIPlayer {
  private readonly planner = new ShotPlanner();
  private searchJob: ShotSearchJob | null = null;
  private plannedShot: PlannedShot | null = null;
  private noisyStrike: CueStrike | null = null;

  private startYaw = 0;
  private elapsed = 0;
  private totalDuration = 1.8;

  public beginTurn(
    world: PhysicsWorld,
    mode: GameMode,
    difficulty: AIDifficulty,
    legalTargetIds: number[],
    isBreakShot: boolean,
    currentYaw: number,
    pace: AIPace = 'normal'
  ): void {
    this.startYaw = currentYaw;
    this.elapsed = 0;
    const baseDur = getAIThinkDurationSec(pace);
    this.totalDuration = baseDur + Math.random() * (pace === 'fast' ? 0.2 : 0.65);
    this.plannedShot = null;
    this.noisyStrike = null;
    this.searchJob = this.planner.startSearch(
      world,
      mode,
      difficulty,
      legalTargetIds,
      isBreakShot
    );
  }

  public update(dt: number, difficulty: AIDifficulty): AIAnimationState {
    this.elapsed += dt;

    if (this.searchJob && !this.searchJob.done) {
      this.searchJob.stepBudgetMs(2);
    }

    if (this.searchJob && this.searchJob.done && !this.plannedShot) {
      this.plannedShot = this.searchJob.getResult();
      this.noisyStrike = this.applyHumanNoise(this.plannedShot.strike, difficulty);
    }

    if (!this.noisyStrike || !this.plannedShot) {
      // Still searching: subtle breathing/scanning cue motion
      return {
        yaw: this.startYaw + Math.sin(this.elapsed * 2.2) * 0.04,
        elevationDeg: 4,
        tipX: 0,
        tipY: 0,
        pullback: 0.02,
        readyToStrike: false,
        finalStrike: null,
        targetPocketIndex: null,
        nominatedColorNumber: null,
      };
    }

    const targetYaw = this.noisyStrike.yaw;
    // Shortest angular delta
    let dYaw = targetYaw - this.startYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;

    const aimPhaseEnd = this.totalDuration * 0.45;
    const featherPhaseEnd = this.totalDuration * 0.82;
    const pullbackPhaseEnd = this.totalDuration * 0.94;

    let yaw = targetYaw;
    let pullback = 0.02;

    if (this.elapsed < aimPhaseEnd) {
      const t = this.elapsed / aimPhaseEnd;
      const smooth = 1 - Math.pow(1 - t, 3);
      yaw = this.startYaw + dYaw * smooth;
      pullback = 0.03;
    } else if (this.elapsed < featherPhaseEnd) {
      // Two gentle practice feathering strokes
      const t = (this.elapsed - aimPhaseEnd) / (featherPhaseEnd - aimPhaseEnd);
      pullback = 0.025 + Math.abs(Math.sin(t * Math.PI * 2)) * 0.095;
    } else if (this.elapsed < pullbackPhaseEnd) {
      // Final backswing proportional to shot speed
      const t = (this.elapsed - featherPhaseEnd) / (pullbackPhaseEnd - featherPhaseEnd);
      const maxBack = Math.min(0.32, 0.08 + this.noisyStrike.speed * 0.025);
      pullback = 0.02 + maxBack * t;
    } else {
      // Forward follow-through
      const t = Math.min(1, (this.elapsed - pullbackPhaseEnd) / Math.max(0.05, this.totalDuration - pullbackPhaseEnd));
      const maxBack = Math.min(0.32, 0.08 + this.noisyStrike.speed * 0.025);
      pullback = maxBack * (1 - t * 1.25);
    }

    const ready = this.elapsed >= this.totalDuration;
    return {
      yaw,
      elevationDeg: this.noisyStrike.elevationDeg,
      tipX: this.noisyStrike.tipX,
      tipY: this.noisyStrike.tipY,
      pullback,
      readyToStrike: ready,
      finalStrike: ready ? this.noisyStrike : null,
      targetPocketIndex: this.plannedShot.targetPocketIndex,
      nominatedColorNumber: this.plannedShot.nominatedColorNumber,
    };
  }

  public applyHumanNoise(strike: CueStrike, difficulty: AIDifficulty): CueStrike {
    const cfg = AI_TIER_CONFIG[difficulty];
    const yawNoise = (gaussianRandom() * cfg.sigmaDeg * Math.PI) / 180;
    const speedMult = Math.max(0.55, 1 + gaussianRandom() * cfg.sigmaPct);
    return {
      ...strike,
      yaw: strike.yaw + yawNoise,
      elevationDeg: strike.elevationDeg,
      speed: Math.max(0.3, Math.min(11.0, strike.speed * speedMult)),
      tipX: strike.tipX,
      tipY: strike.tipY,
    };
  }

  /**
   * Choose an optimal Ball-in-Hand or Opening-Break placement for the AI.
   */
  public chooseCuePlacement(
    balls: BallState[],
    spec: TableSpec,
    zone: 'behind_head_string' | 'd_zone' | 'anywhere',
    legalTargetIds: number[],
    options?: { isBreakShot?: boolean; difficulty?: AIDifficulty }
  ): { x: number; z: number } {
    const R = spec.ballRadius;
    const isBreak = Boolean(options?.isBreakShot);
    const diff = options?.difficulty ?? 'club';
    const sideSign = Math.random() >= 0.5 ? 1 : -1;

    if (zone === 'd_zone') {
      const candidates = isBreak
        ? [
            { x: spec.headStringX - 0.02, z: sideSign * 0.24 },
            { x: spec.headStringX - 0.04, z: -sideSign * 0.24 },
            { x: spec.headStringX - 0.12, z: sideSign * 0.16 },
            { x: spec.headStringX - 0.14, z: 0 },
          ]
        : [
            { x: spec.headStringX - 0.14, z: 0.14 },
            { x: spec.headStringX - 0.14, z: -0.14 },
            { x: spec.headStringX - 0.16, z: 0 },
            { x: spec.headStringX - 0.08, z: 0.2 },
          ];
      for (const c of candidates) {
        if (isCueInsideBounds(c.x, c.z, balls, spec, zone)) return c;
      }
      return { x: spec.headStringX - 0.1, z: 0 };
    }

    if (zone === 'behind_head_string') {
      let preferredZ = 0;
      if (isBreak) {
        if (diff === 'novice') {
          preferredZ = sideSign * 0.03;
        } else if (diff === 'club') {
          preferredZ = sideSign * 0.12;
        } else if (spec.mode === 'nineBall') {
          preferredZ = sideSign * 0.21;
        } else {
          preferredZ = sideSign * 0.15;
        }
      }
      const candidates = isBreak
        ? [
            { x: spec.headStringX - 0.08, z: preferredZ },
            { x: spec.headStringX - 0.08, z: -preferredZ },
            { x: spec.headStringX - 0.12, z: sideSign * 0.14 },
            { x: spec.headStringX - 0.1, z: 0 },
          ]
        : [
            { x: spec.headStringX - 0.1, z: 0 },
            { x: spec.headStringX - 0.12, z: 0.18 },
            { x: spec.headStringX - 0.12, z: -0.18 },
          ];
      for (const c of candidates) {
        if (isCueInsideBounds(c.x, c.z, balls, spec, zone)) return c;
      }
      return { x: spec.headStringX - 0.15, z: 0 };
    }

    // Full-table Ball-in-Hand: align behind easiest legal target straight into a pocket
    const legalSet = new Set(legalTargetIds);
    const targets = balls.filter((b) => b.active && !b.pocketed && legalSet.has(b.id));

    for (const target of targets) {
      for (const pocket of spec.pockets) {
        const px = pocket.dropX - target.x;
        const pz = pocket.dropZ - target.z;
        const pDist = Math.hypot(px, pz);
        if (pDist < 0.08) continue;
        const ux = px / pDist;
        const uz = pz / pDist;

        for (const standOff of [0.34, 0.48, 0.24]) {
          const cx = target.x - ux * standOff;
          const cz = target.z - uz * standOff;
          if (!isCueInsideBounds(cx, cz, balls, spec, zone)) continue;
          const exclude = new Set<number>([0, target.id]);
          if (
            isSweptPathClear(cx, cz, target.x, target.z, balls, R, exclude) &&
            isSweptPathClear(target.x, target.z, pocket.dropX, pocket.dropZ, balls, R, exclude)
          ) {
            return { x: cx, z: cz };
          }
        }
      }
    }

    // Fallback scan for any legal clear spot
    for (let x = -spec.halfL + 0.25; x <= spec.halfL - 0.25; x += 0.15) {
      for (let z = -spec.halfW + 0.2; z <= spec.halfW - 0.2; z += 0.15) {
        if (isCueInsideBounds(x, z, balls, spec, zone)) return { x, z };
      }
    }
    return { x: spec.headStringX, z: 0 };
  }

  /**
   * Decide response to rule modals when AI is the choosing player.
   */
  public chooseDecision(decision: PendingDecision): string {
    if (decision.kind === 'illegal_break') {
      return decision.choices.some((c) => c.id === 'rebreak')
        ? 'rebreak'
        : (decision.choices[0]?.id ?? '');
    }
    if (decision.kind === 'push_out') return 'play_normal';
    if (decision.kind === 'push_out_response') return 'push_accept';
    if (decision.kind === 'snooker_foul') {
      const hasFreeBall = decision.choices.some((c) => c.id === 'snooker_free_ball');
      return hasFreeBall ? 'snooker_free_ball' : 'snooker_play';
    }
    return decision.choices[0]?.id ?? '';
  }
}
