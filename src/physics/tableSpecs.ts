import type { GameMode, PocketSpec, TableSpec } from '../types/game';

function buildPockets(
  halfL: number,
  halfW: number,
  cornerMouth: number,
  sideMouth: number,
  jawRadius: number,
  ballRadius: number
): PocketSpec[] {
  const dCorner = (cornerMouth + 2 * jawRadius) / Math.SQRT2 - jawRadius;
  const cornerDropR = cornerMouth * 0.52;
  const sideDropR = sideMouth * 0.52;

  const makeCorner = (index: number, name: string, sx: -1 | 1, sz: -1 | 1): PocketSpec => {
    // Throat midpoint between the two tangent corner jaw circle centers
    const mx = sx * (halfL + (jawRadius - dCorner) * 0.5);
    const mz = sz * (halfW + (jawRadius - dCorner) * 0.5);
    const ux = sx * Math.SQRT1_2;
    const uz = sz * Math.SQRT1_2;
    const offset = cornerDropR + 0.14 * ballRadius;
    return {
      index,
      name,
      x: sx * halfL,
      z: sz * halfW,
      dropX: mx + ux * offset,
      dropZ: mz + uz * offset,
      dropRadius: cornerDropR,
      kind: 'corner',
    };
  };

  const makeSide = (index: number, name: string, sz: -1 | 1): PocketSpec => {
    // Throat midpoint between the two side jaw circle centers
    const mz = sz * (halfW + jawRadius);
    const offset = sideDropR + 0.12 * ballRadius;
    return {
      index,
      name,
      x: 0,
      z: sz * halfW,
      dropX: 0,
      dropZ: mz + sz * offset,
      dropRadius: sideDropR,
      kind: 'side',
    };
  };

  return [
    makeCorner(0, 'TL', -1, -1),
    makeSide(1, 'TM', -1),
    makeCorner(2, 'TR', 1, -1),
    makeCorner(3, 'BL', -1, 1),
    makeSide(4, 'BM', 1),
    makeCorner(5, 'BR', 1, 1),
  ];
}

function createSpec(params: {
  mode: GameMode;
  length: number;
  width: number;
  ballDia: number;
  ballMass: number;
  cornerMouth: number;
  sideMouth: number;
  jawProfile: 'rounded' | 'beveled';
  jawRadius: number;
  muSlide: number;
  muRoll: number;
  napBias: number;
  muSpin: number;
  muBallBall: number;
  eBall: number;
  eCushion: number;
  headStringX: number;
  footSpotX: number;
  dRadius: number;
}): TableSpec {
  const halfL = params.length * 0.5;
  const halfW = params.width * 0.5;
  const ballRadius = params.ballDia * 0.5;
  return {
    mode: params.mode,
    length: params.length,
    width: params.width,
    halfL,
    halfW,
    ballRadius,
    ballMass: params.ballMass,
    cornerMouth: params.cornerMouth,
    sideMouth: params.sideMouth,
    jawProfile: params.jawProfile,
    jawRadius: params.jawRadius,
    muSlide: params.muSlide,
    muRoll: params.muRoll,
    napBias: params.napBias,
    muSpin: params.muSpin,
    muBallBall: params.muBallBall,
    eBall: params.eBall,
    eCushion: params.eCushion,
    cushionHeight: ballRadius * 1.27,
    headStringX: params.headStringX,
    footSpotX: params.footSpotX,
    centerSpotX: 0,
    dRadius: params.dRadius,
    pockets: buildPockets(
      halfL,
      halfW,
      params.cornerMouth,
      params.sideMouth,
      params.jawRadius,
      ballRadius
    ),
  };
}

export const TABLE_SPECS: Record<GameMode, TableSpec> = {
  chinese8: createSpec({
    mode: 'chinese8',
    length: 2.54,
    width: 1.27,
    ballDia: 0.05715,
    ballMass: 0.167,
    cornerMouth: 0.086,
    sideMouth: 0.09,
    jawProfile: 'rounded',
    jawRadius: 0.042,
    muSlide: 0.2,
    muRoll: 0.011,
    napBias: 0,
    muSpin: 0.042,
    muBallBall: 0.055,
    eBall: 0.94,
    eCushion: 0.8,
    headStringX: -0.635,
    footSpotX: 0.635,
    dRadius: 0,
  }),
  nineBall: createSpec({
    mode: 'nineBall',
    length: 2.54,
    width: 1.27,
    ballDia: 0.05715,
    ballMass: 0.167,
    cornerMouth: 0.114,
    sideMouth: 0.127,
    jawProfile: 'beveled',
    jawRadius: 0.012,
    muSlide: 0.19,
    muRoll: 0.0095,
    napBias: 0,
    muSpin: 0.038,
    muBallBall: 0.05,
    eBall: 0.95,
    eCushion: 0.84,
    headStringX: -0.635,
    footSpotX: 0.635,
    dRadius: 0,
  }),
  snooker: createSpec({
    mode: 'snooker',
    length: 3.569,
    width: 1.778,
    ballDia: 0.0525,
    ballMass: 0.142,
    cornerMouth: 0.085,
    sideMouth: 0.088,
    jawProfile: 'rounded',
    jawRadius: 0.05,
    muSlide: 0.21,
    muRoll: 0.0125,
    napBias: 0.0012,
    muSpin: 0.048,
    muBallBall: 0.058,
    eBall: 0.93,
    eCushion: 0.78,
    headStringX: -1.0475,
    footSpotX: 0.89225,
    dRadius: 0.292,
  }),
};

export interface SnookerSpots {
  baulkX: number;
  dRadius: number;
  yellow: { x: number; z: number };
  green: { x: number; z: number };
  brown: { x: number; z: number };
  blue: { x: number; z: number };
  pink: { x: number; z: number };
  black: { x: number; z: number };
  redApexX: number;
}

export const SNOOKER_SPOTS: SnookerSpots = {
  baulkX: -1.0475,
  dRadius: 0.292,
  yellow: { x: -1.0475, z: 0.292 },
  green: { x: -1.0475, z: -0.292 },
  brown: { x: -1.0475, z: 0 },
  blue: { x: 0, z: 0 },
  pink: { x: 0.89225, z: 0 },
  black: { x: 1.4605, z: 0 },
  redApexX: 0.89225 + 0.0525 + 0.002,
};

export const POOL_BALL_COLORS: Record<number, number> = {
  0: 0xf7f4eb,
  1: 0xf2c922,
  2: 0x1e4fa3,
  3: 0xc92a2a,
  4: 0x5c2c86,
  5: 0xe6671c,
  6: 0x1a7542,
  7: 0x731d22,
  8: 0x151518,
  9: 0xf2c922,
  10: 0x1e4fa3,
  11: 0xc92a2a,
  12: 0x5c2c86,
  13: 0xe6671c,
  14: 0x1a7542,
  15: 0x731d22,
};

export const SNOOKER_BALL_COLORS: Record<number, number> = {
  0: 0xf7f4eb,
  1: 0xb81d24, // Red
  2: 0xe8c41c, // Yellow
  3: 0x196e3c, // Green
  4: 0x6e3b1e, // Brown
  5: 0x1c59a8, // Blue
  6: 0xe07898, // Pink
  7: 0x141418, // Black
};
