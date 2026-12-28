import type { PocketSpec, TableSpec } from '../types/game';

export interface RailSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Outward-into-table unit normal */
  nx: number;
  nz: number;
  kind: 'rail' | 'bevel';
  pocketIndex: number;
}
export interface JawCircle {
  cx: number;
  cz: number;
  radius: number;
  pocketIndex: number;
}

export interface CushionGeometry {
  segments: RailSegment[];
  jaws: JawCircle[];
  cornerCut: number;
  sideCut: number;
}

export interface RailContact {
  nx: number;
  nz: number;
  penetration: number;
  isJaw: boolean;
  pocketIndex: number;
}

function makeSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  nx: number,
  nz: number,
  kind: 'rail' | 'bevel',
  pocketIndex: number = -1
): RailSegment {
  const len = Math.hypot(nx, nz) || 1;
  return { ax, az, bx, bz, nx: nx / len, nz: nz / len, kind, pocketIndex };
}

export function buildCushionGeometry(spec: TableSpec): CushionGeometry {
  const { halfL, halfW, cornerMouth, sideMouth, jawRadius, jawProfile } = spec;
  const dCorner = (cornerMouth + 2 * jawRadius) / Math.SQRT2 - jawRadius;
  const dSide = sideMouth * 0.5 + jawRadius;

  const segments: RailSegment[] = [];
  const jaws: JawCircle[] = [];
  const trimThroatLen = (
    pocketIndex: number,
    sx: number,
    sz: number,
    dx: number,
    dz: number,
    fallback: number
  ): number => {
    const p = spec.pockets[pocketIndex];
    if (!p) return fallback;
    const denom = dx * p.inX + dz * p.inZ;
    if (denom <= 1e-4) return fallback;
    const tMid = ((p.linerX - sx) * p.inX + (p.linerZ - sz) * p.inZ) / denom;
    return Math.max(0.012, Math.min(fallback, tMid + 0.004));
  };

  // 6 Straight rails (2 top, 2 bottom, 1 left/baulk, 1 right/foot)
  // Top rails (z = -halfW, inward normal = (0, +1))
  segments.push(makeSegment(-halfL + dCorner, -halfW, -dSide, -halfW, 0, 1, 'rail'));
  segments.push(makeSegment(dSide, -halfW, halfL - dCorner, -halfW, 0, 1, 'rail'));

  // Bottom rails (z = +halfW, inward normal = (0, -1))
  segments.push(makeSegment(-halfL + dCorner, halfW, -dSide, halfW, 0, -1, 'rail'));
  segments.push(makeSegment(dSide, halfW, halfL - dCorner, halfW, 0, -1, 'rail'));

  // Left (baulk) rail (x = -halfL, inward normal = (+1, 0))
  segments.push(makeSegment(-halfL, -halfW + dCorner, -halfL, halfW - dCorner, 1, 0, 'rail'));

  // Right (foot) rail (x = +halfL, inward normal = (-1, 0))
  segments.push(makeSegment(halfL, -halfW + dCorner, halfL, halfW - dCorner, -1, 0, 'rail'));

  // 12 Tangent jaw circles (2 per pocket)
  const addCornerJaws = (pocketIndex: number, sx: -1 | 1, sz: -1 | 1): void => {
    // Rail along X meets corner at (sx*(halfL - dCorner), sz*halfW)
    const c1x = sx * (halfL - dCorner);
    const c1z = sz * (halfW + jawRadius);
    // Rail along Z meets corner at (sx*halfL, sz*(halfW - dCorner))
    const c2x = sx * (halfL + jawRadius);
    const c2z = sz * (halfW - dCorner);

    jaws.push({ cx: c1x, cz: c1z, radius: jawRadius, pocketIndex });
    jaws.push({ cx: c2x, cz: c2z, radius: jawRadius, pocketIndex });

    if (jawProfile === 'beveled') {
      // Corner bevel angle: 141 deg from rail (WPA 142 +/- 1 deg) => 39 deg into pocket from rail direction
      const bevelAngle = (39 * Math.PI) / 180;
      // Trim bevel to overlap the semicircular back-liner equator by 4 mm without protruding out the pocket back
      const maxBevelLen = 0.135;

      const d1x = sx * Math.cos(bevelAngle);
      const d1z = sz * Math.sin(bevelAngle);
      const n1x = sx * Math.sin(bevelAngle);
      const n1z = -sz * Math.cos(bevelAngle);
      const s1x = c1x + n1x * jawRadius;
      const s1z = c1z + n1z * jawRadius;
      const len1 = trimThroatLen(pocketIndex, s1x, s1z, d1x, d1z, maxBevelLen);
      segments.push(
        makeSegment(s1x, s1z, s1x + d1x * len1, s1z + d1z * len1, n1x, n1z, 'bevel', pocketIndex)
      );

      const d2x = sx * Math.sin(bevelAngle);
      const d2z = sz * Math.cos(bevelAngle);
      const n2x = -sx * Math.cos(bevelAngle);
      const n2z = sz * Math.sin(bevelAngle);
      const s2x = c2x + n2x * jawRadius;
      const s2z = c2z + n2z * jawRadius;
      const len2 = trimThroatLen(pocketIndex, s2x, s2z, d2x, d2z, maxBevelLen);
      segments.push(
        makeSegment(s2x, s2z, s2x + d2x * len2, s2z + d2z * len2, n2x, n2z, 'bevel', pocketIndex)
      );
    } else {
      // Rounded jaw profile (Chinese 8-Ball / Snooker): seal throat sleeve cleanly into back liner
      const maxSleeveLen = 0.115;
      const inX = sx * Math.SQRT1_2;
      const inZ = sz * Math.SQRT1_2;
      const n1x = sx * Math.SQRT1_2;
      const n1z = -sz * Math.SQRT1_2;
      const s1x = c1x + n1x * jawRadius;
      const s1z = c1z + n1z * jawRadius;
      const len1 = trimThroatLen(pocketIndex, s1x, s1z, inX, inZ, maxSleeveLen);
      segments.push(
        makeSegment(s1x, s1z, s1x + inX * len1, s1z + inZ * len1, n1x, n1z, 'bevel', pocketIndex)
      );

      const n2x = -sx * Math.SQRT1_2;
      const n2z = sz * Math.SQRT1_2;
      const s2x = c2x + n2x * jawRadius;
      const s2z = c2z + n2z * jawRadius;
      const len2 = trimThroatLen(pocketIndex, s2x, s2z, inX, inZ, maxSleeveLen);
      segments.push(
        makeSegment(s2x, s2z, s2x + inX * len2, s2z + inZ * len2, n2x, n2z, 'bevel', pocketIndex)
      );
    }
  };

  const addSideJaws = (pocketIndex: number, sz: -1 | 1): void => {
    const cLeftX = -dSide;
    const cRightX = dSide;
    const cz = sz * (halfW + jawRadius);
    jaws.push({ cx: cLeftX, cz, radius: jawRadius, pocketIndex });
    jaws.push({ cx: cRightX, cz, radius: jawRadius, pocketIndex });

    if (jawProfile === 'beveled') {
      // Side bevel angle: 103 deg from rail (BCA/WPA 103 +/- 2 deg) => 77 deg from X axis into pocket
      const bevelAngle = (77 * Math.PI) / 180;
      const maxBevelLen = 0.125;

      const dlx = Math.cos(bevelAngle);
      const dlz = sz * Math.sin(bevelAngle);
      const nlx = Math.sin(bevelAngle);
      const nlz = -sz * Math.cos(bevelAngle);
      const slx = cLeftX + nlx * jawRadius;
      const slz = cz + nlz * jawRadius;
      const lenL = trimThroatLen(pocketIndex, slx, slz, dlx, dlz, maxBevelLen);
      segments.push(
        makeSegment(slx, slz, slx + dlx * lenL, slz + dlz * lenL, nlx, nlz, 'bevel', pocketIndex)
      );

      const drx = -Math.cos(bevelAngle);
      const drz = sz * Math.sin(bevelAngle);
      const nrx = -Math.sin(bevelAngle);
      const nrz = -sz * Math.cos(bevelAngle);
      const srx = cRightX + nrx * jawRadius;
      const srz = cz + nrz * jawRadius;
      const lenR = trimThroatLen(pocketIndex, srx, srz, drx, drz, maxBevelLen);
      segments.push(
        makeSegment(srx, srz, srx + drx * lenR, srz + drz * lenR, nrx, nrz, 'bevel', pocketIndex)
      );
    } else {
      // Rounded side pocket throat sleeve trimmed to back-liner equator
      const maxSleeveLen = 0.11;
      const slx = cLeftX + jawRadius;
      const srx = cRightX - jawRadius;
      const lenL = trimThroatLen(pocketIndex, slx, cz, 0, sz, maxSleeveLen);
      const lenR = trimThroatLen(pocketIndex, srx, cz, 0, sz, maxSleeveLen);
      segments.push(makeSegment(slx, cz, slx, cz + sz * lenL, 1, 0, 'bevel', pocketIndex));
      segments.push(makeSegment(srx, cz, srx, cz + sz * lenR, -1, 0, 'bevel', pocketIndex));
    }
  };

  addCornerJaws(0, -1, -1);
  addSideJaws(1, -1);
  addCornerJaws(2, 1, -1);
  addCornerJaws(3, -1, 1);
  addSideJaws(4, 1);
  addCornerJaws(5, 1, 1);

  return {
    segments,
    jaws,
    cornerCut: dCorner,
    sideCut: dSide,
  };
}

/**
 * Find the deepest rail or jaw collision for a ball at (x, z) with radius R.
 * Returns null if no contact.
 */
export function intersectBallRail(
  x: number,
  z: number,
  radius: number,
  geom: CushionGeometry
): RailContact | null {
  let best: RailContact | null = null;

  // 1. Check straight rail and bevel segments
  for (let i = 0; i < geom.segments.length; i++) {
    const s = geom.segments[i];
    const abx = s.bx - s.ax;
    const abz = s.bz - s.az;
    const abLenSq = abx * abx + abz * abz;
    if (abLenSq <= 1e-12) continue;

    let t = ((x - s.ax) * abx + (z - s.az) * abz) / abLenSq;
    // Only collide with the interior/endpoints when ball is on the playing side
    if (t < 0 || t > 1) {
      if (s.kind === 'rail') {
        // Endpoint transitions are handled smoothly by the tangent jaw circles
        continue;
      }
      t = Math.max(0, Math.min(1, t));
    }

    const px = s.ax + abx * t;
    const pz = s.az + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const signedDist = dx * s.nx + dz * s.nz;

    // Only resolve front-side or shallow penetration (avoid pulling balls through back of rail)
    if (signedDist < radius && signedDist > -radius * 1.4) {
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const pen = radius - signedDist;
        if (!best || pen > best.penetration) {
          best = {
            nx: s.nx,
            nz: s.nz,
            penetration: pen,
            isJaw: s.kind === 'bevel',
            pocketIndex: s.pocketIndex,
          };
        }
      }
    }
  }

  // 2. Check circular jaw arcs
  for (let i = 0; i < geom.jaws.length; i++) {
    const jaw = geom.jaws[i];
    const dx = x - jaw.cx;
    const dz = z - jaw.cz;
    const minDist = radius + jaw.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 1e-12) {
      const dist = Math.sqrt(distSq);
      const pen = minDist - dist;
      if (!best || pen > best.penetration) {
        best = {
          nx: dx / dist,
          nz: dz / dist,
          penetration: pen,
          isJaw: true,
          pocketIndex: jaw.pocketIndex,
        };
      }
    }
  }

  return best;
}

/**
 * Analytical continuous Time-of-Impact in (0, maxDt) against all CushionGeometry primitives:
 * straight rail segments, circular jaw knuckles, and pocket-throat bevel segments.
 * Eliminates discrete substep rail/jaw tunneling on fast banks and thin jaw kisses.
 */
export function findEarliestRailJawTOI(
  x: number,
  z: number,
  vx: number,
  vz: number,
  radius: number,
  geom: CushionGeometry,
  maxDt: number
): number {
  let bestT = maxDt;

  // 1. Straight rails & bevel segments (swept infinite-slab crossing + endpoint circle cap for bevels)
  const segs = geom.segments;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const vn = vx * s.nx + vz * s.nz;
    if (vn >= -1e-6) continue; // not approaching front face

    const dist = (x - s.ax) * s.nx + (z - s.az) * s.nz;
    if (dist <= radius + 1e-7) continue; // already touching/penetrating

    const tHit = (radius - dist) / vn;
    if (tHit > 1e-6 && tHit < bestT) {
      const hx = x + vx * tHit;
      const hz = z + vz * tHit;
      const abx = s.bx - s.ax;
      const abz = s.bz - s.az;
      const abLenSq = abx * abx + abz * abz;
      if (abLenSq > 1e-12) {
        const u = ((hx - s.ax) * abx + (hz - s.az) * abz) / abLenSq;
        if (u >= 0 && u <= 1) {
          bestT = tHit;
        }
      }
    }

    // Bevel segment endpoints act as point caps of radius `radius`
    if (s.kind === 'bevel') {
      const vv = vx * vx + vz * vz;
      if (vv > 1e-8) {
        for (let ep = 0; ep < 2; ep++) {
          const cx = ep === 0 ? s.ax : s.bx;
          const cz = ep === 0 ? s.az : s.bz;
          const px = x - cx;
          const pz = z - cz;
          const B = px * vx + pz * vz;
          if (B >= 0) continue;
          const C = px * px + pz * pz - radius * radius;
          if (C <= 1e-9) continue;
          const disc = B * B - vv * C;
          if (disc < 0) continue;
          const tCap = (-B - Math.sqrt(disc)) / vv;
          if (tCap > 1e-6 && tCap < bestT) bestT = tCap;
        }
      }
    }
  }

  // 2. Circular jaw arcs (exact quadratic circle-circle TOI with sumR = radius + jaw.radius)
  const jaws = geom.jaws;
  const vv = vx * vx + vz * vz;
  if (vv > 1e-8) {
    for (let i = 0; i < jaws.length; i++) {
      const jaw = jaws[i];
      const sumR = radius + jaw.radius;
      const px = x - jaw.cx;
      const pz = z - jaw.cz;
      const B = px * vx + pz * vz;
      if (B >= 0) continue;
      const C = px * px + pz * pz - sumR * sumR;
      if (C <= 1e-9) continue;
      const disc = B * B - vv * C;
      if (disc < 0) continue;
      const tJaw = (-B - Math.sqrt(disc)) / vv;
      if (tJaw > 1e-6 && tJaw < bestT) {
        bestT = tJaw;
      }
    }
  }

  return bestT;
}

/**
 * Returns pocket index (0..5) if ball center has crossed into the pocket drop circle, else -1.
 */
export function isBallOverDrop(x: number, z: number, spec: TableSpec): number {
  for (let i = 0; i < spec.pockets.length; i++) {
    const p = spec.pockets[i];
    const dx = x - p.dropX;
    const dz = z - p.dropZ;
    if (dx * dx + dz * dz <= p.dropRadius * p.dropRadius) {
      return p.index;
    }
  }
  return -1;
}

export interface PocketLipQuery {
  pocket: PocketSpec;
  /** Positive when ball center has crossed past the circular slate drop lip into the hole */
  overhang: number;
  distDrop: number;
  /** Unit vector from ball center toward circular drop hole center */
  toDropX: number;
  toDropZ: number;
}

/**
 * Query the nearest pocket's circular slate drop lip relative to (x, z).
 * Returns non-null whenever the ball is over or close to a pocket's drop opening.
 */
export function queryPocketLip(x: number, z: number, spec: TableSpec): PocketLipQuery | null {
  for (let i = 0; i < spec.pockets.length; i++) {
    const p = spec.pockets[i];
    const dx = x - p.dropX;
    const dz = z - p.dropZ;
    const distSq = dx * dx + dz * dz;
    const checkR = p.dropRadius + spec.ballRadius * 1.1;
    if (distSq <= checkR * checkR) {
      const distDrop = Math.sqrt(distSq);
      const overhang = p.dropRadius - distDrop;
      const invD = distDrop > 1e-6 ? 1 / distDrop : 0;
      return {
        pocket: p,
        overhang,
        distDrop,
        toDropX: invD > 0 ? -dx * invD : p.inX,
        toDropZ: invD > 0 ? -dz * invD : p.inZ,
      };
    }
  }
  return null;
}
