import { describe, expect, it } from 'vitest';
import { buildLobbySummary } from '../src/ui/lobbyModel';
import { CAREER_TOUR_STOPS } from '../src/match/careerTour';
import { CORE_DRILLS } from '../src/practice/drills';

describe('Mode Entry Lobby Summary Model', () => {
  it('defaults to Stop 1 and mode-matched drills on a clean profile', () => {
    const c8 = buildLobbySummary('chinese8', [], {});
    expect(c8.nextCareerStop.id).toBe('walnut_hall');
    expect(c8.careerClearedCount).toBe(0);
    expect(c8.careerTotalCount).toBe(CAREER_TOUR_STOPS.length);
    expect(c8.allCareerCleared).toBe(false);
    expect(c8.recommendedDrill.mode).toBe('chinese8');
    expect(c8.totalDrillStars).toBe(0);
    expect(c8.maxDrillStars).toBe(CORE_DRILLS.length * 3);

    const nine = buildLobbySummary('nineBall', [], {});
    expect(nine.recommendedDrill.mode).toBe('nineBall');

    const snooker = buildLobbySummary('snooker', [], {});
    expect(snooker.recommendedDrill.mode).toBe('snooker');
  });

  it('advances career stop sequentially and falls back to the final stop when all cleared', () => {
    const mid = buildLobbySummary('nineBall', ['walnut_hall', 'city_open'], {});
    expect(mid.careerClearedCount).toBe(2);
    expect(mid.allCareerCleared).toBe(false);
    expect(mid.nextCareerStop.id).toBe('national_masters');

    const allIds = CAREER_TOUR_STOPS.map((s) => s.id);
    const done = buildLobbySummary('chinese8', allIds, {});
    expect(done.careerClearedCount).toBe(4);
    expect(done.allCareerCleared).toBe(true);
    expect(done.nextCareerStop.id).toBe('crucible_final');
  });

  it('advances recommended drill within the selected mode and clamps star totals to 0..3', () => {
    const nineDrills = CORE_DRILLS.filter((d) => d.mode === 'nineBall');
    expect(nineDrills.length).toBeGreaterThanOrEqual(2);

    const afterFirstPass = buildLobbySummary('nineBall', [], {
      [nineDrills[0].id]: 2,
    });
    expect(afterFirstPass.recommendedDrill.id).toBe(nineDrills[1].id);
    expect(afterFirstPass.totalDrillStars).toBe(2);

    // When all drills in mode have >=1 star but one is below 3 stars, suggest the sub-mastery drill
    const partialMasteryStars: Record<string, number> = {};
    nineDrills.forEach((d, idx) => {
      partialMasteryStars[d.id] = idx === 0 ? 3 : 2;
    });
    const refine = buildLobbySummary('nineBall', [], partialMasteryStars);
    expect(refine.recommendedDrill.id).toBe(nineDrills[1].id);

    // Out-of-range star counts are clamped safely to [0, 3]
    const clamped = buildLobbySummary('chinese8', [], {
      [CORE_DRILLS[0].id]: 9,
      [CORE_DRILLS[1].id]: -4,
    });
    expect(clamped.totalDrillStars).toBe(3);
  });
});
