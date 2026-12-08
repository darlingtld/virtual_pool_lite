import { describe, expect, it } from 'vitest';
import { TABLE_SPECS } from '../src/physics/tableSpecs';
import { createBallState } from '../src/physics/PhysicsWorld';
import {
  CORE_DRILLS,
  evaluateDrillShot,
  getDrillById,
  startDrillRun,
} from '../src/practice/drills';
import {
  MAX_SAVED_SETUPS,
  MAX_UNDO_DEPTH,
  PracticeManager,
} from '../src/practice/PracticeManager';
import type { ShotEvents } from '../src/types/game';

function emptyShotEvents(): ShotEvents {
  return {
    cueHit: true,
    miscue: false,
    firstContactBallId: null,
    pottedBalls: [],
    cushionContactsAfterContact: new Set<number>(),
    allCushionContacts: new Set<number>(),
    cueBallScratched: false,
    jumpedOffTable: [],
    doubleHitFoul: false,
    impacts: [],
    duration: 1.0,
  };
}

describe('Milestone 3: Practice Sandbox, 10-Step Undo, Saved Setups & 9 Curated Drills', () => {
  it('enforces 10-step LIFO Undo stack with deep-copied ball and aim/spin snapshots', () => {
    const pm = new PracticeManager();
    const spec = TABLE_SPECS.nineBall;

    for (let i = 0; i < MAX_UNDO_DEPTH + 3; i++) {
      const ball = createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: -0.5 + i * 0.05,
        z: 0,
        radius: spec.ballRadius,
      });
      pm.pushSnapshot({
        balls: [ball],
        aimYaw: i * 0.1,
        tipX: 0.2,
        tipY: -0.3,
        elevationDeg: 5 + i,
        powerLimit: 0.65,
        activeCue: i % 2 === 0 ? 'play_cue' : 'jump_cue',
      });
    }

    expect(pm.getUndoCount()).toBe(MAX_UNDO_DEPTH);
    const latest = pm.popUndo()!;
    expect(latest.aimYaw).toBeCloseTo((MAX_UNDO_DEPTH + 2) * 0.1, 6);
    expect(latest.balls[0].x).toBeCloseTo(-0.5 + (MAX_UNDO_DEPTH + 2) * 0.05, 6);
    expect(pm.getUndoCount()).toBe(MAX_UNDO_DEPTH - 1);

    // Mutating popped balls must not mutate internal stack
    latest.balls[0].x = 999;
    const prev = pm.popUndo()!;
    expect(prev.balls[0].x).toBeLessThan(1);
  });

  it('supports 20-slot Saved Setups with compact JSON export/import round-trip and validation', () => {
    const pm = new PracticeManager();
    const spec = TABLE_SPECS.chinese8;
    const balls = [
      createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.4, z: 0.1, radius: spec.ballRadius }),
      createBallState({ id: 8, number: 8, kind: 'eight', colorHex: 0x111111, x: 0.6, z: -0.2, radius: spec.ballRadius }),
    ];

    const saved = pm.saveCurrentSetup({
      name: 'Black 8 Corner Cut',
      mode: 'chinese8',
      tableCondition: 'pro_tight',
      aimYaw: -0.28,
      balls,
    });
    const json = pm.exportSetupJson(saved);
    expect(json).toContain('Black 8 Corner Cut');

    const imported = pm.importSetupJson(json);
    expect(imported).not.toBeNull();
    expect(imported!.mode).toBe('chinese8');
    expect(imported!.tableCondition).toBe('pro_tight');
    expect(imported!.balls).toHaveLength(2);
    expect(imported!.balls[1].x).toBeCloseTo(0.6, 3);

    // Rejects invalid JSON and setups missing the cue ball
    expect(pm.importSetupJson('{bad json')).toBeNull();
    expect(pm.importSetupJson(JSON.stringify({ mode: 'nineBall', balls: [{ id: 1, x: 0, z: 0 }] }))).toBeNull();

    // Respects 20-slot cap
    for (let i = 0; i < MAX_SAVED_SETUPS + 5; i++) {
      pm.saveCurrentSetup({
        name: `Slot ${i}`,
        mode: 'nineBall',
        tableCondition: 'tournament',
        aimYaw: 0,
        balls,
      });
    }
    expect(pm.getSavedSetups().length).toBeLessThanOrEqual(MAX_SAVED_SETUPS);
  });

  it('builds valid non-overlapping in-bounds layouts for all 9 curated drills and equips Jump Cue on Drill 8', () => {
    expect(CORE_DRILLS).toHaveLength(9);

    for (const drill of CORE_DRILLS) {
      const spec = TABLE_SPECS[drill.mode];
      for (let t = 0; t < drill.totalTrials; t++) {
        const layout = drill.buildTrialLayout(spec, t);
        expect(layout.balls.some((b) => b.id === 0)).toBe(true);
        expect(layout.balls.length).toBeGreaterThanOrEqual(2);

        for (let i = 0; i < layout.balls.length; i++) {
          const a = layout.balls[i];
          expect(Math.abs(a.x)).toBeLessThan(spec.halfL);
          expect(Math.abs(a.z)).toBeLessThan(spec.halfW);
          for (let j = i + 1; j < layout.balls.length; j++) {
            const b = layout.balls[j];
            expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2 * spec.ballRadius);
          }
        }
      }
    }

    const jumpDrill = getDrillById('jump_obstacle')!;
    const jumpLayout = jumpDrill.buildTrialLayout(TABLE_SPECS.nineBall, 0);
    expect(jumpLayout.preferredCue).toBe('jump_cue');
    expect(jumpLayout.preferredElevationDeg).toBeGreaterThanOrEqual(25);
  });

  it('evaluates position zone drills, jump drills, and awards 3-Star Mastery under Pro Sim / no full assist', () => {
    const drawDrill = getDrillById('draw_position')!;
    const spec = TABLE_SPECS.nineBall;
    const run = startDrillRun(drawDrill, spec);
    expect(run.currentLayout.targetZone).not.toBeNull();

    // Shot 1: pot #1 AND draw cue ball inside the target zone
    const zone = run.currentLayout.targetZone!;
    const afterShot1 = run.currentLayout.balls.map((b) => ({ ...b }));
    afterShot1[0].x = zone.x;
    afterShot1[0].z = zone.z;
    afterShot1[1].pocketed = true;
    afterShot1[1].active = false;

    const ev1 = emptyShotEvents();
    ev1.firstContactBallId = 1;
    ev1.pottedBalls.push({ ballId: 1, pocketIndex: 2, time: 0.4 });
    const step1 = evaluateDrillShot(drawDrill, run, ev1, afterShot1, spec);
    expect(step1.nextState.stageStep).toBe(1);
    expect(step1.nextState.completed).toBe(false);

    // Shot 2: pot #2 to complete drill!
    const afterShot2 = afterShot1.map((b) => ({ ...b }));
    afterShot2[2].pocketed = true;
    afterShot2[2].active = false;
    const ev2 = emptyShotEvents();
    ev2.firstContactBallId = 2;
    ev2.pottedBalls.push({ ballId: 2, pocketIndex: 3, time: 0.4 });
    const step2 = evaluateDrillShot(drawDrill, step1.nextState, ev2, afterShot2, spec);
    expect(step2.nextState.completed).toBe(true);
    expect(step2.nextState.passed).toBe(true);

    const pm = new PracticeManager();
    expect(pm.recordDrillCompletion(drawDrill.id, true, 0, 'full', 'club')).toBe(2);
    expect(pm.recordDrillCompletion(drawDrill.id, true, 0, 'ghost', 'pro_sim')).toBe(3);
    expect(pm.getDrillStars(drawDrill.id)).toBe(3);
  });
});
