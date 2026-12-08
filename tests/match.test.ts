import { describe, expect, it } from 'vitest';
import { AI_PERSONAS, getAIThinkDurationSec } from '../src/ai/aiPersonas';
import {
  CAREER_TOUR_STOPS,
  CareerTourManager,
  createRaceMatch,
  DEFAULT_SHOT_CLOCK_SEC,
  EXTENSION_BONUS_SEC,
  recordRaceFrameWin,
  ShotClockController,
} from '../src/match/careerTour';
import {
  CAREER_MILESTONES,
  createDefaultStats,
  evaluateMilestones,
  getPotAccuracyPct,
} from '../src/match/MatchStats';

describe('Milestone 4: Race-to-N, AI Personas, 4-Stop Career Tour, Shot Clock & Milestones', () => {
  it('advances Race-to-N scores, Alternate vs Winner Break, and detects Match Win', () => {
    let alt = createRaceMatch(3, 'alternate', null, 0);
    alt = recordRaceFrameWin(alt, 0);
    expect(alt.scores).toEqual([1, 0]);
    expect(alt.currentBreaker).toBe(1);
    expect(alt.matchOver).toBe(false);

    alt = recordRaceFrameWin(alt, 0);
    expect(alt.currentBreaker).toBe(0);
    alt = recordRaceFrameWin(alt, 0);
    expect(alt.matchOver).toBe(true);
    expect(alt.matchWinner).toBe(0);

    let winBrk = createRaceMatch(3, 'winner', null, 0);
    winBrk = recordRaceFrameWin(winBrk, 1);
    expect(winBrk.currentBreaker).toBe(1);
    winBrk = recordRaceFrameWin(winBrk, 1);
    expect(winBrk.currentBreaker).toBe(1);
  });

  it('defines 4 distinct named AI personas with strictly increasing safety propensity and fast pace option', () => {
    expect(AI_PERSONAS.novice.safetyPropensity).toBeLessThan(AI_PERSONAS.club.safetyPropensity);
    expect(AI_PERSONAS.club.safetyPropensity).toBeLessThan(AI_PERSONAS.pro.safetyPropensity);
    expect(AI_PERSONAS.pro.safetyPropensity).toBeLessThan(AI_PERSONAS.master.safetyPropensity);
    expect(getAIThinkDurationSec('fast')).toBeLessThan(getAIThinkDurationSec('normal'));
  });

  it('progressively unlocks the 4-Stop Offline Career Tour upon clearing each stop', () => {
    expect(CAREER_TOUR_STOPS).toHaveLength(4);
    const tour = new CareerTourManager();
    expect(tour.isStopUnlocked(0)).toBe(true);
    expect(tour.isStopUnlocked(1)).toBe(false);

    tour.markStopCleared(CAREER_TOUR_STOPS[0].id);
    expect(tour.isStopUnlocked(1)).toBe(true);
    expect(tour.isStopUnlocked(2)).toBe(false);

    for (const s of CAREER_TOUR_STOPS) tour.markStopCleared(s.id);
    expect(tour.isAllStopsCleared()).toBe(true);
  });

  it('runs 45s Shot Clock strictly when counting, grants 1x 30s extension per frame, and fires timeout cleanly', () => {
    const clk = new ShotClockController();
    clk.resetForNewFrame(true);
    expect(clk.remainingSec).toBe(DEFAULT_SHOT_CLOCK_SEC);

    // Paused (e.g. during STROKE / REPLAYING / MENU) must not advance clock
    const paused = clk.tick(10, false);
    expect(paused.expired).toBe(false);
    expect(clk.remainingSec).toBe(DEFAULT_SHOT_CLOCK_SEC);

    // Tick down from 45s -> 10.5s (quiet), then cross 10s -> 9.5s (beep!)
    expect(clk.tick(34.5, true).beep).toBe(false);
    const beepTick = clk.tick(1.0, true);
    expect(beepTick.beep).toBe(true);

    // 1x 30s Extension succeeds once, rejected second time in same frame
    expect(clk.useExtension()).toBe(true);
    expect(clk.remainingSec).toBeCloseTo(9.5 + EXTENSION_BONUS_SEC, 2);
    expect(clk.useExtension()).toBe(false);

    // Count down to 0 -> expired!
    const end = clk.tick(45, true);
    expect(end.expired).toBe(true);
    expect(clk.remainingSec).toBe(0);
  });

  it('evaluates all 8 Career Milestones and computes Pot Accuracy accurately', () => {
    expect(CAREER_MILESTONES).toHaveLength(8);
    expect(getPotAccuracyPct(15, 20)).toBe(75);
    expect(getPotAccuracyPct(0, 0)).toBe(0);

    const stats = createDefaultStats();
    stats.framesWon = 1;
    stats.potsTotal = 55;
    stats.longestRunOut = 5;
    stats.highestSnookerBreak = 62;
    stats.hardcoreFrameWins = 1;

    const unlocked = evaluateMilestones({
      stats,
      drillStars: { stun_line: 3, classic_cuts: 2, snooker_long: 1 },
      allTourStopsCleared: true,
    });
    expect(unlocked).toHaveLength(8);
    expect(stats.milestonesUnlocked).toHaveLength(8);

    // Second evaluation must be idempotent (zero duplicate unlocks)
    const second = evaluateMilestones({
      stats,
      drillStars: { stun_line: 3, classic_cuts: 2, snooker_long: 1 },
      allTourStopsCleared: true,
    });
    expect(second).toHaveLength(0);
  });
});
