import type { GameMode } from '../types/game';
import { CAREER_TOUR_STOPS, type CareerStopSpec } from '../match/careerTour';
import { CORE_DRILLS, type DrillDefinition } from '../practice/drills';

export interface LobbySummary {
  nextCareerStop: CareerStopSpec;
  careerClearedCount: number;
  careerTotalCount: number;
  allCareerCleared: boolean;
  recommendedDrill: DrillDefinition;
  totalDrillStars: number;
  maxDrillStars: number;
}

export function buildLobbySummary(
  mode: GameMode,
  clearedStopIds: string[],
  drillStars: Record<string, number>
): LobbySummary {
  const clearedSet = new Set(clearedStopIds);
  const careerTotalCount = CAREER_TOUR_STOPS.length;
  const careerClearedCount = CAREER_TOUR_STOPS.filter((s) => clearedSet.has(s.id)).length;
  const allCareerCleared = careerClearedCount >= careerTotalCount;

  let nextCareerStop = CAREER_TOUR_STOPS[careerTotalCount - 1];
  for (let i = 0; i < CAREER_TOUR_STOPS.length; i++) {
    const stop = CAREER_TOUR_STOPS[i];
    const unlocked = i === 0 || clearedSet.has(CAREER_TOUR_STOPS[i - 1].id);
    if (unlocked && !clearedSet.has(stop.id)) {
      nextCareerStop = stop;
      break;
    }
  }

  let totalDrillStars = 0;
  for (const d of CORE_DRILLS) {
    const raw = drillStars[d.id] ?? 0;
    totalDrillStars += Math.max(0, Math.min(3, Math.floor(raw)));
  }

  const modeDrills = CORE_DRILLS.filter((d) => d.mode === mode);
  const recommendedDrill =
    modeDrills.find((d) => (drillStars[d.id] ?? 0) <= 0) ??
    modeDrills.find((d) => (drillStars[d.id] ?? 0) < 3) ??
    modeDrills[0] ??
    CORE_DRILLS[0];

  return {
    nextCareerStop,
    careerClearedCount,
    careerTotalCount,
    allCareerCleared,
    recommendedDrill,
    totalDrillStars,
    maxDrillStars: CORE_DRILLS.length * 3,
  };
}
