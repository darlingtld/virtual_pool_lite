import type { GameMode, PlayerStats, RealismPreset } from '../types/game';

export interface MilestoneDef {
  id: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  icon: string;
}

export const CAREER_MILESTONES: MilestoneDef[] = [
  {
    id: 'first_win',
    titleZh: '首战告捷',
    titleEn: 'First Victory',
    descZh: '赢得首场正规对局单局胜利',
    descEn: 'Win your first competitive frame',
    icon: '🏆',
  },
  {
    id: 'pot_machine',
    titleZh: '百步穿杨',
    titleEn: 'Sharpshooter',
    descZh: '累计正规对局进球达到 50 颗',
    descEn: 'Pot 50 balls in competitive play',
    icon: '🎯',
  },
  {
    id: 'runout_king',
    titleZh: '行云流水',
    titleEn: 'Run-Out Artist',
    descZh: '单杆连续打进 4 颗以上目标球或完成清台',
    descEn: 'Pocket 4+ balls in a single visit or Break & Run',
    icon: '⚡',
  },
  {
    id: 'snooker_50',
    titleZh: '单杆破五十',
    titleEn: 'Half-Century Break',
    descZh: '斯诺克模式打出单杆 50+ 高分',
    descEn: 'Score a 50+ break in 12ft Snooker',
    icon: '🔥',
  },
  {
    id: 'hardcore_win',
    titleZh: '硬核克星',
    titleEn: 'Hardcore Victor',
    descZh: '在「职业模拟」或「VP4 硬核」拟真度下赢下一局',
    descEn: 'Win a frame on Pro Sim or VP4 Hardcore realism',
    icon: '👑',
  },
  {
    id: 'drill_grad',
    titleZh: '训练营毕业',
    titleEn: 'Academy Graduate',
    descZh: '在 9 关专题训练中至少通过 3 关',
    descEn: 'Pass at least 3 curated Drills',
    icon: '🎓',
  },
  {
    id: 'drill_master',
    titleZh: '三星宗师',
    titleEn: '3-Star Mastery',
    descZh: '在任意专题训练中赢得 ★★★ 大师评级',
    descEn: 'Earn ★★★ Mastery on any Drill',
    icon: '★',
  },
  {
    id: 'tour_champ',
    titleZh: '巡回赛大满贯',
    titleEn: 'Tour Grand Slam',
    descZh: '制霸全部 4 站离线生涯巡回赛',
    descEn: 'Win all 4 stops of the Offline Career Tour',
    icon: '🏅',
  },
];

export interface LiveMatchMetrics {
  p0Shots: number;
  p0Pots: number;
  p0Safeties: number;
  p0CurrentVisitPots: number;
  p0LongestRun: number;
  p0BreakAndRuns: number;
  p0VisitedOnlyOnBreak: boolean;
  p1Shots: number;
  p1Pots: number;
}

export function createLiveMatchMetrics(): LiveMatchMetrics {
  return {
    p0Shots: 0,
    p0Pots: 0,
    p0Safeties: 0,
    p0CurrentVisitPots: 0,
    p0LongestRun: 0,
    p0BreakAndRuns: 0,
    p0VisitedOnlyOnBreak: true,
    p1Shots: 0,
    p1Pots: 0,
  };
}

export function getPotAccuracyPct(pots: number, shots: number): number {
  if (shots <= 0) return 0;
  return Math.min(100, Math.round((pots / shots) * 100));
}

export function createDefaultStats(): PlayerStats {
  return {
    framesPlayed: 0,
    framesWon: 0,
    matchesWon: 0,
    shotsTaken: 0,
    potsTotal: 0,
    safetiesPlayed: 0,
    longestRunOut: 0,
    breakAndRuns: 0,
    highestSnookerBreak: 0,
    hardcoreFrameWins: 0,
    winsByMode: { chinese8: 0, nineBall: 0, snooker: 0 },
    milestonesUnlocked: [],
  };
}

export function evaluateMilestones(params: {
  stats: PlayerStats;
  drillStars: Record<string, number>;
  allTourStopsCleared: boolean;
}): MilestoneDef[] {
  const unlocked = new Set(params.stats.milestonesUnlocked);
  const newlyUnlocked: MilestoneDef[] = [];

  const starValues = Object.values(params.drillStars);
  const drillsPassed = starValues.filter((s) => s >= 1).length;
  const hasThreeStar = starValues.some((s) => s >= 3);

  const checks: Record<string, boolean> = {
    first_win: params.stats.framesWon >= 1,
    pot_machine: params.stats.potsTotal >= 50,
    runout_king: params.stats.longestRunOut >= 4 || params.stats.breakAndRuns >= 1,
    snooker_50: params.stats.highestSnookerBreak >= 50,
    hardcore_win: params.stats.hardcoreFrameWins >= 1,
    drill_grad: drillsPassed >= 3,
    drill_master: hasThreeStar,
    tour_champ: params.allTourStopsCleared,
  };

  for (const m of CAREER_MILESTONES) {
    if (!unlocked.has(m.id) && checks[m.id]) {
      unlocked.add(m.id);
      params.stats.milestonesUnlocked.push(m.id);
      newlyUnlocked.push(m);
    }
  }

  return newlyUnlocked;
}

export function isHardcoreRealism(preset: RealismPreset): boolean {
  return preset === 'pro_sim' || preset === 'vp4_hardcore';
}

export function formatModeShort(mode: GameMode, isZh: boolean): string {
  if (mode === 'chinese8') return isZh ? '中式八球' : 'C8';
  if (mode === 'nineBall') return isZh ? '美式9球' : '9-Ball';
  return isZh ? '斯诺克' : 'Snooker';
}
