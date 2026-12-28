import type {
  ClothSpeedSetting,
  GameMode,
  PocketSpec,
  PocketTightnessSetting,
  SnookerNapMode,
  TableConditionPreset,
  TableSpec,
} from '../types/game';

interface PocketGeometryParams {
  halfL: number;
  halfW: number;
  cornerMouth: number;
  sideMouth: number;
  jawRadius: number;
  cornerShelfDepth: number;
  sideShelfDepth: number;
  cornerDropRadius: number;
  sideDropRadius: number;
  cornerBackDraftDeg: number;
  sideBackDraftDeg: number;
}

function buildPockets(p: PocketGeometryParams): PocketSpec[] {
  const {
    halfL,
    halfW,
    cornerMouth,
    jawRadius,
    cornerShelfDepth,
    sideShelfDepth,
    cornerDropRadius,
    sideDropRadius,
    cornerBackDraftDeg,
    sideBackDraftDeg,
  } = p;
  const dCorner = (cornerMouth + 2 * jawRadius) / Math.SQRT2 - jawRadius;

  const makeCorner = (index: number, name: string, sx: -1 | 1, sz: -1 | 1): PocketSpec => {
    // True cushion-nose mouth line midpoint (BCA/WPA/WPBSA standard shelf datum)
    const mouthX = sx * (halfL - dCorner * 0.5);
    const mouthZ = sz * (halfW - dCorner * 0.5);
    const inX = sx * Math.SQRT1_2;
    const inZ = sz * Math.SQRT1_2;
    const dropDist = cornerShelfDepth + cornerDropRadius;
    const linerRadius = cornerDropRadius + 0.004;
    const linerDist = dropDist;
    return {
      index,
      name,
      x: sx * halfL,
      z: sz * halfW,
      mouthX,
      mouthZ,
      inX,
      inZ,
      shelfDepth: cornerShelfDepth,
      dropX: mouthX + inX * dropDist,
      dropZ: mouthZ + inZ * dropDist,
      dropRadius: cornerDropRadius,
      linerX: mouthX + inX * linerDist,
      linerZ: mouthZ + inZ * linerDist,
      linerRadius,
      backDraftRad: (cornerBackDraftDeg * Math.PI) / 180,
      kind: 'corner',
    };
  };

  const makeSide = (index: number, name: string, sz: -1 | 1): PocketSpec => {
    const mouthX = 0;
    const mouthZ = sz * halfW;
    const inX = 0;
    const inZ = sz;
    const dropDist = sideShelfDepth + sideDropRadius;
    const linerRadius = sideDropRadius + 0.004;
    const linerDist = sideShelfDepth + linerRadius - 0.004;
    return {
      index,
      name,
      x: 0,
      z: sz * halfW,
      mouthX,
      mouthZ,
      inX,
      inZ,
      shelfDepth: sideShelfDepth,
      dropX: mouthX + inX * dropDist,
      dropZ: mouthZ + inZ * dropDist,
      dropRadius: sideDropRadius,
      linerX: mouthX + inX * linerDist,
      linerZ: mouthZ + inZ * linerDist,
      linerRadius,
      backDraftRad: (sideBackDraftDeg * Math.PI) / 180,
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

interface BaseSpecParams {
  mode: GameMode;
  length: number;
  width: number;
  ballDia: number;
  ballMass: number;
  cornerMouth: number;
  sideMouth: number;
  jawProfile: 'rounded' | 'beveled';
  jawRadius: number;
  cornerShelfDepth: number;
  sideShelfDepth: number;
  cornerDropRadius: number;
  sideDropRadius: number;
  cornerBackDraftDeg: number;
  sideBackDraftDeg: number;
  muSlide: number;
  muRoll: number;
  napBias: number;
  muSpin: number;
  muBallBall: number;
  eBall: number;
  eCushion: number;
  eJaw: number;
  eLiner: number;
  headStringX: number;
  footSpotX: number;
  dRadius: number;
}

const BASE_SPEC_PARAMS: Record<GameMode, BaseSpecParams> = {
  chinese8: {
    mode: 'chinese8',
    length: 2.54,
    width: 1.27,
    ballDia: 0.05715,
    ballMass: 0.167,
    cornerMouth: 0.09,
    sideMouth: 0.098,
    jawProfile: 'rounded',
    jawRadius: 0.036,
    cornerShelfDepth: 0.036,
    sideShelfDepth: 0.002,
    cornerDropRadius: 0.05,
    sideDropRadius: 0.052,
    cornerBackDraftDeg: 14,
    sideBackDraftDeg: 13,
    muSlide: 0.2,
    muRoll: 0.011,
    napBias: 0,
    muSpin: 0.042,
    muBallBall: 0.055,
    eBall: 0.94,
    eCushion: 0.8,
    eJaw: 0.64,
    eLiner: 0.36,
    headStringX: -0.635,
    footSpotX: 0.635,
    dRadius: 0,
  },
  nineBall: {
    mode: 'nineBall',
    length: 2.54,
    width: 1.27,
    ballDia: 0.05715,
    ballMass: 0.167,
    cornerMouth: 0.1175,
    sideMouth: 0.13,
    jawProfile: 'beveled',
    jawRadius: 0.012,
    cornerShelfDepth: 0.034,
    sideShelfDepth: 0.003,
    cornerDropRadius: 0.058,
    sideDropRadius: 0.062,
    cornerBackDraftDeg: 14,
    sideBackDraftDeg: 13,
    muSlide: 0.19,
    muRoll: 0.0095,
    napBias: 0,
    muSpin: 0.038,
    muBallBall: 0.05,
    eBall: 0.95,
    eCushion: 0.84,
    eJaw: 0.66,
    eLiner: 0.38,
    headStringX: -0.635,
    footSpotX: 0.635,
    dRadius: 0,
  },
  snooker: {
    mode: 'snooker',
    length: 3.569,
    width: 1.778,
    ballDia: 0.0525,
    ballMass: 0.142,
    cornerMouth: 0.088,
    sideMouth: 0.096,
    jawProfile: 'rounded',
    jawRadius: 0.042,
    cornerShelfDepth: 0.036,
    sideShelfDepth: 0.001,
    cornerDropRadius: 0.048,
    sideDropRadius: 0.05,
    cornerBackDraftDeg: 14,
    sideBackDraftDeg: 13,
    muSlide: 0.21,
    muRoll: 0.0125,
    napBias: 0.0012,
    muSpin: 0.048,
    muBallBall: 0.058,
    eBall: 0.93,
    eCushion: 0.78,
    eJaw: 0.62,
    eLiner: 0.35,
    headStringX: -1.0475,
    footSpotX: 0.89225,
    dRadius: 0.292,
  },
};

export function resolveSnookerNapLateralCoeff(napMode: SnookerNapMode = 'off'): number {
  if (napMode === 'tournament') return 0.0012;
  if (napMode === 'standard') return 0.00085;
  return 0;
}

export function resolveTableSpec(
  mode: GameMode,
  condition: TableConditionPreset = 'tournament',
  clothSpeedOverride?: ClothSpeedSetting | null,
  pocketTightnessOverride?: PocketTightnessSetting | null,
  snookerNapMode: SnookerNapMode = 'off'
): TableSpec {
  const base = BASE_SPEC_PARAMS[mode];
  const halfL = base.length * 0.5;
  const halfW = base.width * 0.5;
  const ballRadius = base.ballDia * 0.5;

  // Resolve effective cloth speed (club -> slow, tournament -> standard, pro_tight -> fast)
  const clothSetting: ClothSpeedSetting =
    clothSpeedOverride ??
    (condition === 'club' ? 'slow' : condition === 'pro_tight' ? 'fast' : 'standard');

  let muSlide = base.muSlide;
  let muRoll = base.muRoll;
  let eCushion = base.eCushion;
  if (clothSetting === 'slow') {
    muSlide = base.muSlide * 1.25;
    muRoll = base.muRoll * 1.28;
    eCushion = Math.max(0.65, base.eCushion - 0.05);
  } else if (clothSetting === 'fast') {
    muSlide = base.muSlide * 0.85;
    muRoll = base.muRoll * 0.8;
    eCushion = Math.min(0.88, base.eCushion + 0.04);
  }

  // Resolve effective pocket tightness
  const pocketSetting: PocketTightnessSetting =
    pocketTightnessOverride ?? (condition === 'tournament' ? 'standard' : condition);
  let cornerMouth = base.cornerMouth;
  let sideMouth = base.sideMouth;
  let cornerShelfDepth = base.cornerShelfDepth;
  let sideShelfDepth = base.sideShelfDepth;
  let cornerDropRadius = base.cornerDropRadius;
  let sideDropRadius = base.sideDropRadius;
  let eJaw = base.eJaw;

  if (pocketSetting === 'club') {
    if (mode === 'nineBall') {
      cornerMouth += 0.0085;
      sideMouth += 0.008;
      cornerShelfDepth -= 0.006;
      sideShelfDepth = Math.max(0, sideShelfDepth - 0.002);
      cornerDropRadius += 0.003;
      sideDropRadius += 0.003;
    } else {
      cornerMouth += 0.005;
      sideMouth += 0.006;
      cornerShelfDepth -= 0.005;
      sideShelfDepth = Math.max(0, sideShelfDepth - 0.002);
      cornerDropRadius += 0.002;
      sideDropRadius += 0.002;
    }
    eJaw = Math.max(0.54, base.eJaw - 0.06);
  } else if (pocketSetting === 'pro_tight') {
    if (mode === 'nineBall') {
      cornerMouth = 0.102;
      sideMouth = 0.118;
      cornerShelfDepth += 0.01;
      sideShelfDepth += 0.003;
      cornerDropRadius -= 0.003;
      sideDropRadius -= 0.003;
    } else {
      cornerMouth -= 0.004;
      sideMouth -= 0.005;
      cornerShelfDepth += 0.006;
      sideShelfDepth += 0.003;
      cornerDropRadius -= 0.002;
      sideDropRadius -= 0.002;
    }
    eJaw = Math.min(0.78, base.eJaw + 0.08);
  }

  return {
    mode: base.mode,
    length: base.length,
    width: base.width,
    halfL,
    halfW,
    ballRadius,
    ballMass: base.ballMass,
    cornerMouth,
    sideMouth,
    jawProfile: base.jawProfile,
    jawRadius: base.jawRadius,
    muSlide,
    muRoll,
    napBias: base.napBias,
    napLateralCoeff: mode === 'snooker' ? resolveSnookerNapLateralCoeff(snookerNapMode) : 0,
    muSpin: base.muSpin,
    muBallBall: base.muBallBall,
    muCushion: mode === 'snooker' ? 0.14 : 0.2,
    eBall: base.eBall,
    eCushion,
    eJaw,
    eLiner: base.eLiner,
    cushionHeight: ballRadius * (mode === 'snooker' ? 1.38 : 1.27),
    headStringX: base.headStringX,
    footSpotX: base.footSpotX,
    centerSpotX: 0,
    dRadius: base.dRadius,
    condition,
    pockets: buildPockets({
      halfL,
      halfW,
      cornerMouth,
      sideMouth,
      jawRadius: base.jawRadius,
      cornerShelfDepth,
      sideShelfDepth,
      cornerDropRadius,
      sideDropRadius,
      cornerBackDraftDeg: base.cornerBackDraftDeg,
      sideBackDraftDeg: base.sideBackDraftDeg,
    }),
  };
}

export const TABLE_SPECS: Record<GameMode, TableSpec> = {
  chinese8: resolveTableSpec('chinese8', 'tournament'),
  nineBall: resolveTableSpec('nineBall', 'tournament'),
  snooker: resolveTableSpec('snooker', 'tournament'),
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
