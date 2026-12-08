import type { BallState, TableSpec } from '../types/game';

export const CUSHION_THICK = 0.052;
export const WOOD_BORDER = 0.118;
export const CUE_LENGTH = 1.46;

export function getTableRailHeights(spec: TableSpec): {
  cushionNoseY: number;
  cushionTopY: number;
  walnutTopY: number;
} {
  const cushionNoseY = spec.cushionHeight;
  const cushionTopY = spec.cushionHeight + 0.011;
  const walnutTopY = cushionTopY + 0.009;
  return { cushionNoseY, cushionTopY, walnutTopY };
}

export interface CueClearanceResult {
  minElevationDeg: number;
  blockedBy: 'none' | 'bed' | 'rail' | 'ball';
}

function getSurfaceHeightAt(
  px: number,
  pz: number,
  spec: TableSpec,
  heights: { cushionNoseY: number; cushionTopY: number; walnutTopY: number }
): { y: number; kind: 'none' | 'bed' | 'rail' } {
  const ax = Math.abs(px);
  const az = Math.abs(pz);
  const outerHalfL = spec.halfL + CUSHION_THICK + WOOD_BORDER;
  const outerHalfW = spec.halfW + CUSHION_THICK + WOOD_BORDER;

  if (ax > outerHalfL || az > outerHalfW) {
    return { y: -1, kind: 'none' };
  }

  const overX = ax - spec.halfL;
  const overZ = az - spec.halfW;
  const over = Math.max(overX, overZ);

  if (over <= 0) {
    return { y: 0.001, kind: 'bed' };
  }

  // Smoothly ramp from cushion nose up to cushion top and walnut rail crown
  if (over < 0.014) {
    const t = over / 0.014;
    return {
      y: heights.cushionNoseY + (heights.cushionTopY - heights.cushionNoseY) * t,
      kind: 'rail',
    };
  }
  if (over < CUSHION_THICK) {
    return { y: heights.cushionTopY, kind: 'rail' };
  }
  return { y: heights.walnutTopY, kind: 'rail' };
}

/**
 * Computes the exact physical minimum cue elevation angle (in degrees, 2..78) so that
 * no point along the tapered cue shaft clips below the playing bed, K66 cushions,
 * walnut top rails, pocket castings, or any obstructing object ball.
 */
export function computeMinCueElevationDeg(params: {
  cueBall: BallState;
  yaw: number;
  tipX: number;
  tipY: number;
  pullback: number;
  balls: BallState[];
  spec: TableSpec;
}): CueClearanceResult {
  const { cueBall, yaw, tipX, tipY, pullback, balls, spec } = params;
  const R = spec.ballRadius;
  const heights = getTableRailHeights(spec);

  const clampedTipX = Math.max(-0.82, Math.min(0.82, tipX));
  const clampedTipY = Math.max(-0.82, Math.min(0.82, tipY));

  const fx = Math.cos(yaw);
  const fz = Math.sin(yaw);
  const rx = -fz;
  const rz = fx;

  const contactX = cueBall.x + rx * (clampedTipX * R);
  const contactY = Math.max(0.006, R + clampedTipY * R);
  const contactZ = cueBall.z + rz * (clampedTipX * R);

  const baseClearance = R + 0.014;
  // Evaluate across both address position and backswing reach so the cue never dips on pullback
  const maxSampleS = baseClearance + Math.max(0.18, pullback) + CUE_LENGTH;

  let sinElev = Math.sin((2 * Math.PI) / 180);
  let blockedBy: CueClearanceResult['blockedBy'] = 'none';

  // 2 fixed-point passes refine horizontal projection s * cos(elev) for steep jacked-up angles
  for (let pass = 0; pass < 2; pass++) {
    const cosE = Math.sqrt(Math.max(0.05, 1 - sinElev * sinElev));
    let passSin = Math.sin((2 * Math.PI) / 180);
    let passBlocked: CueClearanceResult['blockedBy'] = 'none';

    for (let s = baseClearance + 0.01; s <= maxSampleS; s += 0.016) {
      const horiz = s * cosE;
      const px = contactX - fx * horiz;
      const pz = contactZ - fz * horiz;

      // Tapered shaft radius at distance u behind tip (use conservative u for backswing safety)
      const u = Math.max(0, Math.min(CUE_LENGTH, s - baseClearance));
      const rShaft = 0.006 + (u / CUE_LENGTH) * 0.0096;
      const vertRadius = rShaft / cosE;

      // 1. Check table bed, K66 cushion, walnut rail & pocket rim
      const surf = getSurfaceHeightAt(px, pz, spec, heights);
      if (surf.kind !== 'none') {
        const margin = surf.kind === 'rail' ? 0.0025 : 0.0015;
        const reqY = surf.y + vertRadius + margin;
        const reqSin = (reqY - contactY) / s;
        if (reqSin > passSin) {
          passSin = reqSin;
          passBlocked = surf.kind;
        }
      }

      // 2. Check obstructing object balls behind the cue ball
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.pocketed || b.id === cueBall.id) continue;
        const dx = px - b.x;
        const dz = pz - b.z;
        const clearR = R + rShaft + 0.003;
        const distSq = dx * dx + dz * dz;
        if (distSq < clearR * clearR) {
          // Exact spherical crown height above this horizontal offset
          const ballCrown = R + Math.sqrt(Math.max(0, R * R - Math.min(R * R, distSq * 0.72)));
          const reqY = ballCrown + vertRadius + 0.003;
          const reqSin = (reqY - contactY) / s;
          if (reqSin > passSin) {
            passSin = reqSin;
            passBlocked = 'ball';
          }
        }
      }
    }

    sinElev = Math.min(Math.sin((78 * Math.PI) / 180), Math.max(sinElev, passSin));
    blockedBy = passBlocked;
  }

  const minElevationDeg = Math.max(2, Math.min(78, (Math.asin(sinElev) * 180) / Math.PI));
  return {
    minElevationDeg,
    blockedBy: minElevationDeg > 2.25 ? blockedBy : 'none',
  };
}
