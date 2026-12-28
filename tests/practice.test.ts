import { describe, expect, it } from 'vitest';
import { resolveTableSpec, TABLE_SPECS } from '../src/physics/tableSpecs';
import { createBallState, FIXED_DT, PhysicsWorld } from '../src/physics/PhysicsWorld';
import {
  CORE_DRILLS,
  evaluateDrillShot,
  getDrillById,
  startDrillRun,
  type DrillDefinition,
  type DrillRunState,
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

  it('passes all 9 curated Drills end-to-end with real 240Hz PhysicsWorld rollouts under Pro Sim / Tournament physics', () => {
    const runShotOnState = (
      drill: DrillDefinition,
      state: DrillRunState,
      world: PhysicsWorld,
      strike: {
        yaw: number;
        elevationDeg: number;
        speed: number;
        tipX: number;
        tipY: number;
        cueType?: 'play_cue' | 'break_cue' | 'jump_cue';
      }
    ): DrillRunState => {
      world.applyCueStrike(0, {
        ...strike,
        cueType: strike.cueType ?? state.currentLayout.preferredCue,
        enforceDoubleHit: true,
      });
      const ev = world.simulateUntilRest(4800, FIXED_DT);
      const res = evaluateDrillShot(drill, state, ev, world.balls, world.spec);
      if (res.loadNewLayout) {
        world.reset(res.nextState.currentLayout.balls);
      }
      return res.nextState;
    };

    const findWinningYaw = (
      world: PhysicsWorld,
      baseYaw: number,
      speed: number,
      tipX: number,
      tipY: number,
      elev: number,
      cueType: 'play_cue' | 'jump_cue',
      predicate: (sim: PhysicsWorld) => boolean,
      spanRad = 0.28,
      steps = 57
    ): number => {
      const scratch = new PhysicsWorld(world.spec, world.geometry);
      for (let k = 0; k < steps; k++) {
        const offset = ((k % 2 === 0 ? k / 2 : -Math.ceil(k / 2)) / Math.floor(steps / 2)) * spanRad;
        const candYaw = baseYaw + offset;
        scratch.copyStateFrom(world);
        scratch.applyCueStrike(0, {
          yaw: candYaw,
          elevationDeg: elev,
          speed,
          tipX,
          tipY,
          cueType,
          enforceDoubleHit: true,
        });
        scratch.simulateUntilRest(3600, FIXED_DT, { headless: true });
        if (predicate(scratch)) return candYaw;
      }
      return baseYaw;
    };

    for (const drill of CORE_DRILLS) {
      const spec = resolveTableSpec(
        drill.mode,
        'tournament',
        null,
        null,
        drill.mode === 'snooker' ? 'standard' : 'off'
      );
      let state = startDrillRun(drill, spec);
      const world = new PhysicsWorld(spec);
      world.reset(state.currentLayout.balls);

      if (drill.id === 'stun_line') {
        while (!state.completed) {
          const zone = state.currentLayout.targetZone!;
          const yaw = state.currentLayout.initialYaw;
          let chosenTipY = -0.32;
          const scratch = new PhysicsWorld(spec, world.geometry);
          for (let ty = -0.18; ty >= -0.68; ty -= 0.03) {
            scratch.copyStateFrom(world);
            scratch.applyCueStrike(0, {
              yaw,
              elevationDeg: 3,
              speed: 2.5,
              tipX: 0,
              tipY: ty,
              cueType: 'play_cue',
            });
            scratch.simulateUntilRest(3600, FIXED_DT, { headless: true });
            const c = scratch.getCueBall()!;
            if (
              scratch.getShotEvents().pottedBalls.length > 0 &&
              !scratch.getShotEvents().cueBallScratched &&
              Math.hypot(c.x - zone.x, c.z - zone.z) <= zone.radius
            ) {
              chosenTipY = ty;
              break;
            }
          }
          state = runShotOnState(drill, state, world, { yaw, elevationDeg: 3, speed: 2.5, tipX: 0, tipY: chosenTipY });
        }
      } else if (drill.id === 'classic_cuts' || drill.id === 'snooker_long') {
        while (!state.completed) {
          const ob = world.balls.find((b) => b.id !== 0 && b.active && !b.pocketed)!;
          const speed = drill.id === 'snooker_long' ? 3.2 : 2.6;
          const yaw = findWinningYaw(
            world,
            state.currentLayout.initialYaw,
            speed,
            0,
            0,
            3,
            'play_cue',
            (sim) =>
              sim.getShotEvents().pottedBalls.some((p) => p.ballId === ob.id) &&
              !sim.getShotEvents().cueBallScratched,
            0.32,
            81
          );
          state = runShotOnState(drill, state, world, { yaw, elevationDeg: 3, speed, tipX: 0, tipY: 0 });
        }
      } else if (drill.id === 'draw_position' || drill.id === 'follow_rails' || drill.id === 'side_english') {
        const zone = state.currentLayout.targetZone!;
        const ob1 = world.getBallById(1)!;
        const cue0 = world.getCueBall()!;
        // Compute exact ghost-ball yaw toward the intended destination pocket for #1
        const destPocketIdx = drill.id === 'follow_rails' ? 1 : 2; // #5 pots into TM side (1), #4 & #6 into TR corner (2)
        const pk = spec.pockets[destPocketIdx];
        const aimPx = destPocketIdx === 1 ? pk.mouthX * 0.5 + pk.dropX * 0.5 : pk.dropX;
        const aimPz = destPocketIdx === 1 ? pk.mouthZ * 0.5 + pk.dropZ * 0.5 : pk.dropZ;
        const toPkLen = Math.hypot(aimPx - ob1.x, aimPz - ob1.z);
        const gx = ob1.x - ((aimPx - ob1.x) / toPkLen) * (2 * spec.ballRadius);
        const gz = ob1.z - ((aimPz - ob1.z) / toPkLen) * (2 * spec.ballRadius);
        const ghostYaw = Math.atan2(gz - cue0.z, gx - cue0.x);

        const spinPresets =
          drill.id === 'draw_position'
            ? [
                { speed: 3.1, tipX: 0, tipY: -0.62 },
                { speed: 3.6, tipX: 0, tipY: -0.66 },
                { speed: 2.6, tipX: 0, tipY: -0.58 },
                { speed: 4.1, tipX: 0, tipY: -0.68 },
              ]
            : drill.id === 'follow_rails'
              ? [
                  { speed: 1.25, tipX: 0, tipY: 0.45 },
                  { speed: 1.45, tipX: 0, tipY: 0.52 },
                  { speed: 1.65, tipX: 0, tipY: 0.55 },
                  { speed: 1.9, tipX: 0.18, tipY: 0.55 },
                  { speed: 2.2, tipX: 0.25, tipY: 0.58 },
                ]
              : [
                  { speed: 3.0, tipX: 0.68, tipY: -0.1 },
                  { speed: 2.8, tipX: 0.65, tipY: -0.1 },
                  { speed: 3.2, tipX: 0.68, tipY: -0.15 },
                ];

        let bestS1 = { yaw: ghostYaw, ...spinPresets[0] };
        const check = new PhysicsWorld(spec, world.geometry);
        outer: for (const spCfg of spinPresets) {
          const candYaw = findWinningYaw(
            world,
            ghostYaw,
            spCfg.speed,
            spCfg.tipX,
            spCfg.tipY,
            3,
            'play_cue',
            (sim) => {
              const c = sim.getCueBall()!;
              return (
                sim.getShotEvents().pottedBalls.some((p) => p.ballId === 1) &&
                !sim.getShotEvents().cueBallScratched &&
                Math.hypot(c.x - zone.x, c.z - zone.z) <= zone.radius
              );
            },
            0.07,
            71
          );
          check.copyStateFrom(world);
          check.applyCueStrike(0, {
            yaw: candYaw,
            elevationDeg: 3,
            speed: spCfg.speed,
            tipX: spCfg.tipX,
            tipY: spCfg.tipY,
            cueType: 'play_cue',
            enforceDoubleHit: true,
          });
          check.simulateUntilRest(4800, FIXED_DT, { headless: true });
          const c = check.getCueBall()!;
          if (
            check.getShotEvents().pottedBalls.some((p) => p.ballId === 1) &&
            !check.getShotEvents().cueBallScratched &&
            Math.hypot(c.x - zone.x, c.z - zone.z) <= zone.radius
          ) {
            bestS1 = { yaw: candYaw, ...spCfg };
            break outer;
          }
        }
        state = runShotOnState(drill, state, world, {
          yaw: bestS1.yaw,
          elevationDeg: 3,
          speed: bestS1.speed,
          tipX: bestS1.tipX,
          tipY: bestS1.tipY,
        });
        expect(state.stageStep, `Drill ${drill.id} stageStep`).toBe(1);

        // Clear remaining balls
        let guard = 0;
        while (!state.completed && guard++ < 5) {
          const nextOb = world.balls.find((b) => b.id !== 0 && b.active && !b.pocketed)!;
          const cue = world.getCueBall()!;
          const baseYaw = Math.atan2(nextOb.z - cue.z, nextOb.x - cue.x);
          const potYaw = findWinningYaw(
            world,
            baseYaw,
            2.7,
            0,
            0,
            3,
            'play_cue',
            (sim) =>
              sim.getShotEvents().pottedBalls.some((p) => p.ballId === nextOb.id) &&
              !sim.getShotEvents().cueBallScratched,
            0.42,
            95
          );
          state = runShotOnState(drill, state, world, { yaw: potYaw, elevationDeg: 3, speed: 2.7, tipX: 0, tipY: 0 });
        }
      } else if (drill.id === 'rail_banks') {
        while (!state.completed) {
          const ob = world.balls.find((b) => b.id !== 0 && b.active && !b.pocketed)!;
          const yaw = findWinningYaw(
            world,
            state.currentLayout.initialYaw,
            3.3,
            0,
            0,
            3,
            'play_cue',
            (sim) => {
              const ev = sim.getShotEvents();
              return (
                !ev.cueBallScratched &&
                ev.pottedBalls.some((p) => p.ballId === ob.id && ev.allCushionContacts.has(p.ballId))
              );
            },
            0.55,
            111
          );
          state = runShotOnState(drill, state, world, { yaw, elevationDeg: 3, speed: 3.3, tipX: 0, tipY: 0 });
        }
      } else if (drill.id === 'jump_obstacle') {
        const elev = state.currentLayout.preferredElevationDeg ?? 26;
        expect(elev).toBe(26);
        const yaw = findWinningYaw(
          world,
          state.currentLayout.initialYaw,
          4.4,
          0,
          0,
          elev,
          'jump_cue',
          (sim) => {
            const ev = sim.getShotEvents();
            return (
              !ev.cueBallScratched &&
              ev.firstContactBallId === 9 &&
              ev.pottedBalls.some((p) => p.ballId === 9)
            );
          },
          0.16,
          45
        );
        state = runShotOnState(drill, state, world, {
          yaw,
          elevationDeg: elev,
          speed: 4.4,
          tipX: 0,
          tipY: 0,
          cueType: 'jump_cue',
        });
      } else if (drill.id === 'snooker_escapes') {
        while (!state.completed) {
          const yaw = findWinningYaw(
            world,
            state.currentLayout.initialYaw,
            3.2,
            0,
            0.1,
            3,
            'play_cue',
            (sim) => {
              const ev = sim.getShotEvents();
              return !ev.cueBallScratched && ev.firstContactBallId === 1 && ev.allCushionContacts.has(0);
            },
            0.45,
            95
          );
          state = runShotOnState(drill, state, world, { yaw, elevationDeg: 3, speed: 3.2, tipX: 0, tipY: 0.1 });
        }
      }

      expect(state.completed, `Drill ${drill.id} completed`).toBe(true);
      expect(state.passed, `Drill ${drill.id} passed`).toBe(true);
    }
  });
});
