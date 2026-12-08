import { describe, expect, it } from 'vitest';
import type { GameMode } from '../src/types/game';
import { createBallState, FIXED_DT, PhysicsWorld } from '../src/physics/PhysicsWorld';
import { TABLE_SPECS } from '../src/physics/tableSpecs';
import { ShotPlanner } from '../src/ai/ShotPlanner';

describe('ShotPlanner AI potting accuracy', () => {
  const modes: GameMode[] = ['chinese8', 'nineBall', 'snooker'];

  for (const mode of modes) {
    it(`plans a winning direct pot on an open straight shot in ${mode}`, () => {
      const spec = TABLE_SPECS[mode];
      const world = new PhysicsWorld(spec);
      const pocket = spec.pockets[2]; // TR corner (+halfL, -halfW)

      // Place target 0.35m from TR corner along the 45-degree diagonal, cue ball 0.45m directly behind it
      const dirX = -Math.SQRT1_2;
      const dirZ = Math.SQRT1_2;
      const targetX = pocket.x + dirX * 0.35;
      const targetZ = pocket.z + dirZ * 0.35;
      const cueX = targetX + dirX * 0.45;
      const cueZ = targetZ + dirZ * 0.45;

      world.reset([
        createBallState({
          id: 0,
          number: 0,
          kind: 'cue',
          colorHex: 0xffffff,
          x: cueX,
          z: cueZ,
          radius: spec.ballRadius,
        }),
        createBallState({
          id: 1,
          number: 1,
          kind: mode === 'snooker' ? 'red' : 'solid',
          colorHex: 0xc92a2a,
          points: mode === 'snooker' ? 1 : 0,
          x: targetX,
          z: targetZ,
          radius: spec.ballRadius,
        }),
      ]);

      const planner = new ShotPlanner();
      const planned = planner.planShotSync(world, mode, 'master', [1], false);

      expect(planned.targetBallId).toBe(1);
      expect(planned.kind).toBe('pot');

      world.applyCueStrike(0, planned.strike);
      const events = world.simulateUntilRest(3600, FIXED_DT);

      expect(events.cueBallScratched).toBe(false);
      expect(events.pottedBalls.some((p) => p.ballId === 1)).toBe(true);
    });
  }
});
