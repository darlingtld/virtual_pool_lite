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

  it('awards behind-head-string Ball-in-Hand on break scratch and enforces kitchen target restriction', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);
    const scratch = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        cueBallScratched: true,
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );
    expect(scratch.foul).toBe(true);
    expect(scratch.ballInHand).toBe('behind_head_string');
    expect(scratch.nextPlayer).toBe(1);

    // Move ball #2 inside kitchen while others remain outside, capture pre-shot, then hit #2 first -> foul
    const b2 = balls.find((b) => b.id === 2)!;
    b2.x = engine.spec.headStringX - 0.15;
    b2.z = 0.2;
    engine.capturePreShotState(balls);
    const badKitchenShot = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 2,
        cushionContactsAfterContact: new Set([2]),
      }),
      balls
    );
    expect(badKitchenShot.foul).toBe(true);
    expect(badKitchenShot.foulReasonEn).toContain('kitchen');
  });

  it('keeps table OPEN on mixed solid+stripe pot on open table and loses frame if 8-ball potted without pocket call', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);
    // Legal break with 1 pot so P0 stays on open table
    const b1 = balls.find((b) => b.id === 1)!;
    b1.pocketed = true;
    b1.active = false;
    engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        pottedBalls: [{ ballId: 1, pocketIndex: 0, time: 0.4 }],
        allCushionContacts: new Set([1, 2, 3, 4]),
      }),
      balls
    );

    // Mixed pot: solid #2 + stripe #9 -> table stays OPEN, shooter continues
    const b2 = balls.find((b) => b.id === 2)!;
    const b9 = balls.find((b) => b.id === 9)!;
    b2.pocketed = true;
    b2.active = false;
    b9.pocketed = true;
    b9.active = false;
    const mixed = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 2,
        pottedBalls: [
          { ballId: 2, pocketIndex: 2, time: 0.4 },
          { ballId: 9, pocketIndex: 5, time: 0.5 },
        ],
      }),
      balls
    );
    expect(mixed.foul).toBe(false);
    expect(mixed.nextPlayer).toBe(0);
    expect(engine.getHudState(balls).players[0].group).toBe('open');

    // Claim solids by potting #3..#7 cleanly
    for (const id of [3, 4, 5, 6, 7]) {
      const b = balls.find((x) => x.id === id)!;
      b.pocketed = true;
      b.active = false;
      engine.evaluateShot(
        makeEvents({
          firstContactBallId: id,
          pottedBalls: [{ ballId: id, pocketIndex: 2, time: 0.5 }],
        }),
        balls
      );
    }
    expect(engine.getHudState(balls).players[0].group).toBe('eight');

    // Potting 8-ball with declaredPocket === null must LOSE frame
    const b8 = balls.find((b) => b.id === 8)!;
    b8.pocketed = true;
    b8.active = false;
    const uncalledLoss = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 8,
        pottedBalls: [{ ballId: 8, pocketIndex: 2, time: 0.6 }],
      }),
      balls,
      null
    );
    expect(uncalledLoss.frameOver).toBe(true);
    expect(uncalledLoss.winner).toBe(1);
  });

  it('preserves break state and passes break to opponent on break shot-clock timeout', () => {
    const engine = new Chinese8BallEngine();
    const balls = engine.startNewFrame(0);
    const timeoutDec = engine.evaluateShot(makeEvents({ cueHit: false }), balls);
    expect(timeoutDec.foul).toBe(true);
    expect(timeoutDec.nextPlayer).toBe(1);
    expect(timeoutDec.ballInHand).toBe('behind_head_string');
    // Opponent's next shot is still evaluated as a break shot (illegal break if <4 rails)
    const oppBreak = engine.evaluateShot(
      makeEvents({ firstContactBallId: 1, allCushionContacts: new Set([1, 2]) }),
      balls
    );
    expect(oppBreak.pendingDecision?.kind).toBe('illegal_break');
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

  it('racks 2-ball on rear apex, enforces double-hit on Push Out, and tracks per-player pots independently', () => {
    const engine = new NineBallEngine();
    const balls = engine.startNewFrame(0);
    const b1 = balls.find((b) => b.id === 1)!;
    const b2 = balls.find((b) => b.id === 2)!;
    const b9 = balls.find((b) => b.id === 9)!;
    // 1 at front apex, 9 in center, 2 at rear apex (max X)
    const maxObjX = Math.max(...balls.filter((b) => b.id !== 0).map((b) => b.x));
    expect(b1.x).toBeCloseTo(engine.spec.footSpotX, 4);
    expect(b2.x).toBeCloseTo(maxObjX, 4);
    expect(b9.z).toBeCloseTo(0, 4);

    // Legal break with 1 pot by P0 -> P0 score = 1, P1 score = 0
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
    const hud = engine.getHudState(balls);
    expect(hud.players[0].score).toBe(1);
    expect(hud.players[1].score).toBe(0);

    // Declare Push Out and commit a Double-Hit -> must be judged a foul!
    engine.applyChoice('declare_push_out', balls);
    const pushFoul = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 3,
        doubleHit: true,
        doubleHitFoul: true,
      }),
      balls
    );
    expect(pushFoul.foul).toBe(true);
    expect(pushFoul.foulReasonEn).toContain('Double-Hit');
    expect(pushFoul.ballInHand).toBe('anywhere');
  });

  it('enforces WPA 3-Point Break Rule when enabled and preserves break on shot-clock timeout', () => {
    const engine = new NineBallEngine();
    engine.setThreePointBreak(true);
    const balls = engine.startNewFrame(0);

    // Break shot-clock timeout -> foul, opponent inherits break
    const timeout = engine.evaluateShot(makeEvents({ cueHit: false }), balls);
    expect(timeout.foul).toBe(true);
    expect(timeout.nextPlayer).toBe(1);
    expect(timeout.ballInHand).toBe('behind_head_string');

    // Opponent breaks: 1 potted + 1 crossed head string = 2 points (< 3) -> illegal_break choice (and 9-ball re-spots if potted)
    const b9 = balls.find((b) => b.id === 9)!;
    b9.pocketed = true;
    b9.active = false;
    const illegal3pt = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        pottedBalls: [{ ballId: 9, pocketIndex: 2, time: 0.4 }],
        allCushionContacts: new Set([1, 2, 3, 4]),
        headStringCrossings: new Set([3]),
      }),
      balls
    );
    expect(illegal3pt.frameOver).toBe(false);
    expect(illegal3pt.pendingDecision?.kind).toBe('illegal_break');
    expect(illegal3pt.reSpottedBallIds).toContain(9);
    expect(b9.active).toBe(true);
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

  it('accepts Free Ball pot without aim-assist declaredBall and fouls if Free Ball snookers opponent', () => {
    const engine = new SnookerEngine();
    const balls = engine.startNewFrame(0);
    for (const b of balls) {
      if (b.kind === 'red' && b.id !== 1) {
        b.pocketed = true;
        b.active = false;
      }
    }
    const cue = balls.find((b) => b.id === 0)!;
    const blue = balls.find((b) => b.id === 19)!;
    const red1 = balls.find((b) => b.id === 1)!;
    cue.x = -0.5;
    cue.z = 0;
    blue.x = -0.25;
    blue.z = 0;
    red1.x = 0.2;
    red1.z = 0;

    // Foul leaves P1 snookered -> P1 elects Free Ball
    engine.evaluateShot(makeEvents({ firstContactBallId: 19 }), balls);
    engine.applyChoice('snooker_free_ball', balls);

    // Case A: P1 pots Blue as Free Ball with declaredBall=null (aimAssist off) -> legal, +1 pt, Blue re-spots, next is color
    blue.pocketed = true;
    blue.active = false;
    const potFree = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 19,
        pottedBalls: [{ ballId: 19, pocketIndex: 2, time: 0.4 }],
      }),
      balls,
      null,
      null
    );
    expect(potFree.foul).toBe(false);
    expect(potFree.nextPlayer).toBe(1);
    expect(potFree.reSpottedBallIds).toContain(19);
    expect(engine.getHudState(balls).needsColorNomination).toBe(true);
    // Score was +5 from foul, now +1 from free ball = 6
    expect(engine.getHudState(balls).players[1].score).toBe(6);

    // Case B: New snooker -> Free Ball safety that leaves opponent snookered directly behind Blue -> FOUL!
    const engine2 = new SnookerEngine();
    const balls2 = engine2.startNewFrame(0);
    for (const b of balls2) {
      if (b.kind === 'red' && b.id !== 1) {
        b.pocketed = true;
        b.active = false;
      }
    }
    const cue2 = balls2.find((b) => b.id === 0)!;
    const blue2 = balls2.find((b) => b.id === 19)!;
    const red2 = balls2.find((b) => b.id === 1)!;
    cue2.x = -0.5;
    cue2.z = 0;
    blue2.x = -0.25;
    blue2.z = 0;
    red2.x = 0.2;
    red2.z = 0;
    engine2.evaluateShot(makeEvents({ firstContactBallId: 19 }), balls2);
    engine2.applyChoice('snooker_free_ball', balls2);
    // Play safety touching Blue, leaving cue still snookered behind Blue on Red1
    const snookerBehindFree = engine2.evaluateShot(
      makeEvents({ firstContactBallId: 19 }),
      balls2,
      null,
      19
    );
    expect(snookerBehindFree.foul).toBe(true);
    expect(snookerBehindFree.foulReasonEn).toContain('Free Ball');
  });

  it('offers Foul & Miss with snapshot restoration and resolves final-black foul immediately', () => {
    const engine = new SnookerEngine();
    const balls = engine.startNewFrame(0);
    const cue = balls.find((b) => b.id === 0)!;
    const origCueX = cue.x;
    const origCueZ = cue.z;

    engine.capturePreShotState(balls);
    // Simulate cue moving and missing all reds
    cue.x = 0.4;
    cue.z = 0.3;
    const missDec = engine.evaluateShot(makeEvents({ firstContactBallId: null }), balls);
    expect(missDec.foul).toBe(true);
    expect(missDec.pendingDecision?.choices.map((c) => c.id)).toContain('snooker_foul_and_miss');

    // Apply Foul & Miss -> keeps +4 penalty for P1, restores cue ball to original position, P0 replays
    const restored = engine.applyChoice('snooker_foul_and_miss', balls);
    expect(restored.nextPlayer).toBe(0);
    expect(engine.getHudState(balls).players[1].score).toBe(4);
    expect(balls.find((b) => b.id === 0)!.x).toBeCloseTo(origCueX, 4);
    expect(balls.find((b) => b.id === 0)!.z).toBeCloseTo(origCueZ, 4);

    // Final black instant resolution: clear all reds + yellow..pink, enter colors_sequence on black
    const engineFin = new SnookerEngine();
    const ballsFin = engineFin.startNewFrame(0);
    for (const b of ballsFin) {
      if (b.id !== 0 && b.number !== 6 && b.number !== 7) {
        b.pocketed = true;
        b.active = false;
      }
    }
    // Dry miss transitions to colors_sequence (pink=6 on)
    engineFin.evaluateShot(makeEvents({ firstContactBallId: null }), ballsFin);
    engineFin.applyChoice('snooker_play', ballsFin);
    // P1 pots Pink (6 pts -> score 10:0), advancing to final Black (7)
    const pink = ballsFin.find((b) => b.number === 6)!;
    pink.pocketed = true;
    pink.active = false;
    engineFin.evaluateShot(
      makeEvents({ firstContactBallId: pink.id, pottedBalls: [{ ballId: pink.id, pocketIndex: 2, time: 0.4 }] }),
      ballsFin
    );
    // P1 fouls on final Black (in-off, +7 to P0 -> score 7:10) -> frame MUST end immediately with P1 winning 10:7!
    const finalFoul = engineFin.evaluateShot(
      makeEvents({ firstContactBallId: null, cueBallScratched: true }),
      ballsFin
    );
    expect(finalFoul.frameOver).toBe(true);
    expect(finalFoul.winner).toBe(1);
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

  it('penalizes pushing a touching non-on color ball by at least its point value', () => {
    const engine = new SnookerEngine();
    const balls = engine.startNewFrame(0);
    const blue = balls.find((b) => b.number === 5)!;
    const pushedNonOn = engine.evaluateShot(
      makeEvents({
        firstContactBallId: 1,
        touchingBallIds: [blue.id],
        touchingBallMoved: true,
      }),
      balls
    );
    expect(pushedNonOn.foul).toBe(true);
    expect(engine.getHudState(balls).players[1].score).toBe(5);
  });
});
