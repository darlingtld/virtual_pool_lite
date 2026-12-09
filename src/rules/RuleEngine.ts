import type {
  BallState,
  GameMode,
  HudSnapshot,
  PlayerIndex,
  ShotEvents,
  TableSpec,
  TurnDecision,
} from '../types/game';
import { TABLE_SPECS } from '../physics/tableSpecs';

export interface RuleEngine {
  readonly mode: GameMode;
  readonly spec: TableSpec;
  activePlayer: PlayerIndex;
  framesWon: [number, number];

  createInitialRack(): BallState[];
  startNewFrame(breaker?: PlayerIndex): BallState[];
  getLegalTargetIds(balls: BallState[]): number[];
  isCuePlacementValid(x: number, z: number, balls: BallState[]): boolean;
  setCalledPocket(pocketIndex: number | null): void;
  setNominatedColor(colorNumber: number | null): void;
  setFreeBallTarget(ballId: number | null): void;
  capturePreShotState?(balls: BallState[]): void;
  evaluateShot(
    events: ShotEvents,
    balls: BallState[],
    declaredPocket?: number | null,
    declaredBall?: number | null
  ): TurnDecision;
  applyChoice(choiceId: string, balls: BallState[]): TurnDecision;
  concedeFrame(balls: BallState[]): TurnDecision;
  getHudState(balls: BallState[]): HudSnapshot;
}

export function isSpotOccupied(
  x: number,
  z: number,
  balls: BallState[],
  radius: number,
  ignoreBallId: number
): boolean {
  const minD = 2 * radius + 0.0008;
  const minDSq = minD * minD;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active || b.pocketed || b.id === ignoreBallId) continue;
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < minDSq) return true;
  }
  return false;
}

/**
 * Re-spot a ball on (spotX, spotZ), stepping along +x (toward top/foot rail) by 0.001m
 * until overlap-free; if top rail is reached, step along -x from the spot.
 */
export function reSpotBallOnAxis(
  ball: BallState,
  spotX: number,
  spotZ: number,
  balls: BallState[],
  spec: TableSpec
): void {
  const R = spec.ballRadius;
  const maxX = spec.halfL - R - 0.004;
  const minX = -spec.halfL + R + 0.004;
  const step = 0.001;

  let chosenX = spotX;
  let found = false;

  for (let x = spotX; x <= maxX; x += step) {
    if (!isSpotOccupied(x, spotZ, balls, R, ball.id)) {
      chosenX = x;
      found = true;
      break;
    }
  }

  if (!found) {
    for (let x = spotX - step; x >= minX; x -= step) {
      if (!isSpotOccupied(x, spotZ, balls, R, ball.id)) {
        chosenX = x;
        found = true;
        break;
      }
    }
  }

  ball.x = chosenX;
  ball.y = R;
  ball.z = spotZ;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.wx = 0;
  ball.wy = 0;
  ball.wz = 0;
  ball.pocketed = false;
  ball.pocketIndex = -1;
  ball.active = true;
}

export function placeCueBall(
  balls: BallState[],
  x: number,
  z: number,
  spec: TableSpec
): BallState | undefined {
  const cue = balls.find((b) => b.id === 0 || b.kind === 'cue');
  if (!cue) return undefined;
  cue.x = x;
  cue.y = spec.ballRadius;
  cue.z = z;
  cue.vx = 0;
  cue.vy = 0;
  cue.vz = 0;
  cue.wx = 0;
  cue.wy = 0;
  cue.wz = 0;
  cue.pocketed = false;
  cue.pocketIndex = -1;
  cue.active = true;
  return cue;
}

export function isCueInsideBounds(
  x: number,
  z: number,
  balls: BallState[],
  spec: TableSpec,
  zone: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere'
): boolean {
  const R = spec.ballRadius;
  const margin = R + 0.004;
  if (x < -spec.halfL + margin || x > spec.halfL - margin) return false;
  if (z < -spec.halfW + margin || z > spec.halfW - margin) return false;

  if (zone === 'behind_head_string') {
    if (x > spec.headStringX + 1e-4) return false;
  } else if (zone === 'd_zone') {
    if (x > spec.headStringX + 1e-4) return false;
    const dx = x - spec.headStringX;
    const dz = z;
    if (dx * dx + dz * dz > spec.dRadius * spec.dRadius + 1e-4) return false;
  }

  return !isSpotOccupied(x, z, balls, R, 0);
}

/**
 * Dual-edge tangent raycast test: returns true if a swept sphere of radius R
 * from (ax, az) to (bx, bz) avoids all active balls other than excludeIds.
 */
export function isSweptPathClear(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  balls: BallState[],
  radius: number,
  excludeIds: Set<number>
): boolean {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq < 1e-9) return true;

  const blockR = 2 * radius - 0.0005;
  const blockRSq = blockR * blockR;

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active || b.pocketed || excludeIds.has(b.id)) continue;
    const t = ((b.x - ax) * abx + (b.z - az) * abz) / abLenSq;
    if (t <= 0.001 || t >= 0.999) continue;
    const px = ax + abx * t;
    const pz = az + abz * t;
    const dx = b.x - px;
    const dz = b.z - pz;
    if (dx * dx + dz * dz < blockRSq) return false;
  }
  return true;
}

/**
 * True if the cue ball can see BOTH extreme left and right edges of target ball
 * along straight swept cue-ball paths (WPBSA snooker definition).
 */
export function isBallFullVisible(
  cue: BallState,
  target: BallState,
  balls: BallState[],
  radius: number
): boolean {
  const dx = target.x - cue.x;
  const dz = target.z - cue.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= 2 * radius + 0.001) return true;

  const ux = dx / dist;
  const uz = dz / dist;
  // Perpendicular unit vector
  const px = -uz;
  const pz = ux;

  // At grazing contact on each extreme edge, cue ball center is offset by ~1.98*R perpendicular
  // and slightly before target along line of centers
  const edgeOffset = 1.96 * radius;
  const backOffset = Math.sqrt(Math.max(0.01, (2 * radius) ** 2 - edgeOffset ** 2));
  const exclude = new Set<number>([cue.id, target.id]);

  const leftAimX = target.x - ux * backOffset + px * edgeOffset;
  const leftAimZ = target.z - uz * backOffset + pz * edgeOffset;
  const rightAimX = target.x - ux * backOffset - px * edgeOffset;
  const rightAimZ = target.z - uz * backOffset - pz * edgeOffset;

  const leftClear = isSweptPathClear(cue.x, cue.z, leftAimX, leftAimZ, balls, radius, exclude);
  const rightClear = isSweptPathClear(cue.x, cue.z, rightAimX, rightAimZ, balls, radius, exclude);

  return leftClear && rightClear;
}

export function getTableSpec(mode: GameMode): TableSpec {
  return TABLE_SPECS[mode];
}
