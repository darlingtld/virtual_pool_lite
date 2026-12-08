export type GameMode = 'chinese8' | 'nineBall' | 'snooker';

export type AIDifficulty = 'novice' | 'club' | 'pro' | 'master';

export type OpponentType = 'ai' | 'local_2p';

export type StrokeMode = 'vp4_stroke' | 'charge_bar';

export type FeltTheme =
  | 'tournament_green'
  | 'championship_blue'
  | 'snooker_emerald'
  | 'burgundy';

export type AimAssistLevel = 'full' | 'ghost' | 'off';

export type CameraMode = 'aim' | 'walk' | 'overhead' | 'follow';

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
}

export interface PocketSpec {
  index: number;
  name: string;
  /** Pocket mouth center on playing surface */
  x: number;
  z: number;
  /** Drop center (slightly recessed into rail) */
  dropX: number;
  dropZ: number;
  /** Drop radius */
  dropRadius: number;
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
  muSpin: number;
  muBallBall: number;
  eBall: number;
  eCushion: number;
  cushionHeight: number;
  headStringX: number; // baulk line / head string X
  footSpotX: number;
  centerSpotX: number;
  dRadius: number; // >0 for snooker D-zone
  pockets: PocketSpec[];
}

export interface ImpactEvent {
  type: 'cue_hit' | 'miscue' | 'ball_ball' | 'cushion' | 'jaw' | 'pocket';
  time: number;
  ballA: number;
  ballB?: number;
  pocketIndex?: number;
  speed: number;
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
  cueBallScratched: boolean;
  jumpedOffTable: number[];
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

export type GamePhase =
  | 'MENU'
  | 'BALL_IN_HAND'
  | 'AIMING'
  | 'STROKE'
  | 'SIMULATING'
  | 'DECISION'
  | 'AI_THINKING'
  | 'FRAME_OVER';

export interface GameSettings {
  mode: GameMode;
  opponentType: OpponentType;
  aiDifficulty: AIDifficulty;
  feltTheme: FeltTheme;
  strokeMode: StrokeMode;
  aimAssist: AimAssistLevel;
  sensitivity: number; // 0.3..2.5
  soundEnabled: boolean;
  language: Language;
}

export interface PlayerStats {
  framesPlayed: number;
  framesWon: number;
  highestSnookerBreak: number;
  potsTotal: number;
  winsByMode: Record<GameMode, number>;
}
