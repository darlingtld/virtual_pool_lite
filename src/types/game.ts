export type GameMode = 'chinese8' | 'nineBall' | 'snooker';

export type AIDifficulty = 'novice' | 'club' | 'pro' | 'master';

export type OpponentType = 'ai' | 'local_2p';

export type StrokeMode = 'vp4_stroke' | 'charge_bar';

export type FeltTheme =
  | 'tournament_green'
  | 'championship_blue'
  | 'snooker_emerald'
  | 'burgundy';

export type VenueId =
  | 'walnut_parlor'
  | 'skyline_loft'
  | 'crucible_arena'
  | 'brick_pool_hall'
  | 'timber_studio';

export type CueSlot = 'poolPlay' | 'snookerPlay' | 'breakCue' | 'jumpCue';

export type CueModelId =
  | 'classic_maple'
  | 'heritage_inlay'
  | 'pro_ld_maple'
  | 'carbon_revo'
  | 'ash_heritage'
  | 'master_ebony_ash'
  | 'thunder_break'
  | 'aero_jump';

export type CueTimbreFamily =
  | 'maple_crisp'
  | 'soft_thud'
  | 'carbon_thock'
  | 'ash_brass'
  | 'phenolic_crack';

export interface EquippedCueLoadout {
  poolPlay: CueModelId;
  snookerPlay: CueModelId;
  breakCue: CueModelId;
  jumpCue: CueModelId;
}
export type AimAssistLevel = 'full' | 'ghost' | 'off';
export type TableConditionPreset = 'club' | 'tournament' | 'pro_tight';

export type ClothSpeedSetting = 'slow' | 'standard' | 'fast';

export type PocketTightnessSetting = 'club' | 'standard' | 'pro_tight';

export type RealismPreset = 'club' | 'pro_sim' | 'vp4_hardcore' | 'custom';

export type StrokeStraightnessMode = 'off' | 'mild' | 'strict';

export type ChalkWearMode = 'auto' | 'manual' | 'manual_steep';

export type SnookerNapMode = 'off' | 'standard' | 'tournament';

export type CueType = 'play_cue' | 'break_cue' | 'jump_cue';

export type ReplayCameraMode = 'replay_stance' | 'replay_pocket' | 'replay_overhead';

export type CameraMode =
  | 'aim'
  | 'target_sight'
  | 'walk'
  | 'overhead'
  | 'follow'
  | ReplayCameraMode;

export type Language = 'zh' | 'en';

export type PlayerIndex = 0 | 1;

export type BallKind =
  | 'cue'
  | 'solid'
  | 'stripe'
  | 'eight'
  | 'nine'
  | 'red'
  | 'yellow'
  | 'green'
  | 'brown'
  | 'blue'
  | 'pink'
  | 'black';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface BallState {
  id: number;
  number: number; // 0 = cue; 1-15 pool; snooker: 1=red, 2=yellow, 3=green, 4=brown, 5=blue, 6=pink, 7=black
  kind: BallKind;
  colorHex: number;
  points: number; // snooker point value (0 for pool)
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  wx: number; // angular velocity rad/s
  wy: number;
  wz: number;
  qx: number; // orientation quaternion
  qy: number;
  qz: number;
  qw: number;
  pocketed: boolean;
  pocketIndex: number; // -1 if on table, 0..5 if pocketed
  active: boolean; // false once fully settled in pocket
}

export interface CueStrike {
  /** Horizontal aim yaw in radians: 0 = +x, +PI/2 = +z */
  yaw: number;
  /** Cue elevation angle in degrees (2..78) */
  elevationDeg: number;
  /** Initial cue-ball target speed in m/s (0.15..11.5) */
  speed: number;
  /** Horizontal tip offset normalized to ball radius (-0.85..+0.85, + = right English) */
  tipX: number;
  /** Vertical tip offset normalized to ball radius (-0.85..+0.85, + = topspin/follow) */
  tipY: number;
  /** Active cue type from Cue Kit (defaults to play_cue) */
  cueType?: CueType;
  /** Specific Cue Model equipped in the active slot */
  cueModelId?: CueModelId;
  /** Optional low-deflection shaft flag for Play Cue (reduces squirt from 2.5 deg to 1.8 deg) */
  lowDeflectionShaft?: boolean;
  /** Effective miscue-safe tip radius after Chalk Wear & Cue Kit scaling (defaults to 0.78) */
  safeTipRadius?: number;
  /** When true, striking flat inside the Double-Hit hazard zone records a Double-Hit foul */
  enforceDoubleHit?: boolean;
  /** When true (aim preview), disables RNG yaw scatter on miscues so preview lines never flicker */
  deterministicPreview?: boolean;
}
export interface PocketSpec {
  index: number;
  name: string;
  /** Pocket mouth center on playing surface */
  x: number;
  z: number;
  /** Midpoint of the two jaw noses (mouth line origin) */
  mouthX: number;
  mouthZ: number;
  /** Unit vector pointing from mouth line into pocket throat/basket */
  inX: number;
  inZ: number;
  /** Slate shelf depth from mouth line to curved drop lip (meters) */
  shelfDepth: number;
  /** Circular slate drop opening center */
  dropX: number;
  dropZ: number;
  /** Circular slate drop opening radius */
  dropRadius: number;
  /** Semicircular back liner center & radius */
  linerX: number;
  linerZ: number;
  linerRadius: number;
  /** Vertical back-draft angle (radians) directing sub-rim liner hits downward */
  backDraftRad: number;
  /** Corner vs side pocket */
  kind: 'corner' | 'side';
}

export interface TableSpec {
  mode: GameMode;
  /** Playing surface length along X (meters) */
  length: number;
  /** Playing surface width along Z (meters) */
  width: number;
  halfL: number;
  halfW: number;
  ballRadius: number;
  ballMass: number;
  cornerMouth: number;
  sideMouth: number;
  jawProfile: 'rounded' | 'beveled';
  jawRadius: number;
  muSlide: number;
  muRoll: number;
  napBias: number; // Snooker directional cloth nap along +x
  /** Snooker slow-roll (<0.55 m/s) lateral grain drift coefficient toward +x */
  napLateralCoeff?: number;
  muSpin: number;
  muBallBall: number;
  muCushion?: number;
  eBall: number;
  eCushion: number;
  /** Hard rubber jaw-facing restitution (typically higher than cushion) */
  eJaw: number;
  /** Damped pocket back-liner restitution */
  eLiner: number;
  cushionHeight: number;
  headStringX: number; // baulk line / head string X
  footSpotX: number;
  centerSpotX: number;
  dRadius: number; // >0 for snooker D-zone
  condition: TableConditionPreset;
  pockets: PocketSpec[];
}

export interface ImpactEvent {
  type:
    | 'cue_hit'
    | 'cue_hit_phenolic'
    | 'miscue'
    | 'ball_ball'
    | 'cushion'
    | 'jaw'
    | 'liner'
    | 'pocket'
    | 'slate_bounce';
  time: number;
  ballA: number;
  ballB?: number;
  pocketIndex?: number;
  cueTimbre?: CueTimbreFamily;
  speed: number;
  /** Tangential contact surface slip speed (m/s) for spin-cut acoustic shear coloration */
  spinSlip?: number;
  /** True when a potted ball rattled a pocket jaw prior to dropping */
  jawRattled?: boolean;
  x: number;
  z: number;
}

export interface ShotEvents {
  cueHit: boolean;
  miscue: boolean;
  firstContactBallId: number | null;
  firstContactCuePos?: { x: number; z: number } | null;
  pottedBalls: Array<{ ballId: number; pocketIndex: number; time: number }>;
  cushionContactsAfterContact: Set<number>;
  allCushionContacts: Set<number>;
  /** Distinct object ball IDs whose center crossed behind headStringX during the shot (WPA 3-Point Break) */
  headStringCrossings?: Set<number>;
  cueBallScratched: boolean;
  jumpedOffTable: number[];
  doubleHit?: boolean;
  doubleHitFoul?: boolean;
  touchingBallIds?: number[];
  touchingBallMoved?: boolean;
  impacts: ImpactEvent[];
  duration: number;
}

export interface DecisionChoice {
  id: string;
  labelZh: string;
  labelEn: string;
  descriptionZh?: string;
  descriptionEn?: string;
}

export interface PendingDecision {
  kind: 'illegal_break' | 'push_out' | 'push_out_response' | 'snooker_foul' | 'concede_prompt';
  titleZh: string;
  titleEn: string;
  detailZh: string;
  detailEn: string;
  forPlayer: PlayerIndex;
  choices: DecisionChoice[];
}

export interface TurnDecision {
  nextPlayer: PlayerIndex;
  foul: boolean;
  foulReasonZh?: string;
  foulReasonEn?: string;
  ballInHand: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere';
  reSpottedBallIds: number[];
  pendingDecision?: PendingDecision;
  frameOver: boolean;
  winner?: PlayerIndex;
  winReasonZh?: string;
  winReasonEn?: string;
  bannerZh?: string;
  bannerEn?: string;
}

export interface PlayerHudInfo {
  nameZh: string;
  nameEn: string;
  score: number;
  group?: 'open' | 'solid' | 'stripe' | 'eight';
  consecutiveFouls?: number;
  framesWon: number;
  currentBreak?: number;
  highestBreak?: number;
}

export interface HudSnapshot {
  mode: GameMode;
  activePlayer: PlayerIndex;
  players: [PlayerHudInfo, PlayerHudInfo];
  statusTextZh: string;
  statusTextEn: string;
  phaseHintZh: string;
  phaseHintEn: string;
  targetDescriptionZh: string;
  targetDescriptionEn: string;
  legalTargetIds: number[];
  needsPocketCall: boolean;
  calledPocketIndex: number | null;
  needsColorNomination: boolean;
  nominatedColorNumber: number | null;
  isFreeBall: boolean;
  ballInHand: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere';
  snookerRemainingPoints?: number;
  canConcede?: boolean;
  frameOver: boolean;
  winner?: PlayerIndex;
  winReasonZh?: string;
  winReasonEn?: string;
}

export type SessionKind = 'match' | 'practice' | 'drill';

export type GamePhase =
  | 'LOBBY'
  | 'MENU'
  | 'BALL_IN_HAND'
  | 'LAYOUT_EDIT'
  | 'AIMING'
  | 'STROKE'
  | 'SIMULATING'
  | 'REPLAYING'
  | 'DECISION'
  | 'AI_THINKING'
  | 'FRAME_OVER';
export type RaceTarget = 1 | 3 | 5 | 7 | 9;

export type BreakFormat = 'alternate' | 'winner';

export type AIPace = 'normal' | 'fast';

export interface GameSettings {
  mode: GameMode;
  opponentType: OpponentType;
  aiDifficulty: AIDifficulty;
  aiPace: AIPace;
  raceTo: RaceTarget;
  breakFormat: BreakFormat;
  shotClockEnabled: boolean;
  feltTheme: FeltTheme;
  venueId: VenueId;
  equippedCues: EquippedCueLoadout;
  tableCondition: TableConditionPreset;
  clothSpeedOverride: ClothSpeedSetting | null;
  pocketTightnessOverride: PocketTightnessSetting | null;
  realismPreset: RealismPreset;
  strokeStraightness: StrokeStraightnessMode;
  chalkWearMode: ChalkWearMode;
  showTargetHalos: boolean;
  enforceDoubleHit: boolean;
  strokeMode: StrokeMode;
  snookerNapMode: SnookerNapMode;
  aimAssist: AimAssistLevel;
  sensitivity: number; // 0.15..2.4
  soundEnabled: boolean;
  ambienceEnabled: boolean;
  roomPresenceEnabled: boolean;
  cameraPresenceEnabled: boolean;
  language: Language;
}

export interface PlayerStats {
  framesPlayed: number;
  framesWon: number;
  matchesWon: number;
  shotsTaken: number;
  potsTotal: number;
  safetiesPlayed: number;
  longestRunOut: number;
  breakAndRuns: number;
  highestSnookerBreak: number;
  hardcoreFrameWins: number;
  winsByMode: Record<GameMode, number>;
  milestonesUnlocked: string[];
}
