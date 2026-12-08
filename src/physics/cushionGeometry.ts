import type { TableSpec } from '../types/game';

export interface RailSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Outward-into-table unit normal */
  nx: number;
  nz: number;
  kind: 'rail' | 'bevel';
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
  kind: 'rail' | 'bevel'
): RailSegment {
  const len = Math.hypot(nx, nz) || 1;
  return { ax, az, bx, bz, nx: nx / len, nz: nz / len, kind };
}

export function buildCushionGeometry(spec: TableSpec): CushionGeometry {
  const { halfL, halfW, cornerMouth, sideMouth, jawRadius, jawProfile } = spec;
  const dCorner = (cornerMouth + 2 * jawRadius) / Math.SQRT2 - jawRadius;
  const dSide = sideMouth * 0.5 + jawRadius;

  const segments: RailSegment[] = [];
  const jaws: JawCircle[] = [];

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
      // Corner bevel angle: 142 deg from rail => 38 deg into pocket from rail direction
      const bevelAngle = (38 * Math.PI) / 180;
      const bevelLen = 0.085;

      // Bevel 1 from C1 going into corner (+sx, +sz)
      // Tangent direction from rail (+sx, 0) turned by bevelAngle toward +sz
      const d1x = sx * Math.cos(bevelAngle);
      const d1z = sz * Math.sin(bevelAngle);
      // Inward normal into pocket mouth (pointing toward throat center)
      // Must have dot with (-sx, -sz) or throat direction: perpendicular to (d1x, d1z)
      // Rail normal was (0, -sz), rotated by bevelAngle toward (-sx, 0):
      const n1x = sx * Math.sin(bevelAngle);
      const n1z = -sz * Math.cos(bevelAngle);
      const s1x = c1x + n1x * jawRadius;
      const s1z = c1z + n1z * jawRadius;
      segments.push(
        makeSegment(s1x, s1z, s1x + d1x * bevelLen, s1z + d1z * bevelLen, n1x, n1z, 'bevel')
      );

      // Bevel 2 from C2 going into corner (+sx, +sz)
      const d2x = sx * Math.sin(bevelAngle);
      const d2z = sz * Math.cos(bevelAngle);
      const n2x = -sx * Math.cos(bevelAngle);
      const n2z = sz * Math.sin(bevelAngle);
      const s2x = c2x + n2x * jawRadius;
      const s2z = c2z + n2z * jawRadius;
      segments.push(
        makeSegment(s2x, s2z, s2x + d2x * bevelLen, s2z + d2z * bevelLen, n2x, n2z, 'bevel')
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
      // Side bevel angle: 104 deg from rail => 76 deg from X axis into pocket
      const bevelAngle = (76 * Math.PI) / 180;
      const bevelLen = 0.085;

      // Left jaw bevel pointing into pocket (+x slightly, +sz mostly)
      const dlx = Math.cos(bevelAngle);
      const dlz = sz * Math.sin(bevelAngle);
      const nlx = Math.sin(bevelAngle);
      const nlz = -sz * Math.cos(bevelAngle);
      const slx = cLeftX + nlx * jawRadius;
      const slz = cz + nlz * jawRadius;
      segments.push(
        makeSegment(slx, slz, slx + dlx * bevelLen, slz + dlz * bevelLen, nlx, nlz, 'bevel')
      );

      // Right jaw bevel pointing into pocket (-x slightly, +sz mostly)
      const drx = -Math.cos(bevelAngle);
      const drz = sz * Math.sin(bevelAngle);
      const nrx = -Math.sin(bevelAngle);
      const nrz = -sz * Math.cos(bevelAngle);
      const srx = cRightX + nrx * jawRadius;
      const srz = cz + nrz * jawRadius;
      segments.push(
        makeSegment(srx, srz, srx + drx * bevelLen, srz + drz * bevelLen, nrx, nrz, 'bevel')
      );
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
            pocketIndex: -1,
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
