import { describe, expect, it } from 'vitest';
import { createBallState, evaluateCloseBallState, FIXED_DT, PhysicsWorld } from '../src/physics/PhysicsWorld';
import { computeMinCueElevationDeg, getTableRailHeights } from '../src/physics/cueClearance';
import { computeVP4StrokeSpeed } from '../src/input/CueController';
import {
  applyChalkWear,
  clampAimAssistForPreset,
  computeEffectiveSafeTipRadius,
  evaluateStrokeStraightness,
  getLegalCuesForMode,
} from '../src/physics/cueKit';
import { resolveTableSpec, TABLE_SPECS } from '../src/physics/tableSpecs';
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

describe('Milestone 1: 3D Pocket Acceptance, Table Condition & Double-Hit', () => {
  it('scales cloth friction, pocket mouths, shelves, and eJaw across Table Condition presets and overrides', () => {
    const club = resolveTableSpec('nineBall', 'club');
    const std = resolveTableSpec('nineBall', 'tournament');
    const tight = resolveTableSpec('nineBall', 'pro_tight');

    expect(club.muRoll).toBeGreaterThan(std.muRoll);
    expect(tight.muRoll).toBeLessThan(std.muRoll);
    expect(club.cornerMouth).toBeGreaterThan(std.cornerMouth);
    expect(tight.cornerMouth).toBeCloseTo(0.102, 4);
    expect(tight.pockets[0].shelfDepth).toBeGreaterThan(std.pockets[0].shelfDepth);
    expect(tight.eJaw).toBeGreaterThan(club.eJaw);

    // Independent semantic override: fast cloth on club pockets
    const hybrid = resolveTableSpec('nineBall', 'club', 'fast', 'club');
    expect(hybrid.muRoll).toBeCloseTo(tight.muRoll, 6);
    expect(hybrid.cornerMouth).toBeCloseTo(club.cornerMouth, 6);
  });

  it('produces genuine 3D Lip Hang at dead-weight speed and clean 3D drop slightly faster', () => {
    const spec = resolveTableSpec('nineBall', 'tournament');
    const brPocket = spec.pockets[5]; // bottom-right corner (+x, +z)
    const R = spec.ballRadius;

    // Approach dead-center from 22cm before mouth line along (inX, inZ)
    const runShot = (speed: number) => {
      const world = new PhysicsWorld(spec);
      const cue = createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: brPocket.mouthX - brPocket.inX * 0.22,
        z: brPocket.mouthZ - brPocket.inZ * 0.22,
        radius: R,
      });
      world.reset([cue]);
      world.applyCueStrike(0, {
        yaw: Math.atan2(brPocket.inZ, brPocket.inX),
        elevationDeg: 3,
        speed,
        tipX: 0,
        tipY: 0,
      });
      world.simulateUntilRest(3000, FIXED_DT);
      return world.getCueBall()!;
    };

    // Dead-weight ball crawls onto slate shelf and stops right near lip (Lip Hang: still active, not pocketed!)
    // Accounting for 5/7 sliding-to-rolling spin-up from rest, ~0.31 m/s reaches the 44 mm corner shelf edge
    const hung = runShot(0.31);
    expect(hung.pocketed).toBe(false);
    expect(hung.active).toBe(true);
    const depthHung = (hung.x - brPocket.mouthX) * brPocket.inX + (hung.z - brPocket.mouthZ) * brPocket.inZ;
    expect(depthHung).toBeGreaterThan(0.01);

    // Firm medium shot crosses lip and completes full 3D drop to y <= -75 mm
    const dropped = runShot(1.4);
    expect(dropped.pocketed).toBe(true);
    expect(dropped.y).toBeLessThanOrEqual(-0.075);
  });

  it('rejects fast off-center jaw strikes (Spit-Out) while accepting slow strokes cleanly', () => {
    const spec = resolveTableSpec('chinese8', 'tournament');
    const brPocket = spec.pockets[5];
    const R = spec.ballRadius;
    const perpX = -brPocket.inZ;
    const perpZ = brPocket.inX;

    // Angled off-center line hitting the tight rounded jaw of Chinese 8-Ball corner pocket
    const testSpeed = (speed: number) => {
      const world = new PhysicsWorld(spec);
      const angRad = (15 * Math.PI) / 180;
      const ux = brPocket.inX * Math.cos(angRad) + perpX * Math.sin(angRad);
      const uz = brPocket.inZ * Math.cos(angRad) + perpZ * Math.sin(angRad);
      const targetX = brPocket.mouthX + perpX * 0.024;
      const targetZ = brPocket.mouthZ + perpZ * 0.024;
      const startX = targetX - ux * 0.28;
      const startZ = targetZ - uz * 0.28;
      const ball = createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: 0xffffff,
        x: startX,
        z: startZ,
        radius: R,
      });
      world.reset([ball]);
      const yaw = Math.atan2(targetZ - startZ, targetX - startX);
      world.applyCueStrike(0, { yaw, elevationDeg: 3, speed, tipX: 0, tipY: 0 });
      const ev = world.simulateUntilRest(3000, FIXED_DT);
      return { ball: world.getCueBall()!, ev };
    };

    const fast = testSpeed(4.6);
    expect(fast.ball.pocketed).toBe(false); // Spit-out back onto playing bed!
    expect(Math.abs(fast.ball.x)).toBeLessThanOrEqual(spec.halfL + 0.02);
    expect(fast.ev.impacts.some((i) => i.type === 'jaw')).toBe(true);

    const slow = testSpeed(1.1);
    expect(slow.ball.pocketed).toBe(true); // Exact same line at slow speed drops cleanly!
  });

  it('detects Double-Hit hazard for close non-frozen balls, clears on elevation/cut, and marks Frozen/Touching balls', () => {
    const spec = TABLE_SPECS.chinese8;
    const R = spec.ballRadius;

    // 1. 3 mm gap straight ahead -> Double-Hit hazard at flat 3 deg, cleared at 40 deg or 50 deg cut
    const cue = createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: 0, z: 0, radius: R });
    const obClose = createBallState({
      id: 1,
      number: 1,
      kind: 'solid',
      colorHex: 0xf4c542,
      x: 2 * R + 0.003,
      z: 0,
      radius: R,
    });
    const flatRisk = evaluateCloseBallState([cue, obClose], 0, 0, 3, spec);
    expect(flatRisk.touchingBallIds).toHaveLength(0);
    expect(flatRisk.doubleHitHazard).not.toBeNull();
    expect(flatRisk.doubleHitHazard!.minSafeElevDeg).toBeGreaterThanOrEqual(30);

    const elevatedSafe = evaluateCloseBallState([cue, obClose], 0, 0, 42, spec);
    expect(elevatedSafe.doubleHitHazard).toBeNull();

    const cutSafe = evaluateCloseBallState([cue, obClose], 0, (50 * Math.PI) / 180, 3, spec);
    expect(cutSafe.doubleHitHazard).toBeNull();

    // 2. Frozen / Touching Ball (gap <= 0.5 mm) -> recorded in touchingBallIds, NOT a Double-Hit hazard
    const obFrozen = createBallState({
      id: 2,
      number: 2,
      kind: 'solid',
      colorHex: 0x1c59a8,
      x: 2 * R + 0.0002,
      z: 0,
      radius: R,
    });
    const frozenState = evaluateCloseBallState([cue, obFrozen], 0, 0, 3, spec);
    expect(frozenState.touchingBallIds).toContain(2);
    expect(frozenState.doubleHitHazard).toBeNull();
  });
});

describe('Milestone 2: Realism Presets, Stroke Straightness, Chalk Wear, Cue Kit & Replay Determinism', () => {
  it('grades VP4 forward-only Stroke Straightness with deadzone and strict vs mild caps', () => {
    expect(evaluateStrokeStraightness(20, 80, 'off').yawErrorRad).toBe(0);
    const mildClean = evaluateStrokeStraightness(8, 100, 'mild');
    expect(mildClean.yawErrorRad).toBe(0);
    expect(mildClean.straightnessPct).toBeGreaterThanOrEqual(97);

    const strictDrift = evaluateStrokeStraightness(8, 100, 'strict');
    expect(strictDrift.yawErrorRad).toBeGreaterThan(0);
    expect(strictDrift.tipXError).toBeGreaterThan(0);

    const mildMax = evaluateStrokeStraightness(100, 100, 'mild');
    const strictMax = evaluateStrokeStraightness(100, 100, 'strict');
    expect(Math.abs(mildMax.errorDeg)).toBeCloseTo(1.2, 2);
    expect(Math.abs(strictMax.errorDeg)).toBeCloseTo(2.5, 2);
  });

  it('depletes Chalk Wear faster on off-center English and shrinks safe tip radius below 45%', () => {
    expect(applyChalkWear(1.0, 0.7, 0, 'auto', 'play_cue')).toBe(1.0);

    const afterCenter = applyChalkWear(1.0, 0, 0, 'manual', 'play_cue');
    const afterHeavySpin = applyChalkWear(1.0, 0.65, 0, 'manual', 'play_cue');
    expect(afterHeavySpin).toBeLessThan(afterCenter);

    expect(computeEffectiveSafeTipRadius(0.6, 'play_cue')).toBeCloseTo(0.78, 4);
    expect(computeEffectiveSafeTipRadius(0.2, 'play_cue')).toBeLessThan(0.62);
    expect(computeEffectiveSafeTipRadius(0.0, 'play_cue')).toBeCloseTo(0.42, 4);

    const world = new PhysicsWorld('nineBall');
    const R = world.spec.ballRadius;
    world.reset([createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: 0, z: 0, radius: R })]);
    world.applyCueStrike(0, {
      yaw: 0,
      elevationDeg: 3,
      speed: 3.0,
      tipX: 0.65,
      tipY: 0,
      cueType: 'play_cue',
      safeTipRadius: computeEffectiveSafeTipRadius(0.1, 'play_cue'),
    });
    expect(world.getShotEvents().miscue).toBe(true);
  });

  it('differentiates Play, Break (+14% speed), and Jump (elev >= 20° hop) cues and enforces Snooker compliance', () => {
    expect(getLegalCuesForMode('chinese8')).toEqual(['play_cue', 'break_cue', 'jump_cue']);
    expect(getLegalCuesForMode('snooker')).toEqual(['play_cue']);
    expect(clampAimAssistForPreset('full', 'pro_sim')).toBe('ghost');
    expect(clampAimAssistForPreset('ghost', 'vp4_hardcore')).toBe('off');

    const runCue = (cueType: 'play_cue' | 'break_cue' | 'jump_cue', elev: number) => {
      const w = new PhysicsWorld('nineBall');
      const R = w.spec.ballRadius;
      w.reset([createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: 0, z: 0, radius: R })]);
      w.applyCueStrike(0, { yaw: 0, elevationDeg: elev, speed: 5.0, tipX: 0, tipY: 0, cueType });
      return { cue: w.getCueBall()!, ev: w.getShotEvents() };
    };

    const playRes = runCue('play_cue', 3);
    const breakRes = runCue('break_cue', 3);
    expect(breakRes.cue.vx).toBeGreaterThan(playRes.cue.vx * 1.1);
    expect(breakRes.ev.impacts[0].type).toBe('cue_hit_phenolic');

    const playElev = runCue('play_cue', 22);
    const jumpElev = runCue('jump_cue', 22);
    expect(playElev.cue.vy).toBe(0);
    expect(jumpElev.cue.vy).toBeGreaterThan(0.8);
  });

  it('replays a recorded shot deterministically in an isolated PhysicsWorld with identical final ball poses', () => {
    const spec = resolveTableSpec('nineBall', 'tournament');
    const R = spec.ballRadius;
    const initial = [
      createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.4, z: 0.05, radius: R }),
      createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xf4c542, x: 0.2, z: -0.02, radius: R }),
    ];
    const strike = { yaw: -0.1, elevationDeg: 4, speed: 3.4, tipX: 0.25, tipY: -0.3, cueType: 'play_cue' as const };

    const live = new PhysicsWorld(spec);
    live.reset(initial);
    live.applyCueStrike(0, strike);
    live.simulateUntilRest(3000, FIXED_DT);

    const replay = new PhysicsWorld(spec);
    replay.reset(initial);
    replay.applyCueStrike(0, strike);
    replay.simulateUntilRest(3000, FIXED_DT);

    for (let i = 0; i < initial.length; i++) {
      expect(replay.balls[i].x).toBeCloseTo(live.balls[i].x, 9);
      expect(replay.balls[i].z).toBeCloseTo(live.balls[i].z, 9);
      expect(replay.balls[i].pocketed).toBe(live.balls[i].pocketed);
    }
  });
});

describe('Pocket glitch regressions: jaw stability, dead-center pots, and 360 well containment', () => {
  it('keeps high-speed multi-jaw corner rattles energy-bounded without spin velocity explosion', () => {
    const spec = resolveTableSpec('chinese8', 'tournament');
    const R = spec.ballRadius;
    const p = spec.pockets[2]; // TR corner
    const perpX = -p.inZ;
    const perpZ = p.inX;
    const angRad = (-38 * Math.PI) / 180;
    const ux = p.inX * Math.cos(angRad) + perpX * Math.sin(angRad);
    const uz = p.inZ * Math.cos(angRad) + perpZ * Math.sin(angRad);
    const tx = p.mouthX + perpX * -0.022;
    const tz = p.mouthZ + perpZ * -0.022;
    const sx = tx - ux * 0.28;
    const sz = tz - uz * 0.28;

    const world = new PhysicsWorld(spec);
    world.reset([
      createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xffcc00, x: sx, z: sz, radius: R }),
    ]);
    world.applyCueStrike(1, {
      yaw: Math.atan2(tz - sz, tx - sx),
      elevationDeg: 2,
      speed: 6.5,
      tipX: 0,
      tipY: 0,
    });

    let maxSpeedSeen = 0;
    for (let step = 0; step < 3600; step++) {
      world.step(FIXED_DT);
      const b = world.balls[0];
      const spd = Math.hypot(b.vx, b.vy, b.vz);
      expect(Number.isFinite(spd)).toBe(true);
      if (spd > maxSpeedSeen) maxSpeedSeen = spd;
      if (step > 4 && world.isAtRest()) break;
    }

    expect(maxSpeedSeen).toBeLessThan(10);
    expect(world.isAtRest()).toBe(true);
  });

  it('accepts dead-center corner and side pots cleanly across all modes and speeds without hopping or spitting out', () => {
    for (const mode of ['chinese8', 'nineBall', 'snooker'] as const) {
      const spec = resolveTableSpec(mode, 'tournament');
      const R = spec.ballRadius;
      for (const pocketIndex of [2, 1]) {
        const p = spec.pockets[pocketIndex];
        for (const speed of [1.0, 2.5, 3.5, 5.0, 6.5, 8.5]) {
          const sx = p.mouthX - p.inX * 0.3;
          const sz = p.mouthZ - p.inZ * 0.3;
          const world = new PhysicsWorld(spec);
          world.reset([
            createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xf4c542, x: sx, z: sz, radius: R }),
          ]);
          world.applyCueStrike(1, {
            yaw: Math.atan2(p.inZ, p.inX),
            elevationDeg: 2,
            speed,
            tipX: 0,
            tipY: 0,
          });

          let maxY = R;
          for (let step = 0; step < 1600; step++) {
            world.step(FIXED_DT);
            const b = world.balls[0];
            if (!b.pocketed) maxY = Math.max(maxY, b.y);
            if (step > 4 && world.isAtRest()) break;
          }

          expect(world.balls[0].pocketed).toBe(true);
          expect(maxY).toBeLessThanOrEqual(R + 0.0005);
        }
      }
    }
  });

  it('contains falling balls inside the 360-degree tapered pocket well with zero underground jaw hits', () => {
    const spec = resolveTableSpec('chinese8', 'tournament');
    const R = spec.ballRadius;
    const p = spec.pockets[1]; // TM side pocket
    const perpX = -p.inZ;
    const perpZ = p.inX;
    const angRad = (-26 * Math.PI) / 180;
    const ux = p.inX * Math.cos(angRad) + perpX * Math.sin(angRad);
    const uz = p.inZ * Math.cos(angRad) + perpZ * Math.sin(angRad);
    const tx = p.mouthX + perpX * 0.007;
    const tz = p.mouthZ + perpZ * 0.007;
    const sx = tx - ux * 0.28;
    const sz = tz - uz * 0.28;

    const world = new PhysicsWorld(spec);
    world.reset([
      createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xf4c542, x: sx, z: sz, radius: R }),
    ]);
    world.applyCueStrike(1, {
      yaw: Math.atan2(tz - sz, tx - sx),
      elevationDeg: 2,
      speed: 2.8,
      tipX: 0,
      tipY: 0,
    });

    let deepJawHits = 0;
    for (let step = 0; step < 600; step++) {
      const imps = world.step(FIXED_DT);
      const b = world.balls[0];
      if (b.pocketed) break;
      if (b.y < R * 0.72) {
        if (imps.some((imp) => imp.type === 'jaw' || imp.type === 'cushion')) {
          deepJawHits++;
        }
      }
      if (b.y <= 0) {
        const tDepth = Math.max(0, Math.min(1, -b.y / 0.156));
        const wellR = p.dropRadius * (1.0 - 0.12 * tDepth);
        const distFromDrop = Math.hypot(b.x - p.dropX, b.z - p.dropZ);
        expect(distFromDrop + R).toBeLessThanOrEqual(wellR + 0.001);
      }
    }

    expect(world.balls[0].pocketed).toBe(true);
    expect(deepJawHits).toBe(0);
  });

  it('matches realistic VP4/tournament rail-cut acceptance width on 9-Ball and Chinese 8-Ball corner pockets', () => {
    const measureCorner35Deg = (mode: 'chinese8' | 'nineBall', speed: number): number => {
      const spec = resolveTableSpec(mode, 'tournament');
      const R = spec.ballRadius;
      const p = spec.pockets[2];
      const perpX = -p.inZ;
      const perpZ = p.inX;
      const angRad = (35 * Math.PI) / 180;
      const ux = p.inX * Math.cos(angRad) + perpX * Math.sin(angRad);
      const uz = p.inZ * Math.cos(angRad) + perpZ * Math.sin(angRad);
      let potted = 0;
      for (let latMm = -54; latMm <= 54; latMm += 2) {
        const tx = p.mouthX + perpX * (latMm / 1000);
        const tz = p.mouthZ + perpZ * (latMm / 1000);
        const sx = tx - ux * 0.4;
        const sz = tz - uz * 0.4;
        if (Math.abs(sx) > spec.halfL - R - 0.005 || Math.abs(sz) > spec.halfW - R - 0.005) continue;
        const world = new PhysicsWorld(spec);
        world.reset([
          createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xf4c542, x: sx, z: sz, radius: R }),
        ]);
        world.applyCueStrike(1, { yaw: Math.atan2(tz - sz, tx - sx), elevationDeg: 2, speed, tipX: 0, tipY: 0 });
        world.simulateUntilRest(1500, FIXED_DT);
        if (world.balls[0].pocketed) potted++;
      }
      return potted * 2;
    };

    // Slow touch shots accept wider down the rail than hard shots; firm 9-Ball rail cuts stay generous
    const c8Slow = measureCorner35Deg('chinese8', 1.2);
    const c8Fast = measureCorner35Deg('chinese8', 3.6);
    expect(c8Slow).toBeGreaterThanOrEqual(56);
    expect(c8Slow).toBeGreaterThanOrEqual(c8Fast);

    const nineMed = measureCorner35Deg('nineBall', 2.2);
    const nineFast = measureCorner35Deg('nineBall', 3.6);
    expect(nineMed).toBeGreaterThanOrEqual(76);
    expect(nineFast).toBeGreaterThanOrEqual(70);
  });
});

describe('Phase 1 (v1.3.0): 240Hz Trajectory Parity, Zero-Jank Solver, Bank Shortening, Hop, Nap & Symmetric Break', () => {
  it('maintains 0.000 mm Trajectory Parity between headless AimAssist preview and live 240Hz PhysicsWorld across cut, bank, swerve, and jump shots', () => {
    const spec = resolveTableSpec('chinese8', 'tournament');
    const R = spec.ballRadius;

    const scenarios = [
      // 1. Cut shot with side English
      {
        balls: [
          createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.55, z: 0.08, radius: R }),
          createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xf4c542, x: 0.18, z: -0.02, radius: R }),
        ],
        strike: { yaw: -0.145, elevationDeg: 3, speed: 3.4, tipX: 0.35, tipY: -0.25, cueType: 'play_cue' as const },
      },
      // 2. Firm cross-bank shot
      {
        balls: [
          createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.3, z: 0.22, radius: R }),
          createBallState({ id: 4, number: 4, kind: 'solid', colorHex: 0x7b3fb2, x: 0.08, z: -0.36, radius: R }),
        ],
        strike: { yaw: -0.98, elevationDeg: 3, speed: 4.2, tipX: 0, tipY: 0.1, cueType: 'play_cue' as const },
      },
      // 3. Elevated massé swerve
      {
        balls: [
          createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.6, z: -0.1, radius: R }),
          createBallState({ id: 2, number: 2, kind: 'solid', colorHex: 0x1c59a8, x: 0.35, z: 0.18, radius: R }),
        ],
        strike: { yaw: 0.02, elevationDeg: 48, speed: 3.6, tipX: 0.55, tipY: -0.1, cueType: 'play_cue' as const },
      },
      // 4. Jump Cue obstacle hop
      {
        balls: [
          createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.58, z: -0.18, radius: R }),
          createBallState({ id: 7, number: 7, kind: 'solid', colorHex: 0x7a1c1c, x: -0.26, z: -0.24, radius: R }),
          createBallState({ id: 9, number: 9, kind: 'nine', colorHex: 0xf4c542, x: 0.56, z: -0.44, radius: R }),
        ],
        strike: { yaw: Math.atan2(-0.26, 1.14), elevationDeg: 26, speed: 4.4, tipX: 0, tipY: 0, cueType: 'jump_cue' as const },
      },
    ];

    const scratch = new PhysicsWorld(spec);
    for (const sc of scenarios) {
      const live = new PhysicsWorld(spec);
      live.reset(sc.balls);
      scratch.copyStateFrom(live);

      live.applyCueStrike(0, { ...sc.strike, deterministicPreview: true });
      scratch.applyCueStrike(0, { ...sc.strike, deterministicPreview: true });

      for (let step = 0; step < 440; step++) {
        live.step(FIXED_DT);
        scratch.step(FIXED_DT, { headless: true });
        for (let bi = 0; bi < live.balls.length; bi++) {
          expect(Math.abs(scratch.balls[bi].x - live.balls[bi].x)).toBe(0);
          expect(Math.abs(scratch.balls[bi].y - live.balls[bi].y)).toBe(0);
          expect(Math.abs(scratch.balls[bi].z - live.balls[bi].z)).toBe(0);
        }
      }
      expect(scratch.getShotEvents().firstContactBallId).toBe(live.getShotEvents().firstContactBallId);
    }
  });

  it('completes 440-step 240Hz headless preview on a 22-ball 12ft Snooker rack in < 2.0 ms average', () => {
    const spec = resolveTableSpec('snooker', 'tournament', null, null, 'standard');
    const R = spec.ballRadius;
    const balls = [
      createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -1.1, z: 0.14, radius: R }),
    ];
    let id = 1;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        balls.push(
          createBallState({
            id: id++,
            number: 1,
            kind: 'red',
            colorHex: 0xc92a2a,
            x: spec.footSpotX + 0.12 + row * R * 1.734,
            z: (col - row * 0.5) * (2 * R + 0.0004),
            radius: R,
          })
        );
      }
    }
    const colorCoords = [
      [-1.04, -0.292],
      [-1.04, 0.292],
      [-1.04, 0],
      [0, 0],
      [spec.footSpotX, 0],
      [1.45, 0],
    ];
    for (let c = 0; c < colorCoords.length; c++) {
      balls.push(
        createBallState({
          id: id++,
          number: c + 2,
          kind: 'blue',
          colorHex: 0x1c59a8,
          x: colorCoords[c][0],
          z: colorCoords[c][1],
          radius: R,
        })
      );
    }
    expect(balls).toHaveLength(22);

    const baseWorld = new PhysicsWorld(spec);
    baseWorld.reset(balls);
    const scratch = new PhysicsWorld(spec, baseWorld.geometry);

    // Mirror AimAssistOverlay's exact 440-step early-exit conditions on a 22-ball Snooker rack
    const runPreview = (yaw: number) => {
      scratch.copyStateFrom(baseWorld);
      scratch.applyCueStrike(0, {
        yaw,
        elevationDeg: 3,
        speed: 3.6,
        tipX: 0.2,
        tipY: -0.15,
        cueType: 'play_cue',
        deterministicPreview: true,
      });
      let firstBallId: number | null = null;
      let cueAfterSteps = 0;
      let targetSteps = 0;
      for (let s = 0; s < 440; s++) {
        scratch.step(FIXED_DT, { headless: true });
        const ev = scratch.getShotEvents();
        if (firstBallId === null && ev.firstContactBallId !== null) {
          firstBallId = ev.firstContactBallId;
        } else if (firstBallId !== null) {
          cueAfterSteps++;
          targetSteps++;
          if (targetSteps >= 230 && cueAfterSteps >= 68) break;
        }
        if (scratch.isAtRest()) break;
      }
    };

    // Warm up JIT
    for (let w = 0; w < 8; w++) runPreview(-0.08 + w * 0.01);

    const N = 24;
    const t0 = performance.now();
    for (let k = 0; k < N; k++) {
      runPreview(-0.12 + k * 0.004);
    }
    const avgMs = (performance.now() - t0) / N;
    // < 2.0 ms on local Apple Silicon / desktop CPUs; < 15.0 ms ceiling under 8-worker shared CI VM contention
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    const isCi = Boolean(env?.CI || env?.GITHUB_ACTIONS);
    expect(avgMs).toBeLessThan(isCi ? 15.0 : 2.0);
  });

  it('produces 0.0000 mm mirror-symmetric break scatter on a dead-center 15-ball rack regardless of ball array order', () => {
    const spec = resolveTableSpec('chinese8', 'tournament');
    const engine = new Chinese8BallEngine();
    const initialRack = engine.createInitialRack();
    // Place cue ball dead-center on x-axis
    initialRack[0].x = spec.headStringX - 0.1;
    initialRack[0].z = 0;

    // Identify left/right symmetric pairs in the 5-row triangle
    const pairs: Array<[number, number]> = [];
    for (let i = 1; i < initialRack.length; i++) {
      const a = initialRack[i];
      if (a.z <= 1e-6) continue;
      const mirror = initialRack.find(
        (b) => Math.abs(b.x - a.x) < 1e-5 && Math.abs(b.z + a.z) < 1e-5
      );
      expect(mirror).toBeDefined();
      pairs.push([a.id, mirror!.id]);
    }
    expect(pairs.length).toBe(6);

    const worldA = new PhysicsWorld(spec);
    worldA.reset(initialRack);
    worldA.applyCueStrike(0, { yaw: 0, elevationDeg: 3, speed: 8.6, tipX: 0, tipY: 0, cueType: 'break_cue' });
    worldA.simulateUntilRest(4800, FIXED_DT);

    for (const [idPos, idNeg] of pairs) {
      const bp = worldA.getBallById(idPos)!;
      const bn = worldA.getBallById(idNeg)!;
      expect(bp.pocketed).toBe(bn.pocketed);
      if (!bp.pocketed) {
        expect(Math.abs(bp.x - bn.x)).toBeLessThan(1e-7);
        expect(Math.abs(bp.z + bn.z)).toBeLessThan(1e-7);
      }
    }

    // Reversing object-ball array order must yield identical resting coordinates
    const reversedOrder = [initialRack[0], ...initialRack.slice(1).reverse()];
    const worldB = new PhysicsWorld(spec);
    worldB.reset(reversedOrder);
    worldB.applyCueStrike(0, { yaw: 0, elevationDeg: 3, speed: 8.6, tipX: 0, tipY: 0, cueType: 'break_cue' });
    worldB.simulateUntilRest(4800, FIXED_DT);

    for (const b of initialRack) {
      const fa = worldA.getBallById(b.id)!;
      const fb = worldB.getBallById(b.id)!;
      expect(fb.pocketed).toBe(fa.pocketed);
      expect(Math.abs(fb.x - fa.x)).toBeLessThan(1e-7);
      expect(Math.abs(fb.z - fa.z)).toBeLessThan(1e-7);
    }
  });

  it('shortens cross-bank rebound angles at high speed, triggers over-nose cushion hop, and drifts slow Snooker rolls toward +x nap', () => {
    const spec = resolveTableSpec('nineBall', 'tournament');
    const R = spec.ballRadius;

    // 1. Bank Shortening + over-nose cushion hop on firm 50° bank against top-right long rail
    const measureBank = (speed: number) => {
      const w = new PhysicsWorld(spec);
      w.reset([createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: 0.28, z: -0.22, radius: R })]);
      w.applyCueStrike(0, {
        yaw: (-52 * Math.PI) / 180,
        elevationDeg: 2,
        speed,
        tipX: 0,
        tipY: 0,
      });
      let reboundAngle = 0;
      let maxYAfterRail = R;
      let hitRail = false;
      for (let s = 0; s < 240; s++) {
        const imps = w.step(FIXED_DT);
        const c = w.getCueBall()!;
        if (!hitRail && imps.some((e) => e.type === 'cushion')) {
          hitRail = true;
          // Angle relative to +z normal of top rail (-halfW)
          reboundAngle = Math.atan2(Math.abs(c.vx), Math.abs(c.vz));
        }
        if (hitRail) maxYAfterRail = Math.max(maxYAfterRail, c.y);
      }
      return { hitRail, reboundAngle, maxYAfterRail };
    };

    const softBank = measureBank(1.3);
    const hardBank = measureBank(5.6);
    expect(softBank.hitRail).toBe(true);
    expect(hardBank.hitRail).toBe(true);
    // Hard bank compresses cushion nose and rebounds steeper (shorter angle from rail normal)
    expect(hardBank.reboundAngle).toBeLessThan(softBank.reboundAngle - 0.04);
    expect(hardBank.maxYAfterRail).toBeGreaterThan(R + 0.0005);

    // 2. Snooker slow-roll lateral Cloth Nap drift toward +x (black-spot end)
    const napOffSpec = resolveTableSpec('snooker', 'tournament', null, null, 'off');
    const napStdSpec = resolveTableSpec('snooker', 'tournament', null, null, 'standard');
    const napTourSpec = resolveTableSpec('snooker', 'tournament', null, null, 'tournament');

    const rollAcrossTable = (s: typeof napOffSpec) => {
      const w = new PhysicsWorld(s);
      w.reset([createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: 0, z: -0.55, radius: s.ballRadius })]);
      w.applyCueStrike(0, { yaw: Math.PI / 2, elevationDeg: 2, speed: 0.62, tipX: 0, tipY: 0 });
      w.simulateUntilRest(3600, FIXED_DT);
      return w.getCueBall()!.x;
    };

    const xOff = rollAcrossTable(napOffSpec);
    const xStd = rollAcrossTable(napStdSpec);
    const xTour = rollAcrossTable(napTourSpec);
    expect(Math.abs(xOff)).toBeLessThan(1e-4);
    expect(xStd).toBeGreaterThan(0.008); // > 8 mm baulk-to-black drift
    expect(xTour).toBeGreaterThan(xStd);
  });
});
