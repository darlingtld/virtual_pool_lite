import { describe, expect, it } from 'vitest';
import { createBallState, FIXED_DT, PhysicsWorld } from '../src/physics/PhysicsWorld';
import { computeMinCueElevationDeg, getTableRailHeights } from '../src/physics/cueClearance';
import { computeVP4StrokeSpeed } from '../src/input/CueController';
import { TABLE_SPECS } from '../src/physics/tableSpecs';
import { Chinese8BallEngine } from '../src/rules/Chinese8BallEngine';

describe('PhysicsWorld 6-DOF billiards simulation', () => {
  it('transitions from sliding to pure rolling on a 3.0 m/s center strike', () => {
    const spec = TABLE_SPECS.chinese8;
    const world = new PhysicsWorld(spec);
    world.reset([
      createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: -0.9,
        z: 0,
        radius: spec.ballRadius,
      }),
    ]);

    world.applyCueStrike(0, {
      yaw: 0,
      elevationDeg: 0,
      speed: 3.0,
      tipX: 0,
      tipY: 0,
    });

    // After sliding completes (~0.45s for 3.0 m/s at muSlide=0.20), ball must be in pure roll
    let rollingVerified = false;
    for (let i = 0; i < 360; i++) {
      world.step(FIXED_DT);
      const cue = world.getCueBall()!;
      if (i > 120 && cue.vx > 0.5) {
        const slipX = Math.abs(cue.vx + cue.wz * spec.ballRadius);
        if (slipX < 1e-3) {
          rollingVerified = true;
          break;
        }
      }
    }

    expect(rollingVerified).toBe(true);
  });

  it('produces draw (reverse cue ball) for tipY = -0.6R and follow (forward) for tipY = +0.6R', () => {
    const spec = TABLE_SPECS.chinese8;

    const runHeadOn = (tipY: number): number => {
      const world = new PhysicsWorld(spec);
      world.reset([
        createBallState({
          id: 0,
          number: 0,
          kind: 'cue',
          colorHex: 0xffffff,
          x: -0.35,
          z: 0,
          radius: spec.ballRadius,
        }),
        createBallState({
          id: 1,
          number: 1,
          kind: 'solid',
          colorHex: 0xf2c922,
          x: 0.0,
          z: 0,
          radius: spec.ballRadius,
        }),
      ]);

      world.applyCueStrike(0, {
        yaw: 0,
        elevationDeg: 2,
        speed: 3.6,
        tipX: 0,
        tipY,
      });

      // Step 0.35s past collision so spin has clearly reversed or followed the cue ball
      let postImpactVx = 0;
      for (let i = 0; i < 160; i++) {
        world.step(FIXED_DT);
        if (world.getShotEvents().firstContactBallId === 1) {
          const cue = world.getCueBall()!;
          if (tipY < 0 && cue.vx < postImpactVx) postImpactVx = cue.vx;
          if (tipY > 0 && cue.vx > postImpactVx) postImpactVx = cue.vx;
        }
      }
      return postImpactVx;
    };

    const drawVx = runHeadOn(-0.6);
    const followVx = runHeadOn(0.6);

    expect(drawVx).toBeLessThan(-0.3);
    expect(followVx).toBeGreaterThan(0.3);
  });

  it('deflects off-center corner shots off rounded Chinese 8-Ball jaws without tunneling', () => {
    const spec = TABLE_SPECS.chinese8;
    const world = new PhysicsWorld(spec);
    const trPocket = spec.pockets[2]; // TR corner (+halfL, -halfW)

    // Aim slightly left of TR pocket mouth so ball strikes the rounded jaw circle off-center
    const startX = spec.halfL - 0.55;
    const startZ = -spec.halfW + 0.55;
    const aimX = trPocket.x - 0.072;
    const aimZ = trPocket.z + 0.008;
    const yaw = Math.atan2(aimZ - startZ, aimX - startX);

    world.reset([
      createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: startX,
        z: startZ,
        radius: spec.ballRadius,
      }),
    ]);

    world.applyCueStrike(0, {
      yaw,
      elevationDeg: 2,
      speed: 4.2,
      tipX: 0,
      tipY: 0,
    });

    let maxAbsX = 0;
    let maxAbsZ = 0;
    for (let i = 0; i < 600; i++) {
      world.step(FIXED_DT);
      const cue = world.getCueBall()!;
      if (cue.active && !cue.pocketed) {
        maxAbsX = Math.max(maxAbsX, Math.abs(cue.x));
        maxAbsZ = Math.max(maxAbsZ, Math.abs(cue.z));
      }
      if (world.isAtRest()) break;
    }

    const events = world.getShotEvents();
    const hitJawOrCushion = events.impacts.some((e) => e.type === 'jaw' || e.type === 'cushion');
    expect(hitJawOrCushion).toBe(true);
    expect(maxAbsX).toBeLessThanOrEqual(spec.halfL + 0.15);
    expect(maxAbsZ).toBeLessThanOrEqual(spec.halfW + 0.15);
  });

  it('handles a 9 m/s break into a 15-ball rack with zero NaNs, zero overlaps, and deterministic rest', () => {
    const engine = new Chinese8BallEngine();
    const spec = engine.spec;
    const world = new PhysicsWorld(spec);
    world.reset(engine.createInitialRack());

    world.applyCueStrike(0, {
      yaw: 0,
      elevationDeg: 3,
      speed: 9.0,
      tipX: 0,
      tipY: 0.1,
    });

    const events = world.simulateUntilRest(3600, FIXED_DT); // 15 seconds max simulated time
    expect(world.isAtRest()).toBe(true);
    expect(events.duration).toBeLessThanOrEqual(15.05);
    expect(events.firstContactBallId).toBe(1);

    const activeBalls = world.balls.filter((b) => b.active && !b.pocketed);
    for (const b of world.balls) {
      expect(Number.isNaN(b.x)).toBe(false);
      expect(Number.isNaN(b.y)).toBe(false);
      expect(Number.isNaN(b.z)).toBe(false);
      expect(Number.isNaN(b.vx)).toBe(false);
      expect(Number.isNaN(b.qx)).toBe(false);
    }

    const minDist = 2 * spec.ballRadius - 1e-3;
    for (let i = 0; i < activeBalls.length; i++) {
      for (let j = i + 1; j < activeBalls.length; j++) {
        const a = activeBalls[i];
        const b = activeBalls[j];
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        expect(d).toBeGreaterThanOrEqual(minDist);
      }
    }
  });

  it('rebounds off cushions according to side English (right English rebounds +Z, left rebounds -Z)', () => {
    const spec = TABLE_SPECS.chinese8;
    const shootRailReboundVz = (tipX: number): number => {
      const world = new PhysicsWorld(spec);
      world.reset([
        createBallState({
          id: 0,
          number: 0,
          kind: 'cue',
          colorHex: 0xffffff,
          x: 0.4,
          z: 0,
          radius: spec.ballRadius,
        }),
      ]);
      world.applyCueStrike(0, {
        yaw: 0,
        elevationDeg: 2,
        speed: 3.0,
        tipX,
        tipY: 0,
      });
      for (let i = 0; i < 300; i++) {
        const imp = world.step(FIXED_DT);
        if (imp.some((e) => e.type === 'cushion')) {
          return world.getCueBall()!.vz;
        }
      }
      return 0;
    };

    const vzRight = shootRailReboundVz(0.6);
    const vzLeft = shootRailReboundVz(-0.6);
    expect(vzRight).toBeGreaterThan(0.6);
    expect(vzLeft).toBeLessThan(-0.6);
  });

  it('curves cue ball dramatically on elevated massé strikes and hops on centered jump strikes', () => {
    const spec = TABLE_SPECS.chinese8;
    const masseWorld = new PhysicsWorld(spec);
    masseWorld.reset([
      createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: -0.6,
        z: 0,
        radius: spec.ballRadius,
      }),
    ]);
    masseWorld.applyCueStrike(0, {
      yaw: 0,
      elevationDeg: 55,
      speed: 3.4,
      tipX: 0.65,
      tipY: -0.1,
    });
    let maxZBeforeRail = 0;
    for (let i = 0; i < 400; i++) {
      const imp = masseWorld.step(FIXED_DT);
      maxZBeforeRail = Math.max(maxZBeforeRail, masseWorld.getCueBall()!.z);
      if (imp.some((e) => e.type === 'cushion')) break;
    }
    // Right English + elevated cue stays on cloth and carves strong swerve toward +Z
    expect(maxZBeforeRail).toBeGreaterThan(0.25);
    const jumpWorld = new PhysicsWorld(spec);
    jumpWorld.reset([
      createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: -0.6,
        z: 0,
        radius: spec.ballRadius,
      }),
    ]);
    jumpWorld.applyCueStrike(0, {
      yaw: 0,
      elevationDeg: 45,
      speed: 4.5,
      tipX: 0,
      tipY: 0,
    });
    let maxY = 0;
    for (let i = 0; i < 120; i++) {
      jumpWorld.step(FIXED_DT);
      maxY = Math.max(maxY, jumpWorld.getCueBall()!.y);
    }
    expect(maxY).toBeGreaterThan(spec.ballRadius * 2.2);
  });

  it('transfers gear-effect opposite sidespin and spin-induced throw on dead-center ball-ball contact', () => {
    const spec = TABLE_SPECS.chinese8;
    const world = new PhysicsWorld(spec);
    world.reset([
      createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: -0.25,
        z: 0,
        radius: spec.ballRadius,
      }),
      createBallState({
        id: 1,
        number: 1,
        kind: 'solid',
        colorHex: 0xf2c922,
        x: 0.0,
        z: 0,
        radius: spec.ballRadius,
      }),
    ]);
    // Compensate for cue squirt so cue ball strikes object ball dead-center with pure right English
    const tipX = 0.65;
    world.applyCueStrike(0, {
      yaw: tipX * 0.022,
      elevationDeg: 0,
      speed: 1.8,
      tipX,
      tipY: 0,
    });

    let objWyAfter = 0;
    let objVzAfter = 0;
    for (let i = 0; i < 120; i++) {
      world.step(FIXED_DT);
      if (world.getShotEvents().firstContactBallId === 1) {
        const obj = world.getBallById(1)!;
        objWyAfter = obj.wy;
        objVzAfter = obj.vz;
        break;
      }
    }

    // Right English (+wy) on cue ball throws object ball left (-z) and imparts opposite left spin (-wy)
    expect(objVzAfter).toBeLessThan(-0.02);
    expect(objWyAfter).toBeLessThan(-1.5);
  });

  it('resolves continuous TOI cut-shot contact normals smoothly down to 0.0002 rad increments without substep jumps', () => {
    const spec = TABLE_SPECS.chinese8;
    const R = spec.ballRadius;
    const angles: number[] = [];

    // Sweep yaw in ultra-fine 0.0002 rad (0.011 deg) steps across a ~30 deg cut shot
    for (let k = 0; k < 8; k++) {
      const world = new PhysicsWorld(spec);
      world.reset([
        createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.6, z: 0, radius: R }),
        createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xf2c922, x: 0.2, z: R * 0.9, radius: R }),
      ]);
      world.applyCueStrike(0, {
        yaw: k * 0.0002,
        elevationDeg: 2,
        speed: 3.4,
        tipX: 0,
        tipY: 0,
      });
      for (let step = 0; step < 120; step++) {
        world.step(1 / 120);
        if (world.getShotEvents().firstContactBallId === 1) {
          const ob = world.getBallById(1)!;
          angles.push(Math.atan2(ob.vz, ob.vx));
          break;
        }
      }
    }

    expect(angles.length).toBe(8);
    // Every consecutive step must change monotonically and smoothly (zero discrete substep jumps > 0.01 rad!)
    for (let i = 1; i < angles.length; i++) {
      const diff = angles[i - 1] - angles[i];
      expect(diff).toBeGreaterThan(0.0005);
      expect(diff).toBeLessThan(0.012);
    }
  });
});

describe('Cue-table physical clearance solver', () => {
  it('keeps cue level near center of table and raises cue above walnut rail when ball is frozen to cushion', () => {
    const spec = TABLE_SPECS.chinese8;
    const R = spec.ballRadius;
    const heights = getTableRailHeights(spec);

    // 1. Center of table -> level cue (< 4 deg)
    const centerCue = createBallState({
      id: 0,
      number: 0,
      kind: 'cue',
      colorHex: 0xffffff,
      x: 0,
      z: 0,
      radius: R,
    });
    const centerRes = computeMinCueElevationDeg({
      cueBall: centerCue,
      yaw: 0,
      tipX: 0,
      tipY: 0,
      pullback: 0,
      balls: [centerCue],
      spec,
    });
    expect(centerRes.minElevationDeg).toBeLessThan(4.0);

    // 2. Frozen to left cushion aiming away (+X) -> cue must clear walnut rail crown cleanly!
    const frozenCue = createBallState({
      id: 0,
      number: 0,
      kind: 'cue',
      colorHex: 0xffffff,
      x: -spec.halfL + R + 0.002,
      z: 0,
      radius: R,
    });
    const frozenRes = computeMinCueElevationDeg({
      cueBall: frozenCue,
      yaw: 0,
      tipX: 0,
      tipY: 0,
      pullback: 0.12,
      balls: [frozenCue],
      spec,
    });
    expect(frozenRes.blockedBy).toBe('rail');
    expect(frozenRes.minElevationDeg).toBeGreaterThan(15);

    // Verify mathematically that the cue shaft centerline at the walnut rail edge is strictly above railTopY
    const elevRad = (frozenRes.minElevationDeg * Math.PI) / 180;
    const distToWood = R + 0.052;
    const shaftYAtWood = R + (distToWood / Math.cos(elevRad)) * Math.sin(elevRad);
    expect(shaftYAtWood).toBeGreaterThan(heights.walnutTopY + 0.006);

    // 3. Obstructing ball directly behind cue ball -> cue automatically elevates over ball
    const blocker = createBallState({
      id: 2,
      number: 2,
      kind: 'solid',
      colorHex: 0x1e4fa3,
      x: -0.1,
      z: 0,
      radius: R,
    });
    const ballRes = computeMinCueElevationDeg({
      cueBall: centerCue,
      yaw: 0,
      tipX: 0,
      tipY: 0,
      pullback: 0,
      balls: [centerCue, blocker],
      spec,
    });
    expect(ballRes.blockedBy).toBe('ball');
    expect(ballRes.minElevationDeg).toBeGreaterThan(18);
  });
});

describe('VP4 mouse speed + backswing distance stroke kinematics', () => {
  it('scales strike speed smoothly with both pullback distance and forward velocity, and cancels gentle returns', () => {
    // Slow / tiny return cancels cleanly
    expect(computeVP4StrokeSpeed(0.008, 1.0, 1.0)).toBe(0);
    expect(computeVP4StrokeSpeed(0.15, 0.05, 1.0)).toBe(0);

    // Short backswing + gentle push -> soft safety (< 1.0 m/s)
    const soft = computeVP4StrokeSpeed(0.04, 0.45, 1.0);
    expect(soft).toBeGreaterThan(0.3);
    expect(soft).toBeLessThan(0.9);

    // Same forward velocity with longer backswing produces strictly stronger shot
    const shortBack = computeVP4StrokeSpeed(0.06, 1.5, 1.0);
    const longBack = computeVP4StrokeSpeed(0.24, 1.5, 1.0);
    expect(longBack).toBeGreaterThan(shortBack * 1.4);

    // Same backswing with faster push produces strictly stronger shot
    const slowPush = computeVP4StrokeSpeed(0.18, 0.8, 1.0);
    const fastPush = computeVP4StrokeSpeed(0.18, 2.4, 1.0);
    expect(fastPush).toBeGreaterThan(slowPush * 2.5);

    // Power limit acts cleanly as a ceiling cap without distorting strokes below the cap
    const uncappedMedium = computeVP4StrokeSpeed(0.12, 1.1, 1.0);
    const cappedMedium = computeVP4StrokeSpeed(0.12, 1.1, 0.72);
    expect(cappedMedium).toBeCloseTo(uncappedMedium, 5);

    const hardCapped = computeVP4StrokeSpeed(0.32, 3.8, 0.3);
    expect(hardCapped).toBeLessThan(1.3);
  });
});
