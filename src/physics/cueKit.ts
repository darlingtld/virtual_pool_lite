import type {
  AimAssistLevel,
  ChalkWearMode,
  CueType,
  GameMode,
  RealismPreset,
  StrokeStraightnessMode,
} from '../types/game';

export interface CueProfile {
  type: CueType;
  labelZh: string;
  labelEn: string;
  massKg: number;
  lengthMeters: number;
  /** Velocity transfer efficiency multiplier (1.00 play, 1.14 phenolic break, 1.02 jump) */
  speedScale: number;
  /** Maximum miscue-safe tip radius at 100% fresh chalk */
  maxSafeTipR: number;
  /** Squirt deflection radians per normalized tipX (standard maple 2.5°, LD 1.8°) */
  squirtRadPerNorm: number;
  /** Minimum cue elevation (deg) to initiate a clean slate-bounce jump */
  jumpMinElevDeg: number;
  /** Vertical jump impulse multiplier */
  jumpVyBoost: number;
  tipKind: 'leather' | 'phenolic';
  chalkWearMult: number;
}

const DEG_TO_RAD = Math.PI / 180;

export const CUE_PROFILES: Record<CueType, CueProfile> = {
  play_cue: {
    type: 'play_cue',
    labelZh: '打杆',
    labelEn: 'Play Cue',
    massKg: 0.54,
    lengthMeters: 1.46,
    speedScale: 1.0,
    maxSafeTipR: 0.78,
    squirtRadPerNorm: 2.5 * DEG_TO_RAD,
    jumpMinElevDeg: 28,
    jumpVyBoost: 1.0,
    tipKind: 'leather',
    chalkWearMult: 1.0,
  },
  break_cue: {
    type: 'break_cue',
    labelZh: '冲球杆',
    labelEn: 'Break Cue',
    massKg: 0.57,
    lengthMeters: 1.46,
    speedScale: 1.14,
    maxSafeTipR: 0.58,
    squirtRadPerNorm: 2.8 * DEG_TO_RAD,
    jumpMinElevDeg: 26,
    jumpVyBoost: 1.0,
    tipKind: 'phenolic',
    chalkWearMult: 0.35,
  },
  jump_cue: {
    type: 'jump_cue',
    labelZh: '跳球杆',
    labelEn: 'Jump Cue',
    massKg: 0.28,
    lengthMeters: 1.06,
    speedScale: 1.02,
    maxSafeTipR: 0.5,
    squirtRadPerNorm: 2.4 * DEG_TO_RAD,
    jumpMinElevDeg: 20,
    jumpVyBoost: 1.45,
    tipKind: 'phenolic',
    chalkWearMult: 0.45,
  },
};

export function resolveCueProfile(
  cueType: CueType = 'play_cue',
  lowDeflectionShaft: boolean = false
): CueProfile {
  const base = CUE_PROFILES[cueType] ?? CUE_PROFILES.play_cue;
  if (cueType === 'play_cue' && lowDeflectionShaft) {
    return {
      ...base,
      squirtRadPerNorm: 1.8 * DEG_TO_RAD,
      chalkWearMult: 0.8,
    };
  }
  return base;
}

/**
 * WPBSA Snooker rules forbid Break and Jump cues — only the ash Play Cue is legal.
 */
export function getLegalCuesForMode(mode: GameMode): CueType[] {
  if (mode === 'snooker') return ['play_cue'];
  return ['play_cue', 'break_cue', 'jump_cue'];
}

/**
 * Computes effective miscue-safe tip radius (normalized to ball radius) given current chalk level (0..1).
 * Above 45% chalk: full cue maxSafeTipR (0.78R on Play Cue).
 * Below 45% chalk: shrinks smoothly toward center down to 0.42R so center-ball hits remain safe while
 * heavy English visibly enters the miscue danger zone.
 */
export function computeEffectiveSafeTipRadius(
  chalkLevel: number,
  cueType: CueType = 'play_cue'
): number {
  const maxR = CUE_PROFILES[cueType].maxSafeTipR;
  const c = Math.max(0, Math.min(1, chalkLevel));
  if (c >= 0.45) return maxR;
  const minR = Math.min(0.42, maxR);
  const t = c / 0.45;
  return minR + (maxR - minR) * t;
}

/**
 * Computes post-shot chalk level after striking with (tipX, tipY) under the active ChalkWearMode.
 */
export function applyChalkWear(
  chalkLevel: number,
  tipX: number,
  tipY: number,
  wearMode: ChalkWearMode,
  cueType: CueType = 'play_cue',
  lowDeflectionShaft: boolean = false
): number {
  if (wearMode === 'auto') return 1.0;
  const profile = resolveCueProfile(cueType, lowDeflectionShaft);
  const tipNorm = Math.min(0.85, Math.hypot(tipX, tipY));
  // Center hit -8%, medium spin -16%, extreme spin -28%
  const baseLoss = tipNorm < 0.18 ? 0.08 : tipNorm < 0.48 ? 0.16 : 0.28;
  const modeMult = wearMode === 'manual_steep' ? 1.4 : 1.0;
  const loss = baseLoss * modeMult * profile.chalkWearMult;
  return Math.max(0, chalkLevel - loss);
}

export interface RealismPresetBundle {
  strokeStraightness: StrokeStraightnessMode;
  chalkWearMode: ChalkWearMode;
  enforceDoubleHit: boolean;
  maxAimAssist: AimAssistLevel;
  showTargetHalos: boolean;
}

export const REALISM_PRESETS: Record<Exclude<RealismPreset, 'custom'>, RealismPresetBundle> = {
  club: {
    strokeStraightness: 'off',
    chalkWearMode: 'auto',
    enforceDoubleHit: false,
    maxAimAssist: 'full',
    showTargetHalos: true,
  },
  pro_sim: {
    strokeStraightness: 'mild',
    chalkWearMode: 'manual',
    enforceDoubleHit: true,
    maxAimAssist: 'ghost',
    showTargetHalos: true,
  },
  vp4_hardcore: {
    strokeStraightness: 'strict',
    chalkWearMode: 'manual_steep',
    enforceDoubleHit: true,
    maxAimAssist: 'off',
    showTargetHalos: false,
  },
};

export function clampAimAssistForPreset(
  requested: AimAssistLevel,
  preset: RealismPreset
): AimAssistLevel {
  if (preset === 'custom' || preset === 'club') return requested;
  const cap = REALISM_PRESETS[preset].maxAimAssist;
  if (cap === 'off') return 'off';
  if (cap === 'ghost' && requested === 'full') return 'ghost';
  return requested;
}

export interface StrokeStraightnessResult {
  /** 0..100 straightness score (100 inside deadzone) */
  straightnessPct: number;
  /** Directional aim error in radians (+ = pushed right, - = pulled left) */
  yawErrorRad: number;
  /** Unintended horizontal tip offset shift (-0.18..+0.18) */
  tipXError: number;
  /** Excess drift angle in degrees (signed, for post-shot telemetry badge) */
  errorDeg: number;
}

/**
 * Evaluates lateral mouse drift strictly during forward VP4 push-pull delivery.
 * Inside deadzone -> 0 error (100% straightness). Outside deadzone -> smooth ramp to preset cap.
 */
export function evaluateStrokeStraightness(
  lateralPx: number,
  forwardPx: number,
  mode: StrokeStraightnessMode
): StrokeStraightnessResult {
  if (mode === 'off' || forwardPx < 8) {
    return { straightnessPct: 100, yawErrorRad: 0, tipXError: 0, errorDeg: 0 };
  }
  const deadzoneDeg = mode === 'strict' ? 3.5 : 7.0;
  const maxErrDeg = mode === 'strict' ? 2.5 : 1.2;
  const rawAngleDeg = (Math.atan2(Math.abs(lateralPx), Math.max(8, forwardPx)) * 180) / Math.PI;
  const sign = lateralPx >= 0 ? 1 : -1;

  if (rawAngleDeg <= deadzoneDeg) {
    const pct = Math.round(100 - (rawAngleDeg / deadzoneDeg) * 3);
    return { straightnessPct: Math.max(97, pct), yawErrorRad: 0, tipXError: 0, errorDeg: 0 };
  }

  const excessDeg = rawAngleDeg - deadzoneDeg;
  // Smooth saturating ramp reaching max error around ~22° crooked push
  const norm = Math.min(1, Math.pow(excessDeg / 18, 1.15));
  const errorDeg = sign * maxErrDeg * norm;
  const yawErrorRad = (errorDeg * Math.PI) / 180;
  const tipXError = sign * norm * (mode === 'strict' ? 0.16 : 0.09);
  const straightnessPct = Math.max(45, Math.round(97 - norm * 52));
  return { straightnessPct, yawErrorRad, tipXError, errorDeg };
}
