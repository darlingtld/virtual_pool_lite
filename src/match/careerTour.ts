import type {
  AIDifficulty,
  BreakFormat,
  FeltTheme,
  GameMode,
  PlayerIndex,
  RaceTarget,
  TableConditionPreset,
  VenueId,
} from '../types/game';
export interface CareerStopSpec {
  id: string;
  stopNumber: number;
  venueZh: string;
  venueEn: string;
  subtitleZh: string;
  subtitleEn: string;
  mode: GameMode;
  raceTo: RaceTarget;
  breakFormat: BreakFormat;
  tableCondition: TableConditionPreset;
  feltTheme: FeltTheme;
  venueId: VenueId;
  opponentTier: AIDifficulty;
  shotClock: boolean;
}

export const CAREER_TOUR_STOPS: CareerStopSpec[] = [
  {
    id: 'walnut_hall',
    stopNumber: 1,
    venueZh: '第一站 · 街角胡桃木球馆',
    venueEn: 'Stop 1 · Local Walnut Hall',
    subtitleZh: '中式八球 · 抢 3 局 · 俱乐部慢台 · 对阵 新手阿哲',
    subtitleEn: 'Chinese 8-Ball · Race to 3 · Club Slow · vs "Steady" Leo',
    mode: 'chinese8',
    raceTo: 3,
    breakFormat: 'alternate',
    tableCondition: 'club',
    feltTheme: 'tournament_green',
    venueId: 'walnut_parlor',
    opponentTier: 'novice',
    shotClock: false,
  },
  {
    id: 'city_open',
    stopNumber: 2,
    venueZh: '第二站 · 城市 9 球公开赛',
    venueEn: 'Stop 2 · City 9-Ball Open',
    subtitleZh: '美式 9 球 · 抢 5 局 · 赛级标准台 · 对阵 球房老陈',
    subtitleEn: '9-Ball · Race to 5 · Tournament · vs "Bankshot" Chen',
    mode: 'nineBall',
    raceTo: 5,
    breakFormat: 'alternate',
    tableCondition: 'tournament',
    feltTheme: 'championship_blue',
    venueId: 'brick_pool_hall',
    opponentTier: 'club',
    shotClock: false,
  },
  {
    id: 'national_masters',
    stopNumber: 3,
    venueZh: '第三站 · 全国大师邀请赛',
    venueEn: 'Stop 3 · National Masters',
    subtitleZh: '中式八球 · 抢 5 局 · 职业紧袋 · 45秒限时 · 对阵 职业林飒',
    subtitleEn: 'Chinese 8-Ball · Race to 5 · Pro Tight · 45s Clock · vs "Ice" Lin',
    mode: 'chinese8',
    raceTo: 5,
    breakFormat: 'winner',
    tableCondition: 'pro_tight',
    feltTheme: 'burgundy',
    venueId: 'skyline_loft',
    opponentTier: 'pro',
    shotClock: true,
  },
  {
    id: 'crucible_final',
    stopNumber: 4,
    venueZh: '第四站 · 斯诺克克鲁斯堡决赛',
    venueEn: 'Stop 4 · Crucible Grand Final',
    subtitleZh: '12 尺斯诺克 · 5 局 3 胜 · 职业紧袋 · 45秒限时 · 对阵 大师顾衡',
    subtitleEn: '12ft Snooker · Race to 3 · Pro Tight · 45s Clock · vs "The Surgeon" Gu',
    mode: 'snooker',
    raceTo: 3,
    breakFormat: 'alternate',
    tableCondition: 'pro_tight',
    feltTheme: 'snooker_emerald',
    venueId: 'crucible_arena',
    opponentTier: 'master',
    shotClock: true,
  },
];

export interface CareerProgress {
  clearedStopIds: string[];
}

const CAREER_KEY = 'leaffish_career_v1';

export class CareerTourManager {
  private clearedIds = new Set<string>();

  constructor() {
    this.load();
  }

  public getProgress(): CareerProgress {
    return { clearedStopIds: Array.from(this.clearedIds) };
  }

  public isStopCleared(stopId: string): boolean {
    return this.clearedIds.has(stopId);
  }

  public isStopUnlocked(stopIndex: number): boolean {
    if (stopIndex <= 0) return true;
    const prev = CAREER_TOUR_STOPS[stopIndex - 1];
    return prev ? this.clearedIds.has(prev.id) : true;
  }

  public markStopCleared(stopId: string): boolean {
    const isNew = !this.clearedIds.has(stopId);
    this.clearedIds.add(stopId);
    this.save();
    return isNew;
  }

  public isAllStopsCleared(): boolean {
    return CAREER_TOUR_STOPS.every((s) => this.clearedIds.has(s.id));
  }

  private load(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(CAREER_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<CareerProgress>;
      if (Array.isArray(parsed.clearedStopIds)) {
        for (const id of parsed.clearedStopIds) {
          if (typeof id === 'string') this.clearedIds.add(id);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  private save(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(CAREER_KEY, JSON.stringify(this.getProgress()));
    } catch {
      // Ignore storage errors
    }
  }
}

export interface RaceMatchState {
  raceTo: RaceTarget;
  breakFormat: BreakFormat;
  careerStopId: string | null;
  frameNumber: number;
  currentBreaker: PlayerIndex;
  scores: [number, number];
  matchOver: boolean;
  matchWinner: PlayerIndex | null;
}

export function createRaceMatch(
  raceTo: RaceTarget,
  breakFormat: BreakFormat,
  careerStopId: string | null = null,
  initialBreaker: PlayerIndex = 0
): RaceMatchState {
  return {
    raceTo,
    breakFormat,
    careerStopId,
    frameNumber: 1,
    currentBreaker: initialBreaker,
    scores: [0, 0],
    matchOver: false,
    matchWinner: null,
  };
}

export function recordRaceFrameWin(
  match: RaceMatchState,
  frameWinner: PlayerIndex
): RaceMatchState {
  const nextScores: [number, number] = [match.scores[0], match.scores[1]];
  nextScores[frameWinner] += 1;
  const wonMatch = nextScores[frameWinner] >= match.raceTo;
  const nextBreaker: PlayerIndex =
    match.breakFormat === 'winner'
      ? frameWinner
      : match.currentBreaker === 0
        ? 1
        : 0;
  return {
    ...match,
    scores: nextScores,
    frameNumber: wonMatch ? match.frameNumber : match.frameNumber + 1,
    currentBreaker: nextBreaker,
    matchOver: wonMatch,
    matchWinner: wonMatch ? frameWinner : null,
  };
}

// ==================== OPT-IN 45s SHOT CLOCK + 1x 30s EXTENSION ====================

export const DEFAULT_SHOT_CLOCK_SEC = 45;
export const EXTENSION_BONUS_SEC = 30;

export class ShotClockController {
  public enabled = false;
  public remainingSec = DEFAULT_SHOT_CLOCK_SEC;
  public extensionAvailable = true;
  private lastTickedWholeSec = DEFAULT_SHOT_CLOCK_SEC;

  public resetForNewFrame(enabled: boolean): void {
    this.enabled = enabled;
    this.remainingSec = DEFAULT_SHOT_CLOCK_SEC;
    this.extensionAvailable = true;
    this.lastTickedWholeSec = DEFAULT_SHOT_CLOCK_SEC;
  }

  public resetForNewShot(): void {
    this.remainingSec = DEFAULT_SHOT_CLOCK_SEC;
    this.lastTickedWholeSec = DEFAULT_SHOT_CLOCK_SEC;
  }

  public useExtension(): boolean {
    if (!this.enabled || !this.extensionAvailable) return false;
    this.extensionAvailable = false;
    this.remainingSec += EXTENSION_BONUS_SEC;
    this.lastTickedWholeSec = Math.ceil(this.remainingSec);
    return true;
  }

  /**
   * Advances clock strictly when `isCounting` is true (human AIMING only — paused during STROKE,
   * SIMULATING, REPLAYING, MENU, DECISION, AI_THINKING, BALL_IN_HAND).
   */
  public tick(dt: number, isCounting: boolean): { expired: boolean; beep: boolean } {
    if (!this.enabled || !isCounting) {
      return { expired: false, beep: false };
    }
    this.remainingSec = Math.max(0, this.remainingSec - dt);
    const whole = Math.ceil(this.remainingSec);
    let beep = false;
    if (whole <= 10 && whole > 0 && whole < this.lastTickedWholeSec) {
      this.lastTickedWholeSec = whole;
      beep = true;
    }
    if (this.remainingSec <= 0) {
      return { expired: true, beep: false };
    }
    return { expired: false, beep };
  }
}
