import type {
  AimAssistLevel,
  ChalkWearMode,
  CueModelId,
  CueSlot,
  CueTimbreFamily,
  CueType,
  EquippedCueLoadout,
  GameMode,
  RealismPreset,
  SnookerNapMode,
  StrokeStraightnessMode,
} from '../types/game';

export interface CueProfile {
  type: CueType;
  modelId?: CueModelId;
  timbre?: CueTimbreFamily;
  labelZh: string;
  labelEn: string;
  massKg: number;
  lengthMeters: number;
  /** Velocity transfer efficiency multiplier (1.00 play, 1.14 phenolic break, 1.02 jump) */
  speedScale: number;
  /** Maximum miscue-safe tip radius at 100% fresh chalk */
  maxSafeTipR: number;
  /** Squirt deflection radians per normalized tipX (standard maple 2.5°, LD 1.8°, carbon 1.45°) */
  squirtRadPerNorm: number;
  /** Minimum cue elevation (deg) to initiate a clean slate-bounce jump */
  jumpMinElevDeg: number;
  /** Vertical jump impulse multiplier */
  jumpVyBoost: number;
  tipKind: 'leather' | 'phenolic';
  chalkWearMult: number;
}

export type CueShaftStyle = 'maple' | 'ld_maple' | 'carbon' | 'ash' | 'graphite';
export type CueButtStyle =
  | 'walnut_points'
  | 'turquoise_ebony'
  | 'burgundy_curly'
  | 'obsidian_red'
  | 'ebony_splice'
  | 'master_splice'
  | 'crimson_break'
  | 'midnight_jump';
export type CueWrapStyle = 'linen' | 'leather' | 'wrapless';

export interface CueModelSpec extends CueProfile {
  id: CueModelId;
  slot: CueSlot;
  legalModes: GameMode[];
  nameZh: string;
  nameEn: string;
  craftZh: string;
  craftEn: string;
  tipLabelZh: string;
  tipLabelEn: string;
  timbre: CueTimbreFamily;
  timbreLabelZh: string;
  timbreLabelEn: string;
  squirtDeg: number;
  shaftStyle: CueShaftStyle;
  buttStyle: CueButtStyle;
  wrapStyle: CueWrapStyle;
  ferruleHex: number;
  ferruleMetalness: number;
  tipHex: number;
  jointHex: number;
  tipRadiusMeters: number;
  ferruleLenMeters: number;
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

export const DEFAULT_EQUIPPED_CUES: EquippedCueLoadout = {
  poolPlay: 'classic_maple',
  snookerPlay: 'ash_heritage',
  breakCue: 'thunder_break',
  jumpCue: 'aero_jump',
};

export const CUE_MODELS: Record<CueModelId, CueModelSpec> = {
  classic_maple: {
    id: 'classic_maple',
    modelId: 'classic_maple',
    slot: 'poolPlay',
    type: 'play_cue',
    legalModes: ['chinese8', 'nineBall'],
    labelZh: '打杆',
    labelEn: 'Play Cue',
    nameZh: '经典硬枫木',
    nameEn: 'Classic Hard Maple',
    craftZh: '蜂蜜色硬枫木前肢 · 象牙白先角 · 胡桃木四插角 · 爱尔兰亚麻缠线 · 黄铜中轮',
    craftEn: 'Honey hard-rock maple · Ivory ferrule · 4-point walnut butt · Irish linen wrap · Brass joint',
    tipLabelZh: '中硬皮头 (M)',
    tipLabelEn: 'Medium Leather (M)',
    timbre: 'maple_crisp',
    timbreLabelZh: '清脆木击声',
    timbreLabelEn: 'Crisp Maple Click',
    massKg: 0.54,
    lengthMeters: 1.46,
    speedScale: 1.0,
    maxSafeTipR: 0.78,
    squirtDeg: 2.4,
    squirtRadPerNorm: 2.4 * DEG_TO_RAD,
    jumpMinElevDeg: 28,
    jumpVyBoost: 1.0,
    tipKind: 'leather',
    chalkWearMult: 1.0,
    shaftStyle: 'maple',
    buttStyle: 'walnut_points',
    wrapStyle: 'linen',
    ferruleHex: 0xf4efe2,
    ferruleMetalness: 0.05,
    tipHex: 0x2b6a9e,
    jointHex: 0xc89d4c,
    tipRadiusMeters: 0.0058,
    ferruleLenMeters: 0.022,
  },
  heritage_inlay: {
    id: 'heritage_inlay',
    modelId: 'heritage_inlay',
    slot: 'poolPlay',
    type: 'play_cue',
    legalModes: ['chinese8', 'nineBall'],
    labelZh: '打杆',
    labelEn: 'Play Cue',
    nameZh: '绿松石手工镶嵌',
    nameEn: 'Turquoise Heritage',
    craftZh: '雀眼枫木前肢 · 软皮头 · 乌木绿松石菱形镶嵌 · 银环 · 压花皮把',
    craftEn: 'Birdseye maple · Soft tip · Ebony & turquoise diamond inlays · Silver rings · Embossed leather',
    tipLabelZh: '软皮头 (S)',
    tipLabelEn: 'Soft Leather (S)',
    timbre: 'soft_thud',
    timbreLabelZh: '温润低沉',
    timbreLabelEn: 'Warm Soft Thud',
    massKg: 0.54,
    lengthMeters: 1.46,
    speedScale: 0.99,
    maxSafeTipR: 0.8,
    squirtDeg: 2.2,
    squirtRadPerNorm: 2.2 * DEG_TO_RAD,
    jumpMinElevDeg: 28,
    jumpVyBoost: 1.0,
    tipKind: 'leather',
    chalkWearMult: 0.82,
    shaftStyle: 'maple',
    buttStyle: 'turquoise_ebony',
    wrapStyle: 'leather',
    ferruleHex: 0xf6f3ea,
    ferruleMetalness: 0.05,
    tipHex: 0x245d8c,
    jointHex: 0xd9dee6,
    tipRadiusMeters: 0.0058,
    ferruleLenMeters: 0.022,
  },
  pro_ld_maple: {
    id: 'pro_ld_maple',
    modelId: 'pro_ld_maple',
    slot: 'poolPlay',
    type: 'play_cue',
    legalModes: ['chinese8', 'nineBall'],
    labelZh: '打杆',
    labelEn: 'Play Cue',
    nameZh: '层压低偏职业杆',
    nameEn: 'Pro Laminated LD',
    craftZh: '径向拼接低偏枫木前肢 · 细白先角 · 酒红卷纹无缠光把 · 银环',
    craftEn: 'Radially spliced LD maple · Slim white ferrule · Wrapless burgundy curly maple · Silver rings',
    tipLabelZh: '中硬皮头 (M)',
    tipLabelEn: 'Medium Leather (M)',
    timbre: 'maple_crisp',
    timbreLabelZh: '干脆清亮',
    timbreLabelEn: 'Tight Pro Click',
    massKg: 0.535,
    lengthMeters: 1.46,
    speedScale: 1.01,
    maxSafeTipR: 0.78,
    squirtDeg: 1.8,
    squirtRadPerNorm: 1.8 * DEG_TO_RAD,
    jumpMinElevDeg: 28,
    jumpVyBoost: 1.0,
    tipKind: 'leather',
    chalkWearMult: 0.92,
    shaftStyle: 'ld_maple',
    buttStyle: 'burgundy_curly',
    wrapStyle: 'wrapless',
    ferruleHex: 0xfaf8f2,
    ferruleMetalness: 0.04,
    tipHex: 0x2b6fa8,
    jointHex: 0xd4dae0,
    tipRadiusMeters: 0.0056,
    ferruleLenMeters: 0.017,
  },
  carbon_revo: {
    id: 'carbon_revo',
    modelId: 'carbon_revo',
    slot: 'poolPlay',
    type: 'play_cue',
    legalModes: ['chinese8', 'nineBall'],
    labelZh: '打杆',
    labelEn: 'Play Cue',
    nameZh: '碳纤维大师杆',
    nameEn: 'Apex Carbon 15K',
    craftZh: '哑光黑 15K 碳纤维编织前肢 · 超薄白定位环 · 曜石黑无缠把与绯红细环',
    craftEn: 'Matte 15K carbon-fiber weave · Thin white vault plate · Wrapless obsidian butt & crimson rings',
    tipLabelZh: '硬皮头 (H)',
    tipLabelEn: 'Hard Leather (H)',
    timbre: 'carbon_thock',
    timbreLabelZh: '碳纤沉稳闷脆',
    timbreLabelEn: 'Damped Carbon Thock',
    massKg: 0.53,
    lengthMeters: 1.46,
    speedScale: 1.02,
    maxSafeTipR: 0.76,
    squirtDeg: 1.45,
    squirtRadPerNorm: 1.45 * DEG_TO_RAD,
    jumpMinElevDeg: 28,
    jumpVyBoost: 1.0,
    tipKind: 'leather',
    chalkWearMult: 1.08,
    shaftStyle: 'carbon',
    buttStyle: 'obsidian_red',
    wrapStyle: 'wrapless',
    ferruleHex: 0xf5f5f5,
    ferruleMetalness: 0.05,
    tipHex: 0x1e4e78,
    jointHex: 0xc2c8d2,
    tipRadiusMeters: 0.0056,
    ferruleLenMeters: 0.011,
  },
  ash_heritage: {
    id: 'ash_heritage',
    modelId: 'ash_heritage',
    slot: 'snookerPlay',
    type: 'play_cue',
    legalModes: ['snooker'],
    labelZh: '斯诺克杆',
    labelEn: 'Snooker Cue',
    nameZh: '英式白蜡木传统杆',
    nameEn: 'Sheffield Ash Classic',
    craftZh: '直纹人字箭纹白蜡木前肢 · 9.5mm 黄铜先角 · 手工四插角乌木后把配红木片与铜铭牌',
    craftEn: 'Chevron-grain English ash · 9.5mm brass ferrule · Hand-spliced 4-point ebony butt & brass badge',
    tipLabelZh: '9.5mm 斯诺克皮头',
    tipLabelEn: '9.5mm Snooker Leather',
    timbre: 'ash_brass',
    timbreLabelZh: '白蜡木铜环清鸣',
    timbreLabelEn: 'Bright Ash & Brass Ring',
    massKg: 0.51,
    lengthMeters: 1.46,
    speedScale: 1.0,
    maxSafeTipR: 0.79,
    squirtDeg: 2.3,
    squirtRadPerNorm: 2.3 * DEG_TO_RAD,
    jumpMinElevDeg: 32,
    jumpVyBoost: 1.0,
    tipKind: 'leather',
    chalkWearMult: 0.9,
    shaftStyle: 'ash',
    buttStyle: 'ebony_splice',
    wrapStyle: 'wrapless',
    ferruleHex: 0xd4a648,
    ferruleMetalness: 0.88,
    tipHex: 0x2a699e,
    jointHex: 0xd4a648,
    tipRadiusMeters: 0.00475,
    ferruleLenMeters: 0.012,
  },
  master_ebony_ash: {
    id: 'master_ebony_ash',
    modelId: 'master_ebony_ash',
    slot: 'snookerPlay',
    type: 'play_cue',
    legalModes: ['snooker'],
    labelZh: '斯诺克杆',
    labelEn: 'Snooker Cue',
    nameZh: '乌木插角大师杆',
    nameEn: 'Crucible Master Splice',
    craftZh: '细密箭纹白蜡木 (9.2mm) · 拉丝铜先角 · 乌木蛇纹木深插角配翠绿金线与金徽章',
    craftEn: 'Tight-grain English ash (9.2mm) · Brushed brass ferrule · Ebony emerald/gold splice & medallion',
    tipLabelZh: '9.2mm 竞赛皮头',
    tipLabelEn: '9.2mm Match Leather',
    timbre: 'ash_brass',
    timbreLabelZh: '通透金属清响',
    timbreLabelEn: 'Crisp Brass Resonance',
    massKg: 0.515,
    lengthMeters: 1.46,
    speedScale: 1.01,
    maxSafeTipR: 0.78,
    squirtDeg: 1.9,
    squirtRadPerNorm: 1.9 * DEG_TO_RAD,
    jumpMinElevDeg: 32,
    jumpVyBoost: 1.0,
    tipKind: 'leather',
    chalkWearMult: 0.96,
    shaftStyle: 'ash',
    buttStyle: 'master_splice',
    wrapStyle: 'wrapless',
    ferruleHex: 0xdfb458,
    ferruleMetalness: 0.9,
    tipHex: 0x255b8a,
    jointHex: 0xdfb458,
    tipRadiusMeters: 0.0046,
    ferruleLenMeters: 0.012,
  },
  thunder_break: {
    id: 'thunder_break',
    modelId: 'thunder_break',
    slot: 'breakCue',
    type: 'break_cue',
    legalModes: ['chinese8', 'nineBall'],
    labelZh: '冲球杆',
    labelEn: 'Break Cue',
    nameZh: '酚醛重型冲球杆',
    nameEn: 'Thunder Phenolic Break',
    craftZh: '暗石墨高刚性前肢 · 黑先角 + 琥珀酚醛硬头 · 暗红乌木防滑胶把 · 拉丝钢中轮',
    craftEn: 'Dark graphite stiff shaft · Black ferrule + amber phenolic tip · Crimson anti-slip wrap',
    tipLabelZh: '酚醛硬头',
    tipLabelEn: 'Amber Phenolic',
    timbre: 'phenolic_crack',
    timbreLabelZh: '高爆脆裂冲球声',
    timbreLabelEn: 'High-Energy Phenolic Crack',
    massKg: 0.57,
    lengthMeters: 1.46,
    speedScale: 1.14,
    maxSafeTipR: 0.58,
    squirtDeg: 2.8,
    squirtRadPerNorm: 2.8 * DEG_TO_RAD,
    jumpMinElevDeg: 26,
    jumpVyBoost: 1.0,
    tipKind: 'phenolic',
    chalkWearMult: 0.35,
    shaftStyle: 'graphite',
    buttStyle: 'crimson_break',
    wrapStyle: 'leather',
    ferruleHex: 0x1c1a19,
    ferruleMetalness: 0.12,
    tipHex: 0xc27228,
    jointHex: 0xcbd1d9,
    tipRadiusMeters: 0.0066,
    ferruleLenMeters: 0.022,
  },
  aero_jump: {
    id: 'aero_jump',
    modelId: 'aero_jump',
    slot: 'jumpCue',
    type: 'jump_cue',
    legalModes: ['chinese8', 'nineBall'],
    labelZh: '跳球杆',
    labelEn: 'Jump Cue',
    nameZh: '碳纤短柄跳球杆',
    nameEn: 'Aero Carbon Jump',
    craftZh: '1.06m 碳纤短前肢 · 深色 G10 跳头 · 银色快拆中轮 · 午夜蓝切面短把',
    craftEn: '1.06m carbon short shaft · Dark G10 phenolic tip · Quick-release silver joint · Midnight short butt',
    tipLabelZh: 'G10 跳球硬头',
    tipLabelEn: 'G10 Phenolic Jump',
    timbre: 'phenolic_crack',
    timbreLabelZh: '高频清脆弹跳音',
    timbreLabelEn: 'Sharp G10 Pop',
    massKg: 0.28,
    lengthMeters: 1.06,
    speedScale: 1.02,
    maxSafeTipR: 0.5,
    squirtDeg: 2.4,
    squirtRadPerNorm: 2.4 * DEG_TO_RAD,
    jumpMinElevDeg: 20,
    jumpVyBoost: 1.45,
    tipKind: 'phenolic',
    chalkWearMult: 0.45,
    shaftStyle: 'carbon',
    buttStyle: 'midnight_jump',
    wrapStyle: 'wrapless',
    ferruleHex: 0x20242c,
    ferruleMetalness: 0.15,
    tipHex: 0x16181c,
    jointHex: 0xdce2ea,
    tipRadiusMeters: 0.0064,
    ferruleLenMeters: 0.018,
  },
};

export const CUE_MODEL_LIST: CueModelSpec[] = Object.values(CUE_MODELS);

export function getCueModelsForSlot(slot: CueSlot): CueModelSpec[] {
  return CUE_MODEL_LIST.filter((m) => m.slot === slot);
}

export function sanitizeEquippedCues(raw?: Partial<Record<CueSlot, unknown>> | null): EquippedCueLoadout {
  const pick = (slot: CueSlot, fallback: CueModelId): CueModelId => {
    const val = raw?.[slot];
    if (typeof val === 'string' && val in CUE_MODELS) {
      const spec = CUE_MODELS[val as CueModelId];
      if (spec.slot === slot) return spec.id;
    }
    return fallback;
  };
  return {
    poolPlay: pick('poolPlay', DEFAULT_EQUIPPED_CUES.poolPlay),
    snookerPlay: pick('snookerPlay', DEFAULT_EQUIPPED_CUES.snookerPlay),
    breakCue: pick('breakCue', DEFAULT_EQUIPPED_CUES.breakCue),
    jumpCue: pick('jumpCue', DEFAULT_EQUIPPED_CUES.jumpCue),
  };
}

export function resolveActiveCueModelId(
  cueType: CueType,
  mode: GameMode,
  loadout?: EquippedCueLoadout
): CueModelId {
  const safe = loadout ? sanitizeEquippedCues(loadout) : DEFAULT_EQUIPPED_CUES;
  if (mode === 'snooker') return safe.snookerPlay;
  if (cueType === 'break_cue') return safe.breakCue;
  if (cueType === 'jump_cue') return safe.jumpCue;
  return safe.poolPlay;
}

export function resolveCueModelSpec(modelId?: CueModelId): CueModelSpec {
  if (modelId && modelId in CUE_MODELS) return CUE_MODELS[modelId];
  return CUE_MODELS[DEFAULT_EQUIPPED_CUES.poolPlay];
}

export function resolveCueProfile(
  cueType: CueType = 'play_cue',
  lowDeflectionShaft: boolean = false,
  cueModelId?: CueModelId
): CueProfile {
  if (cueModelId && cueModelId in CUE_MODELS) {
    return CUE_MODELS[cueModelId];
  }
  const base = CUE_PROFILES[cueType] ?? CUE_PROFILES.play_cue;
  if (cueType === 'play_cue' && lowDeflectionShaft) {
    return {
      ...base,
      timbre: 'maple_crisp',
      squirtRadPerNorm: 1.8 * DEG_TO_RAD,
      chalkWearMult: 0.8,
    };
  }
  return {
    ...base,
    timbre: base.tipKind === 'phenolic' ? 'phenolic_crack' : 'maple_crisp',
  };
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
 */
export function computeEffectiveSafeTipRadius(
  chalkLevel: number,
  cueType: CueType = 'play_cue',
  cueModelId?: CueModelId
): number {
  const maxR =
    cueModelId && cueModelId in CUE_MODELS
      ? CUE_MODELS[cueModelId].maxSafeTipR
      : CUE_PROFILES[cueType].maxSafeTipR;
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
  lowDeflectionShaft: boolean = false,
  cueModelId?: CueModelId
): number {
  if (wearMode === 'auto') return 1.0;
  const profile = resolveCueProfile(cueType, lowDeflectionShaft, cueModelId);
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
  snookerNapMode: SnookerNapMode;
  enforceDoubleHit: boolean;
  maxAimAssist: AimAssistLevel;
  showTargetHalos: boolean;
}

export const REALISM_PRESETS: Record<Exclude<RealismPreset, 'custom'>, RealismPresetBundle> = {
  club: {
    strokeStraightness: 'off',
    chalkWearMode: 'auto',
    snookerNapMode: 'off',
    enforceDoubleHit: false,
    maxAimAssist: 'full',
    showTargetHalos: true,
  },
  pro_sim: {
    strokeStraightness: 'mild',
    chalkWearMode: 'manual',
    snookerNapMode: 'standard',
    enforceDoubleHit: true,
    maxAimAssist: 'ghost',
    showTargetHalos: true,
  },
  vp4_hardcore: {
    strokeStraightness: 'strict',
    chalkWearMode: 'manual_steep',
    snookerNapMode: 'tournament',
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
