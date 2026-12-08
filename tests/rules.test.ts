import { describe, expect, it } from 'vitest';
import type { ShotEvents } from '../src/types/game';
import { Chinese8BallEngine } from '../src/rules/Chinese8BallEngine';
import { NineBallEngine } from '../src/rules/NineBallEngine';
import { SnookerEngine } from '../src/rules/SnookerEngine';
import { SNOOKER_SPOTS } from '../src/physics/tableSpecs';

function makeEvents(overrides: Partial<ShotEvents> = {}): ShotEvents {
  return {
    cueHit: true,
    miscue: false,
    firstContactBallId: null,
    pottedBalls: [],
    cushionContactsAfterContact: new Set<number>(),
    allCushionContacts: new Set<number>(),
    cueBallScratched: false,
    jumpedOffTable: [],
    impacts: [],
    duration: 1.0,
    ...overrides,
  };
}

describe('Chinese 8-Ball rules', () => {
  it('triggers illegal-break choice when only 2 object balls hit rails and no pot', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);
    const dec = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        allCushionContacts: new Set([1, 2]),
        cushionContactsAfterContact: new Set([1, 2]),
      }),
      balls
    );

    expect(dec.pendingDecision?.kind).toBe('illegal_break');
    expect(dec.nextPlayer).toBe(1);
    expect(dec.pendingDecision?.choices.map((c) => c.id)).toContain('rebreak');
  });

  it('re-spots 8-ball potted on legal break and keeps breaker turn', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);
    const eight = balls.find((b) => b.id === 8)!;
    eight.pocketed = true;
    eight.active = false;

    const dec = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        pottedBalls: [{ ballId: 8, pocketIndex: 2, time: 0.4 }],
        allCushionContacts: new Set([1, 2, 3, 4]),
        cushionContactsAfterContact: new Set([1, 2, 3, 4]),
      }),
      balls
    );

    expect(dec.frameOver).toBe(false);
    expect(dec.nextPlayer).toBe(0);
    expect(dec.reSpottedBallIds).toContain(8);
    expect(eight.active).toBe(true);
    expect(eight.pocketed).toBe(false);
  });

  it('awards full-table Ball-in-Hand on scratch', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);
    // Dry legal break first
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );

    const dec = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        cueBallScratched: true,
        cushionContactsAfterContact: new Set([1]),
      }),
      balls
    );

    expect(dec.foul).toBe(true);
    expect(dec.ballInHand).toBe('anywhere');
    expect(dec.nextPlayer).toBe(0);
  });
  it('treats potting the first-contacted ball on open table, assigned group, and 8-ball as legal without false wrong-ball foul', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);

    // Legal break with 1 ball potted -> open table, P0 continues
    const b1 = balls.find((b) => b.id === 1)!;
    b1.pocketed = true;
    b1.active = false;
    const brk = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        pottedBalls: [{ ballId: 1, pocketIndex: 0, time: 0.4 }],
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );
    expect(brk.foul).toBe(false);
    expect(brk.nextPlayer).toBe(0);

    // Post-break open table: hit & pot solid #2 -> must claim solids with NO foul
    const b2 = balls.find((b) => b.id === 2)!;
    b2.pocketed = true;
    b2.active = false;
    const claim = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 2,
        pottedBalls: [{ ballId: 2, pocketIndex: 1, time: 0.5 }],
      }),
      balls
    );
    expect(claim.foul).toBe(false);
    expect(claim.nextPlayer).toBe(0);
    expect(engine.getHudState(balls).players[0].group).toBe('solid');

    // Assigned solid: hit & pot remaining solids #3..#7 -> transitions cleanly to 8-ball
    for (const id of [3, 4, 5, 6, 7]) {
      const b = balls.find((x) => x.id === id)!;
      b.pocketed = true;
      b.active = false;
      const shot = engine.evaluateShot(
        makeEvents({
          firstContactBallId: id,
          pottedBalls: [{ ballId: id, pocketIndex: 2, time: 0.5 }],
        }),
        balls
      );
      expect(shot.foul).toBe(false);
      expect(shot.nextPlayer).toBe(0);
    }
    expect(engine.getHudState(balls).players[0].group).toBe('eight');

    // Final 8-ball potted into called pocket #2 -> must WIN frame, not foul!
    const b8 = balls.find((b) => b.id === 8)!;
    b8.pocketed = true;
    b8.active = false;
    const win = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 8,
        pottedBalls: [{ ballId: 8, pocketIndex: 2, time: 0.6 }],
      }),
      balls,
      2
    );
    expect(win.foul).toBe(false);
    expect(win.frameOver).toBe(true);
    expect(win.winner).toBe(0);
  });
  it('adjudicates Double-Hit foul when doubleHitFoul is flagged on post-break shot', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);
    // Legal dry break first
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );

    const dec = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 2,
        cushionContactsAfterContact: new Set([2]),
        doubleHit: true,
        doubleHitFoul: true,
      }),
      balls
    );
    expect(dec.foul).toBe(true);
    expect(dec.ballInHand).toBe('anywhere');
    expect(dec.foulReasonEn).toContain('Double-Hit');
  });
});

describe('American 9-Ball rules', () => {
  it('enables push_out after a legal non-potting break', () => {
    const engine = new NineBallEngine();
    const balls = engine.startNewFrame(0);
    const dec = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );

    expect(dec.foul).toBe(false);
    expect(dec.pendingDecision?.kind).toBe('push_out');
    expect(dec.nextPlayer).toBe(1);
  });

  it('awards rack to Player 2 immediately on Player 1 third consecutive foul', () => {
    const engine = new NineBallEngine();
    const balls = engine.startNewFrame(0);

    // Legal break by P1, dry -> P2 turn
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );
    engine.applyChoice('play_normal', balls);

    // P2 legal dry shot -> P1 turn
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        cushionContactsAfterContact: new Set([1]),
      }),
      balls
    );

    // P1 Foul #1
    const f1 = engine.evaluateShot(makeEvents({ firstContactBallId: null }), balls);
    expect(f1.foul).toBe(true);
    expect(f1.frameOver).toBe(false);

    // P2 legal dry shot -> back to P1
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        cushionContactsAfterContact: new Set([1]),
      }),
      balls
    );

    // P1 Foul #2
    const f2 = engine.evaluateShot(makeEvents({ firstContactBallId: 2 }), balls);
    expect(f2.foul).toBe(true);
    expect(f2.frameOver).toBe(false);

    // P2 legal dry shot -> back to P1
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        cushionContactsAfterContact: new Set([1]),
      }),
      balls
    );

    // P1 Foul #3 -> Immediate frame loss!
    const f3 = engine.evaluateShot(makeEvents({ firstContactBallId: null }), balls);
    expect(f3.frameOver).toBe(true);
    expect(f3.winner).toBe(1);
  });

  it('awards immediate win on legal 1->9 combination pot', () => {
    const engine = new NineBallEngine();
    const balls = engine.startNewFrame(0);

    // Legal break with pot of ball 2 so P1 continues
    const b2 = balls.find((b) => b.id === 2)!;
    b2.pocketed = true;
    b2.active = false;
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        pottedBalls: [{ ballId: 2, pocketIndex: 2, time: 0.4 }],
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );
    engine.applyChoice('play_normal', balls);

    // Legal 1 -> 9 combo
    const b9 = balls.find((b) => b.id === 9)!;
    b9.pocketed = true;
    b9.active = false;
    const dec = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        pottedBalls: [{ ballId: 9, pocketIndex: 5, time: 0.6 }],
        cushionContactsAfterContact: new Set([1]),
      }),
      balls
    );

    expect(dec.frameOver).toBe(true);
    expect(dec.winner).toBe(0);
  });
});

describe('WPBSA 15-Red Snooker rules', () => {
  it('unlocks color nomination on red pot and re-spots black on black spot or pink spot if occupied', () => {
    const engine = new SnookerEngine();
    const balls = engine.startNewFrame(0);

    // Pot Red #1
    const red1 = balls.find((b) => b.id === 1)!;
    red1.pocketed = true;
    red1.active = false;
    const d1 = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        pottedBalls: [{ ballId: 1, pocketIndex: 2, time: 0.4 }],
      }),
      balls
    );
    expect(d1.foul).toBe(false);
    expect(d1.nextPlayer).toBe(0);
    expect(engine.getHudState(balls).needsColorNomination).toBe(true);

    // Nominate and pot Black (id 21) with black spot free -> re-spots on black spot
    engine.setNominatedColor(7);
    const black = balls.find((b) => b.id === 21)!;
    black.pocketed = true;
    black.active = false;
    const d2 = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 21,
        pottedBalls: [{ ballId: 21, pocketIndex: 2, time: 0.4 }],
      }),
      balls
    );
    expect(d2.foul).toBe(false);
    expect(d2.reSpottedBallIds).toContain(21);
    expect(black.x).toBeCloseTo(SNOOKER_SPOTS.black.x, 3);
    expect(black.z).toBeCloseTo(SNOOKER_SPOTS.black.z, 3);

    // Now occupy black spot with a red and free pink spot, then re-spot black -> goes to pink spot
    const red2 = balls.find((b) => b.id === 2)!;
    red2.x = SNOOKER_SPOTS.black.x;
    red2.z = SNOOKER_SPOTS.black.z;
    const pink = balls.find((b) => b.id === 20)!;
    pink.x = 0.2;
    pink.z = 0.4;

    black.pocketed = true;
    black.active = false;
    engine.reSpotColor(black, balls);
    expect(black.x).toBeCloseTo(SNOOKER_SPOTS.pink.x, 3);
    expect(black.z).toBeCloseTo(SNOOKER_SPOTS.pink.z, 3);
  });

  it('offers free_ball after a foul that leaves opponent snookered on all balls-on', () => {
    const engine = new SnookerEngine();
    const balls = engine.startNewFrame(0);

    // Clear all reds except Red #1 so we can set up an exact snooker behind Blue
    for (const b of balls) {
      if (b.kind === 'red' && b.id !== 1) {
        b.pocketed = true;
        b.active = false;
      }
    }

    const cue = balls.find((b) => b.id === 0)!;
    const blue = balls.find((b) => b.id === 19)!;
    const red1 = balls.find((b) => b.id === 1)!;

    // Place cue -> blue -> red1 collinearly with blue blocking both edges of red1
    cue.x = -0.5;
    cue.z = 0;
    blue.x = -0.25;
    blue.z = 0;
    red1.x = 0.2;
    red1.z = 0;

    const dec = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 19, // Fouled by hitting blue when red is on
      }),
      balls
    );

    expect(dec.foul).toBe(true);
    expect(dec.pendingDecision?.kind).toBe('snooker_foul');
    expect(dec.pendingDecision?.choices.map((c) => c.id)).toContain('snooker_free_ball');
  });
});

describe('Snooker Touching Ball rule', () => {
  it('credits playing away cleanly from a touching Red as legal contact and fouls if touching ball moves', () => {
    const engine = new SnookerEngine();
    const balls = engine.startNewFrame(0);
    const red = balls.find((b) => b.kind === 'red')!;

    // Playing away cleanly from touching Red without hitting any other ball -> legal, NO foul!
    const cleanAway = engine.evaluateShot(
      makeEvents({
        firstContactBallId: null,
        touchingBallIds: [red.id],
        touchingBallMoved: false,
      }),
      balls
    );
    expect(cleanAway.foul).toBe(false);

    // Pushing/moving the touching Red -> Push foul (4 pts to opponent)!
    const pushed = engine.evaluateShot(
      makeEvents({
        firstContactBallId: red.id,
        touchingBallIds: [red.id],
        touchingBallMoved: true,
      }),
      balls
    );
    expect(pushed.foul).toBe(true);
    expect(pushed.foulReasonEn).toContain('Push foul');
  });
});
