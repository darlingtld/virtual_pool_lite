import type {
  BallKind,
  BallState,
  DecisionChoice,
  HudSnapshot,
  PlayerIndex,
  ShotEvents,
  TableSpec,
  TurnDecision,
} from '../types/game';
import { createBallState } from '../physics/PhysicsWorld';
import { SNOOKER_BALL_COLORS, SNOOKER_SPOTS, TABLE_SPECS } from '../physics/tableSpecs';
import {
  isBallFullVisible,
  isCueInsideBounds,
  isSpotOccupied,
  placeCueBall,
  reSpotBallOnAxis,
  type RuleEngine,
} from './RuleEngine';

const COLOR_SPECS: Array<{
  id: number;
  number: number;
  kind: BallKind;
  points: number;
  nameZh: string;
  nameEn: string;
  spot: { x: number; z: number };
}> = [
  { id: 16, number: 2, kind: 'yellow', points: 2, nameZh: '黄球', nameEn: 'Yellow', spot: SNOOKER_SPOTS.yellow },
  { id: 17, number: 3, kind: 'green', points: 3, nameZh: '绿球', nameEn: 'Green', spot: SNOOKER_SPOTS.green },
  { id: 18, number: 4, kind: 'brown', points: 4, nameZh: '棕球', nameEn: 'Brown', spot: SNOOKER_SPOTS.brown },
  { id: 19, number: 5, kind: 'blue', points: 5, nameZh: '蓝球', nameEn: 'Blue', spot: SNOOKER_SPOTS.blue },
  { id: 20, number: 6, kind: 'pink', points: 6, nameZh: '粉球', nameEn: 'Pink', spot: SNOOKER_SPOTS.pink },
  { id: 21, number: 7, kind: 'black', points: 7, nameZh: '黑球', nameEn: 'Black', spot: SNOOKER_SPOTS.black },
];

type SnookerBallOnPhase = 'red' | 'color_after_red' | 'colors_sequence' | 'respotted_black';

export class SnookerEngine implements RuleEngine {
  public readonly mode = 'snooker' as const;
  public readonly spec: TableSpec = TABLE_SPECS.snooker;
  public activePlayer: PlayerIndex = 0;
  public framesWon: [number, number] = [0, 0];

  private scores: [number, number] = [0, 0];
  private currentBreak: [number, number] = [0, 0];
  private highestBreak: [number, number] = [0, 0];
  private phase: SnookerBallOnPhase = 'red';
  private sequenceColorNumber = 2; // 2..7 during colors_sequence
  private nominatedColorNumber: number | null = null;
  private freeBallActive = false;
  private freeBallTargetId: number | null = null;
  private ballInHand: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere' = 'd_zone';
  private frameOver = false;
  private winner: PlayerIndex | undefined;
  private winReasonZh = '';
  private winReasonEn = '';
  private preShotSnapshot: {
    balls: BallState[];
    phase: SnookerBallOnPhase;
    sequenceColorNumber: number;
    nominatedColorNumber: number | null;
    freeBallActive: boolean;
    freeBallTargetId: number | null;
    ballInHand: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere';
    shooter: PlayerIndex;
  } | null = null;
  private lastBannerZh = '斯诺克开球 — 请在D区内摆放白球击打红球';
  private lastBannerEn = 'Snooker Break — Place cue ball in D-zone, Red is on';

  public createInitialRack(): BallState[] {
    const R = this.spec.ballRadius;
    const gap = 0.0005;
    const d = 2 * R + gap;
    const rowDx = d * Math.sin(Math.PI / 3);
    const balls: BallState[] = [];

    // Cue ball inside D-zone
    balls.push(
      createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: SNOOKER_BALL_COLORS[0],
        points: 0,
        x: SNOOKER_SPOTS.baulkX - 0.14,
        z: 0.12,
        radius: R,
      })
    );

    // 15 Reds triangle behind pink spot
    let redId = 1;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        balls.push(
          createBallState({
            id: redId++,
            number: 1,
            kind: 'red',
            colorHex: SNOOKER_BALL_COLORS[1],
            points: 1,
            x: SNOOKER_SPOTS.redApexX + row * rowDx,
            z: (col - row * 0.5) * d,
            radius: R,
          })
        );
      }
    }

    // 6 Colors on exact WPBSA spots
    for (const c of COLOR_SPECS) {
      balls.push(
        createBallState({
          id: c.id,
          number: c.number,
          kind: c.kind,
          colorHex: SNOOKER_BALL_COLORS[c.number],
          points: c.points,
          x: c.spot.x,
          z: c.spot.z,
          radius: R,
        })
      );
    }

    return balls;
  }

  public startNewFrame(breaker: PlayerIndex = 0): BallState[] {
    this.activePlayer = breaker;
    this.scores = [0, 0];
    this.currentBreak = [0, 0];
    this.phase = 'red';
    this.sequenceColorNumber = 2;
    this.nominatedColorNumber = null;
    this.freeBallActive = false;
    this.freeBallTargetId = null;
    this.ballInHand = 'd_zone';
    this.frameOver = false;
    this.winner = undefined;
    this.winReasonZh = '';
    this.winReasonEn = '';
    this.preShotSnapshot = null;
    this.lastBannerZh = '斯诺克开球 — 请在D区内摆放白球击打红球';
    this.lastBannerEn = 'Snooker Break — Place cue ball in D-zone, Red is on';
    return this.createInitialRack();
  }

  private getActiveReds(balls: BallState[]): BallState[] {
    return balls.filter((b) => b.active && !b.pocketed && b.kind === 'red');
  }

  private getLowestRemainingColorNumber(balls: BallState[]): number | null {
    for (let num = 2; num <= 7; num++) {
      const b = balls.find((x) => x.number === num && x.active && !x.pocketed);
      if (b) return num;
    }
    return null;
  }

  private getCurrentBallOnValue(): number {
    if (this.phase === 'red') return 1;
    if (this.phase === 'color_after_red') return this.nominatedColorNumber ?? 2;
    if (this.phase === 'respotted_black') return 7;
    return this.sequenceColorNumber;
  }

  public getLegalTargetIds(balls: BallState[]): number[] {
    if (this.frameOver) return [];
    const activeObj = balls.filter((b) => b.active && !b.pocketed && b.id !== 0);

    if (this.freeBallActive) {
      if (this.freeBallTargetId !== null) {
        const normal = this.getNormalTargetIds(balls);
        return [...new Set([...normal, this.freeBallTargetId])];
      }
      return activeObj.map((b) => b.id);
    }

    return this.getNormalTargetIds(balls);
  }

  private getNormalTargetIds(balls: BallState[]): number[] {
    const activeObj = balls.filter((b) => b.active && !b.pocketed && b.id !== 0);
    if (this.phase === 'red') {
      return activeObj.filter((b) => b.kind === 'red').map((b) => b.id);
    }
    if (this.phase === 'color_after_red') {
      if (this.nominatedColorNumber !== null) {
        const nom = activeObj.find((b) => b.number === this.nominatedColorNumber);
        if (nom) return [nom.id];
      }
      return activeObj.filter((b) => b.number >= 2 && b.number <= 7).map((b) => b.id);
    }
    if (this.phase === 'respotted_black') {
      return activeObj.filter((b) => b.number === 7).map((b) => b.id);
    }
    return activeObj.filter((b) => b.number === this.sequenceColorNumber).map((b) => b.id);
  }

  public isCuePlacementValid(x: number, z: number, balls: BallState[]): boolean {
    return isCueInsideBounds(x, z, balls, this.spec, this.ballInHand);
  }

  public setCalledPocket(_pocketIndex: number | null): void {
    // Not used in Snooker
  }

  public setNominatedColor(colorNumber: number | null): void {
    if (colorNumber === null || (colorNumber >= 2 && colorNumber <= 7)) {
      this.nominatedColorNumber = colorNumber;
    }
  }

  public setFreeBallTarget(ballId: number | null): void {
    this.freeBallTargetId = ballId;
  }

  public capturePreShotState(balls: BallState[]): void {
    this.preShotSnapshot = {
      balls: balls.map((b) => ({ ...b })),
      phase: this.phase,
      sequenceColorNumber: this.sequenceColorNumber,
      nominatedColorNumber: this.nominatedColorNumber,
      freeBallActive: this.freeBallActive,
      freeBallTargetId: this.freeBallTargetId,
      ballInHand: this.ballInHand,
      shooter: this.activePlayer,
    };
  }

  /**
   * WPBSA color re-spot rule:
   * 1. Own spot if free.
   * 2. Highest-value unoccupied color spot (7 down to 2).
   * 3. Nearest clear point behind own spot toward black rail (+x), else toward baulk (-x).
   */
  public reSpotColor(ball: BallState, balls: BallState[]): void {
    const R = this.spec.ballRadius;
    const own = COLOR_SPECS.find((c) => c.number === ball.number);
    if (!own) return;

    if (!isSpotOccupied(own.spot.x, own.spot.z, balls, R, ball.id)) {
      reSpotBallOnAxis(ball, own.spot.x, own.spot.z, balls, this.spec);
      return;
    }

    // Highest free color spot (7 -> 2)
    for (let i = COLOR_SPECS.length - 1; i >= 0; i--) {
      const candidate = COLOR_SPECS[i];
      if (!isSpotOccupied(candidate.spot.x, candidate.spot.z, balls, R, ball.id)) {
        reSpotBallOnAxis(ball, candidate.spot.x, candidate.spot.z, balls, this.spec);
        return;
      }
    }

    // Fallback: step behind own spot toward top/black rail (+x)
    reSpotBallOnAxis(ball, own.spot.x, own.spot.z, balls, this.spec);
  }

  public isSnookeredOnBallOn(balls: BallState[]): boolean {
    const cue = balls.find((b) => b.id === 0);
    if (!cue || cue.pocketed || !cue.active) return false;
    const targets = this.getNormalTargetIds(balls);
    if (targets.length === 0) return false;

    for (const id of targets) {
      const target = balls.find((b) => b.id === id);
      if (!target || !target.active || target.pocketed) continue;
      if (isBallFullVisible(cue, target, balls, this.spec.ballRadius)) {
        return false; // At least one ball-on is fully visible on both edges
      }
    }
    return true;
  }

  private isSnookeredBehindBall(balls: BallState[], blockerId: number): boolean {
    const cue = balls.find((b) => b.id === 0);
    if (!cue || cue.pocketed || !cue.active) return false;
    const targets = this.getNormalTargetIds(balls);
    if (targets.length === 0) return false;
    if (!this.isSnookeredOnBallOn(balls)) return false;
    const withoutBlocker = balls.filter((b) => b.id !== blockerId);
    for (const id of targets) {
      const target = withoutBlocker.find((b) => b.id === id);
      if (!target || !target.active || target.pocketed) continue;
      if (isBallFullVisible(cue, target, withoutBlocker, this.spec.ballRadius)) {
        return true;
      }
    }
    return false;
  }

  public getRemainingPoints(balls: BallState[]): number {
    if (this.phase === 'respotted_black') return 7;
    const reds = this.getActiveReds(balls).length;
    if (reds > 0) {
      const extraColor = this.phase === 'color_after_red' ? 7 : 0;
      return reds * 8 + 27 + extraColor;
    }
    if (this.phase === 'color_after_red') {
      return 27 + 7;
    }
    let sum = 0;
    for (const c of COLOR_SPECS) {
      const b = balls.find((x) => x.id === c.id && x.active && !x.pocketed);
      if (b) sum += c.points;
    }
    return sum;
  }

  public evaluateShot(
    events: ShotEvents,
    balls: BallState[],
    _declaredPocket?: number | null,
    declaredBall?: number | null
  ): TurnDecision {
    const shooter = this.activePlayer;
    const opponent: PlayerIndex = shooter === 0 ? 1 : 0;
    const reSpottedBallIds: number[] = [];

    const redsRemainingAfter = this.getActiveReds(balls).length;
    const pottedNonCue = events.pottedBalls.filter((p) => p.ballId !== 0);
    const pottedBallObjects = pottedNonCue
      .map((p) => balls.find((b) => b.id === p.ballId))
      .filter((b): b is BallState => b !== undefined);

    const scratched = events.cueBallScratched || events.jumpedOffTable.includes(0);
    const jumpedObj = events.jumpedOffTable.filter((id) => id !== 0);

    // Resolve declared color or free-ball target (fallback to firstContactBall when aimAssist is off or on bank shots)
    const wasFreeBall = this.freeBallActive;
    const firstContactBall =
      events.firstContactBallId !== null
        ? balls.find((b) => b.id === events.firstContactBallId)
        : undefined;
    let freeBallId = declaredBall ?? this.freeBallTargetId;
    if (wasFreeBall && freeBallId === null && firstContactBall && firstContactBall.id !== 0) {
      freeBallId = firstContactBall.id;
    }

    // Auto-nominate color if player was on color_after_red and didn't manually click one
    let activeNominatedColor = this.nominatedColorNumber;
    if (this.phase === 'color_after_red' && activeNominatedColor === null) {
      if (declaredBall !== undefined && declaredBall !== null) {
        const db = balls.find((b) => b.id === declaredBall);
        if (db && db.number >= 2 && db.number <= 7) activeNominatedColor = db.number;
      }
      if (activeNominatedColor === null && firstContactBall && firstContactBall.number >= 2 && firstContactBall.number <= 7) {
        activeNominatedColor = firstContactBall.number;
      }
      if (activeNominatedColor === null) {
        const firstColorPot = pottedBallObjects.find((b) => b.number >= 2 && b.number <= 7);
        if (firstColorPot) activeNominatedColor = firstColorPot.number;
      }
    }

    const ballOnValue =
      this.phase === 'color_after_red'
        ? activeNominatedColor ?? 4
        : this.getCurrentBallOnValue();
    const wasFinalBlack = this.phase === 'colors_sequence' && this.sequenceColorNumber === 7;
    const preShotBallInHand = this.ballInHand;
    let foulPenalty = 0;
    const foulReasonsZh: string[] = [];
    const foulReasonsEn: string[] = [];

    const registerFoul = (value: number, zh: string, en: string): void => {
      foulPenalty = Math.max(foulPenalty, 4, ballOnValue, value);
      foulReasonsZh.push(zh);
      foulReasonsEn.push(en);
    };

    if (scratched) {
      registerFoul(ballOnValue, '白球落袋', 'In-off (scratch)');
    }

    if (jumpedObj.length > 0) {
      for (const jid of jumpedObj) {
        const jb = balls.find((b) => b.id === jid);
        registerFoul(jb?.points ?? 4, '球跳出台面', 'Ball forced off table');
      }
    }
    // WPBSA Touching Ball rule: if cue ball touches a ball on at address, playing away without moving it
    // automatically counts as legal first contact; pushing/moving any touching ball is a foul.
    const touchingBalls = (events.touchingBallIds ?? [])
      .map((id) => balls.find((b) => b.id === id))
      .filter((tb): tb is BallState => tb !== undefined);
    const touchingOnBall = touchingBalls.find(
      (tb) =>
        (wasFreeBall && freeBallId !== null && tb.id === freeBallId) ||
        this.isBallOn(tb, activeNominatedColor)
    );
    const touchingNonOnBall = touchingBalls.find((tb) => tb !== touchingOnBall);

    if (events.touchingBallMoved) {
      if (touchingOnBall) {
        registerFoul(
          touchingOnBall.points,
          `推动贴球犯规 (${this.ballNameZh(touchingOnBall)})`,
          `Push foul on touching ball (${this.ballNameEn(touchingOnBall)})`
        );
      } else if (touchingNonOnBall) {
        registerFoul(
          touchingNonOnBall.points,
          `推动非目标贴球犯规 (${this.ballNameZh(touchingNonOnBall)})`,
          `Push foul on touching non-on ball (${this.ballNameEn(touchingNonOnBall)})`
        );
      }
    }

    if (events.doubleHitFoul) {
      registerFoul(ballOnValue, '连击犯规 (Double-Hit)', 'Double-Hit foul');
    }

    let hitBallOnFirst = false;
    if (!events.cueHit) {
      registerFoul(ballOnValue, '击球超时犯规', 'Shot clock expired');
    } else if (!firstContactBall) {
      // Playing away cleanly from a touching ball on satisfies first-contact requirement!
      if (!touchingOnBall) {
        registerFoul(ballOnValue, '未击中目标球', 'Missed ball on');
      } else {
        hitBallOnFirst = true;
      }
    } else {
      let legalFirst = false;
      if (wasFreeBall) {
        legalFirst =
          (freeBallId !== null && firstContactBall.id === freeBallId) ||
          this.isBallOn(firstContactBall, activeNominatedColor);
      } else {
        legalFirst = this.isBallOn(firstContactBall, activeNominatedColor);
      }
      hitBallOnFirst = legalFirst;
      if (!legalFirst) {
        registerFoul(
          firstContactBall.points,
          `先击中非目标球 (${this.ballNameZh(firstContactBall)})`,
          `Hit wrong ball first (${this.ballNameEn(firstContactBall)})`
        );
      }
    }
    for (const pb of pottedBallObjects) {
      const legalPot =
        (wasFreeBall && freeBallId !== null && pb.id === freeBallId) ||
        this.isBallOn(pb, activeNominatedColor);
      if (!legalPot) {
        registerFoul(
          pb.points,
          `误进非目标球 (${this.ballNameZh(pb)})`,
          `Wrong ball potted (${this.ballNameEn(pb)})`
        );
      }
    }

    // WPBSA Section 3 Rule 12(b): Free Ball may not directly snooker opponent behind the nominated ball
    // (exception: when only Pink and Black remain on the table, i.e., <= 2 object balls left).
    if (wasFreeBall && foulPenalty === 0 && pottedBallObjects.length === 0 && freeBallId !== null) {
      const freeBallObj = balls.find((b) => b.id === freeBallId);
      if (freeBallObj && !this.isBallOn(freeBallObj, activeNominatedColor)) {
        const activeObjCount = balls.filter((b) => b.active && !b.pocketed && b.id !== 0).length;
        if (activeObjCount > 2 && this.isSnookeredBehindBall(balls, freeBallId)) {
          registerFoul(
            ballOnValue,
            '自由球直接做斯诺克犯规',
            'Foul: Snookered opponent directly behind Free Ball'
          );
        }
      }
    }

    // Clear per-shot flags
    this.ballInHand = 'none';
    this.freeBallActive = false;
    this.freeBallTargetId = null;
    this.nominatedColorNumber = null;

    // Re-spot any colors that must return to the table
    const colorsToRespot: BallState[] = [];
    for (const pb of pottedBallObjects) {
      if (pb.number >= 2 && pb.number <= 7) {
        const shouldRespot =
          foulPenalty > 0 ||
          this.phase === 'red' ||
          this.phase === 'color_after_red' ||
          (wasFreeBall && pb.id === freeBallId);
        if (shouldRespot) {
          colorsToRespot.push(pb);
        }
      }
    }
    for (const jid of jumpedObj) {
      const jb = balls.find((b) => b.id === jid);
      if (jb && jb.number >= 2 && jb.number <= 7) {
        colorsToRespot.push(jb);
      }
    }

    // Re-spot highest value first per WPBSA convention
    colorsToRespot.sort((a, b) => b.number - a.number);
    for (const cb of colorsToRespot) {
      this.reSpotColor(cb, balls);
      reSpottedBallIds.push(cb.id);
    }

    // 1. Handle Re-spotted Black tiebreak resolution
    if (this.phase === 'respotted_black') {
      if (foulPenalty > 0) {
        this.scores[opponent] += foulPenalty;
        return this.finishFrame(
          opponent,
          `争黑犯规罚 ${foulPenalty} 分，对手赢得本局！`,
          `Foul on re-spotted black (+${foulPenalty}) — Opponent wins frame!`,
          reSpottedBallIds
        );
      }
      if (pottedBallObjects.some((b) => b.number === 7)) {
        this.scores[shooter] += 7;
        return this.finishFrame(
          shooter,
          '争黑打进黑球，赢得本局！',
          'Re-spotted black potted — Frame won!',
          reSpottedBallIds
        );
      }
      this.activePlayer = opponent;
      this.lastBannerZh = '争黑未进 — 换方击球';
      this.lastBannerEn = 'Missed re-spotted black — Turn passes';
      return {
        nextPlayer: opponent,
        foul: false,
        ballInHand: 'none',
        reSpottedBallIds,
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    // 2. Foul handling
    if (foulPenalty > 0) {
      this.scores[opponent] += foulPenalty;
      this.currentBreak[shooter] = 0;
      this.activePlayer = opponent;

      // WPBSA Section 3 Rule 4(b): When only the Black remains, any foul immediately ends the frame
      // unless scores are now tied (which triggers Re-spotted Black).
      if (wasFinalBlack) {
        return this.resolveEndOfColors(balls, reSpottedBallIds);
      }

      // Update phase based on remaining balls
      this.syncPhaseOnTurnChange(balls, redsRemainingAfter);

      if (scratched) {
        this.ballInHand = 'd_zone';
        placeCueBall(balls, SNOOKER_SPOTS.baulkX - 0.14, 0, this.spec);
      } else if (!events.cueHit && preShotBallInHand === 'd_zone') {
        this.ballInHand = 'd_zone';
      }

      const snookered = !scratched && this.ballInHand === 'none' && this.isSnookeredOnBallOn(balls);
      const remainingAfterFoul = this.getRemainingPoints(balls);
      const needsSnookers = Math.abs(this.scores[0] - this.scores[1]) > remainingAfterFoul;
      const canCallMiss =
        events.cueHit &&
        !hitBallOnFirst &&
        !needsSnookers &&
        this.preShotSnapshot !== null;

      const choices: DecisionChoice[] = [
        { id: 'snooker_play', labelZh: '接受当前局面击球', labelEn: 'Play from here' },
        { id: 'snooker_force_again', labelZh: '让对方继续击球', labelEn: 'Force opponent to play again' },
      ];
      if (canCallMiss) {
        choices.push({
          id: 'snooker_foul_and_miss',
          labelZh: '犯规复位重打 (Foul & Miss)',
          labelEn: 'Replace & Replay (Foul & Miss)',
          descriptionZh: '保留罚分，将所有球恢复至击球前原位并要求犯规方重打',
          descriptionEn: 'Keep penalty points, restore all balls to pre-shot positions, and require replay',
        });
      }
      if (snookered) {
        choices.push({
          id: 'snooker_free_ball',
          labelZh: '宣布自由球 (Free Ball)',
          labelEn: 'Call Free Ball',
          descriptionZh: '目标球被障碍球完全遮挡，可指定任意球作为目标球',
          descriptionEn: 'Snookered on all balls-on; nominate any ball as the ball-on',
        });
      }

      this.lastBannerZh = `犯规罚 ${foulPenalty} 分（${foulReasonsZh.join('、')}）`;
      this.lastBannerEn = `Foul (${foulPenalty} pts): ${foulReasonsEn.join(', ')}`;

      return {
        nextPlayer: opponent,
        foul: true,
        foulReasonZh: foulReasonsZh.join('、'),
        foulReasonEn: foulReasonsEn.join(', '),
        ballInHand: this.ballInHand,
        reSpottedBallIds,
        pendingDecision: {
          kind: 'snooker_foul',
          titleZh: `对方犯规（+${foulPenalty} 分）— 选择处理方式`,
          titleEn: `Opponent Foul (+${foulPenalty} pts) — Choose Option`,
          detailZh: snookered
            ? '当前局面构成斯诺克（无法直击目标球两侧），可选择自由球。'
            : canCallMiss
              ? '对方未击中目标球，可接受局面、要求对方续打，或判 Foul & Miss 复位重打。'
              : '你可以选择直接击球，或要求犯规方继续击球。',
          detailEn: snookered
            ? 'You are snookered on all balls-on — Free Ball is available.'
            : canCallMiss
              ? 'Opponent missed the ball-on — Play, force replay from here, or call Foul & Miss.'
              : 'Play from this position or require the offending player to play again.',
          forPlayer: opponent,
          choices,
        },
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    // 3. Legal shot scoring
    if (pottedBallObjects.length > 0) {
      let gained = 0;
      if (wasFreeBall) {
        for (const pb of pottedBallObjects) {
          gained += pb.id === freeBallId ? ballOnValue : pb.points;
        }
      } else {
        for (const pb of pottedBallObjects) {
          gained += pb.points;
        }
      }

      this.scores[shooter] += gained;
      this.currentBreak[shooter] += gained;
      if (this.currentBreak[shooter] > this.highestBreak[shooter]) {
        this.highestBreak[shooter] = this.currentBreak[shooter];
      }

      // Advance phase on legal pot
      if (this.phase === 'red') {
        this.phase = 'color_after_red';
      } else if (this.phase === 'color_after_red') {
        if (redsRemainingAfter > 0) {
          this.phase = 'red';
        } else {
          const nextCol = this.getLowestRemainingColorNumber(balls);
          if (nextCol !== null) {
            this.phase = 'colors_sequence';
            this.sequenceColorNumber = nextCol;
          }
        }
      } else if (this.phase === 'colors_sequence') {
        const nextCol = this.getLowestRemainingColorNumber(balls);
        if (nextCol === null) {
          // Final black potted! Check tie or winner
          return this.resolveEndOfColors(balls, reSpottedBallIds);
        }
        this.sequenceColorNumber = nextCol;
      }

      this.lastBannerZh = `进袋 +${gained} 分（单杆 ${this.currentBreak[shooter]} 分）`;
      this.lastBannerEn = `Pot +${gained} (Break ${this.currentBreak[shooter]})`;
      return {
        nextPlayer: shooter,
        foul: false,
        ballInHand: 'none',
        reSpottedBallIds,
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    // 4. Legal non-potting shot -> turn passes
    this.currentBreak[shooter] = 0;
    this.activePlayer = opponent;
    this.syncPhaseOnTurnChange(balls, redsRemainingAfter);

    this.lastBannerZh = '安全球 / 未进袋 — 换方击球';
    this.lastBannerEn = 'Safety / No pot — Turn passes';
    return {
      nextPlayer: opponent,
      foul: false,
      ballInHand: 'none',
      reSpottedBallIds,
      frameOver: false,
      bannerZh: this.lastBannerZh,
      bannerEn: this.lastBannerEn,
    };
  }

  private syncPhaseOnTurnChange(balls: BallState[], redsRemaining: number): void {
    if (redsRemaining > 0) {
      this.phase = 'red';
    } else {
      const nextCol = this.getLowestRemainingColorNumber(balls);
      if (nextCol !== null) {
        this.phase = 'colors_sequence';
        this.sequenceColorNumber = nextCol;
      }
    }
  }

  private resolveEndOfColors(balls: BallState[], reSpottedBallIds: number[]): TurnDecision {
    if (this.scores[0] === this.scores[1]) {
      // Re-spotted black tiebreak: WPBSA coin toss determines starter from D-zone
      const black = balls.find((b) => b.number === 7);
      if (black) {
        reSpotBallOnAxis(black, SNOOKER_SPOTS.black.x, SNOOKER_SPOTS.black.z, balls, this.spec);
        if (!reSpottedBallIds.includes(black.id)) {
          reSpottedBallIds.push(black.id);
        }
      }
      placeCueBall(balls, SNOOKER_SPOTS.baulkX - 0.14, 0, this.spec);
      const starter: PlayerIndex = Math.random() < 0.5 ? 0 : 1;
      this.activePlayer = starter;
      this.phase = 'respotted_black';
      this.ballInHand = 'd_zone';
      this.lastBannerZh = `平分争黑！掷币由玩家 ${starter + 1} 在 D 区先开球`;
      this.lastBannerEn = `Scores tied! Coin toss: Player ${starter + 1} breaks Re-spotted Black from the D`;
      return {
        nextPlayer: starter,
        foul: false,
        ballInHand: 'd_zone',
        reSpottedBallIds,
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    const winner: PlayerIndex = this.scores[0] > this.scores[1] ? 0 : 1;
    return this.finishFrame(
      winner,
      `清台结束！比分 ${this.scores[0]} : ${this.scores[1]}`,
      `Frame complete! Score ${this.scores[0]} - ${this.scores[1]}`,
      reSpottedBallIds
    );
  }

  private isBallOn(ball: BallState, nominatedColor: number | null): boolean {
    if (this.phase === 'red') return ball.kind === 'red';
    if (this.phase === 'color_after_red') {
      if (nominatedColor !== null) return ball.number === nominatedColor;
      return ball.number >= 2 && ball.number <= 7;
    }
    if (this.phase === 'respotted_black') return ball.number === 7;
    return ball.number === this.sequenceColorNumber;
  }

  private ballNameZh(ball: BallState): string {
    if (ball.kind === 'red') return '红球';
    return COLOR_SPECS.find((c) => c.number === ball.number)?.nameZh ?? `${ball.number}分彩球`;
  }

  private ballNameEn(ball: BallState): string {
    if (ball.kind === 'red') return 'Red';
    return COLOR_SPECS.find((c) => c.number === ball.number)?.nameEn ?? `Color ${ball.number}`;
  }

  public applyChoice(choiceId: string, balls: BallState[]): TurnDecision {
    if (choiceId === 'snooker_foul_and_miss' && this.preShotSnapshot) {
      const snap = this.preShotSnapshot;
      const restored = snap.balls.map((b) => ({ ...b }));
      balls.splice(0, balls.length, ...restored);
      this.phase = snap.phase;
      this.sequenceColorNumber = snap.sequenceColorNumber;
      this.nominatedColorNumber = snap.nominatedColorNumber;
      this.freeBallActive = snap.freeBallActive;
      this.freeBallTargetId = snap.freeBallTargetId;
      this.ballInHand = snap.ballInHand;
      this.activePlayer = snap.shooter;
      this.preShotSnapshot = null;
      this.lastBannerZh = '已判 Foul & Miss — 恢复原位由犯规方重打';
      this.lastBannerEn = 'Foul & Miss — Balls replaced, offending player replays';
      return {
        nextPlayer: snap.shooter,
        foul: false,
        ballInHand: this.ballInHand,
        reSpottedBallIds: restored.map((b) => b.id),
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    if (choiceId === 'snooker_force_again') {
      const offending: PlayerIndex = this.activePlayer === 0 ? 1 : 0;
      this.activePlayer = offending;
      this.freeBallActive = false;
      this.preShotSnapshot = null;
      this.lastBannerZh = '要求犯规方继续击球';
      this.lastBannerEn = 'Forcing opponent to play again';
      return {
        nextPlayer: offending,
        foul: false,
        ballInHand: this.ballInHand,
        reSpottedBallIds: [],
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }
    if (choiceId === 'snooker_free_ball') {
      this.freeBallActive = true;
      this.freeBallTargetId = null;
      this.lastBannerZh = '已启用自由球 (Free Ball) — 可击打任意球';
      this.lastBannerEn = 'Free Ball active — Nominate and play any ball';
      return {
        nextPlayer: this.activePlayer,
        foul: false,
        ballInHand: this.ballInHand,
        reSpottedBallIds: [],
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    // snooker_play
    this.freeBallActive = false;
    this.lastBannerZh = '接受局面继续击球';
    this.lastBannerEn = 'Playing from position';
    return {
      nextPlayer: this.activePlayer,
      foul: false,
      ballInHand: this.ballInHand,
      reSpottedBallIds: [],
      frameOver: false,
      bannerZh: this.lastBannerZh,
      bannerEn: this.lastBannerEn,
    };
  }

  public concedeFrame(_balls: BallState[]): TurnDecision {
    const winner: PlayerIndex = this.activePlayer === 0 ? 1 : 0;
    return this.finishFrame(
      winner,
      `超分认输，比分 ${this.scores[0]} : ${this.scores[1]}`,
      `Frame conceded at ${this.scores[0]} - ${this.scores[1]}`,
      []
    );
  }

  private finishFrame(
    winner: PlayerIndex,
    reasonZh: string,
    reasonEn: string,
    reSpottedBallIds: number[]
  ): TurnDecision {
    this.frameOver = true;
    this.winner = winner;
    this.framesWon[winner] += 1;
    this.winReasonZh = reasonZh;
    this.winReasonEn = reasonEn;
    this.lastBannerZh = reasonZh;
    this.lastBannerEn = reasonEn;
    return {
      nextPlayer: winner,
      foul: false,
      ballInHand: 'none',
      reSpottedBallIds,
      frameOver: true,
      winner,
      winReasonZh: reasonZh,
      winReasonEn: reasonEn,
      bannerZh: reasonZh,
      bannerEn: reasonEn,
    };
  }

  public getHudState(balls: BallState[]): HudSnapshot {
    const remaining = this.getRemainingPoints(balls);
    const active = this.activePlayer;
    const other: PlayerIndex = active === 0 ? 1 : 0;
    const canConcede = !this.frameOver && this.scores[other] - this.scores[active] > remaining;

    let targetDescZh = '红球 (1分)';
    let targetDescEn = 'Red (1 pt)';
    if (this.freeBallActive) {
      targetDescZh = '自由球 (Free Ball — 任意球)';
      targetDescEn = 'Free Ball (Any ball)';
    } else if (this.phase === 'color_after_red') {
      const col = COLOR_SPECS.find((c) => c.number === this.nominatedColorNumber);
      targetDescZh = col ? `指定彩球：${col.nameZh} (${col.points}分)` : '任意彩球（按 1-6 可指定）';
      targetDescEn = col ? `Color: ${col.nameEn} (${col.points} pts)` : 'Any Color (Keys 1-6 to nominate)';
    } else if (this.phase === 'colors_sequence') {
      const col = COLOR_SPECS.find((c) => c.number === this.sequenceColorNumber);
      targetDescZh = col ? `清彩阶段：${col.nameZh} (${col.points}分)` : '清彩阶段';
      targetDescEn = col ? `Colors: ${col.nameEn} (${col.points} pts)` : 'Clearing Colors';
    } else if (this.phase === 'respotted_black') {
      targetDescZh = '争黑加赛：黑球 (7分)';
      targetDescEn = 'Re-spotted Black (7 pts)';
    }

    return {
      mode: 'snooker',
      activePlayer: this.activePlayer,
      players: [
        {
          nameZh: '玩家 1',
          nameEn: 'Player 1',
          score: this.scores[0],
          framesWon: this.framesWon[0],
          currentBreak: this.currentBreak[0],
          highestBreak: this.highestBreak[0],
        },
        {
          nameZh: '玩家 2',
          nameEn: 'Player 2',
          score: this.scores[1],
          framesWon: this.framesWon[1],
          currentBreak: this.currentBreak[1],
          highestBreak: this.highestBreak[1],
        },
      ],
      statusTextZh: this.lastBannerZh,
      statusTextEn: this.lastBannerEn,
      phaseHintZh: this.ballInHand === 'd_zone' ? '在D区内摆放白球并点击确认' : targetDescZh,
      phaseHintEn: this.ballInHand === 'd_zone' ? 'Place cue ball in D-zone and click' : targetDescEn,
      targetDescriptionZh: targetDescZh,
      targetDescriptionEn: targetDescEn,
      legalTargetIds: this.getLegalTargetIds(balls),
      needsPocketCall: false,
      calledPocketIndex: null,
      needsColorNomination: this.phase === 'color_after_red' && !this.frameOver,
      nominatedColorNumber: this.nominatedColorNumber,
      isFreeBall: this.freeBallActive,
      ballInHand: this.ballInHand,
      snookerRemainingPoints: remaining,
      canConcede,
      frameOver: this.frameOver,
      winner: this.winner,
      winReasonZh: this.winReasonZh,
      winReasonEn: this.winReasonEn,
    };
  }
}
