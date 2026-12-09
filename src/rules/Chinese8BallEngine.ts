import type {
  BallState,
  HudSnapshot,
  PlayerIndex,
  ShotEvents,
  TableSpec,
  TurnDecision,
} from '../types/game';
import { createBallState } from '../physics/PhysicsWorld';
import { POOL_BALL_COLORS, TABLE_SPECS } from '../physics/tableSpecs';
import {
  isCueInsideBounds,
  placeCueBall,
  reSpotBallOnAxis,
  type RuleEngine,
} from './RuleEngine';

type GroupChoice = 'open' | 'solid' | 'stripe' | 'eight';

export class Chinese8BallEngine implements RuleEngine {
  public readonly mode = 'chinese8' as const;
  public readonly spec: TableSpec = TABLE_SPECS.chinese8;
  public activePlayer: PlayerIndex = 0;
  public framesWon: [number, number] = [0, 0];

  private playerGroup: [GroupChoice, GroupChoice] = ['open', 'open'];
  private isBreakShot = true;
  private ballInHand: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere' = 'behind_head_string';
  private calledPocketIndex: number | null = null;
  private frameOver = false;
  private winner: PlayerIndex | undefined;
  private winReasonZh = '';
  private winReasonEn = '';
  private lastBannerZh = '开球局 — 请在开球线后击球';
  private lastBannerEn = 'Break shot — cue ball behind head string';
  private breaker: PlayerIndex = 0;
  private kitchenRestrictionActive = false;
  private preShotKitchenIds: Set<number> | null = null;

  public createInitialRack(): BallState[] {
    const R = this.spec.ballRadius;
    const gap = 0.0005;
    const d = 2 * R + gap;
    const rowDx = d * Math.sin(Math.PI / 3);
    const balls: BallState[] = [];

    // Cue ball behind head string
    balls.push(
      createBallState({
        id: 0,
        number: 0,
        kind: 'cue',
        colorHex: POOL_BALL_COLORS[0],
        x: this.spec.headStringX - 0.12,
        z: 0,
        radius: R,
      })
    );

    // Standard 15-ball triangle: 8 in center (row 2 col 1), 1 solid & 1 stripe on rear corners
    const rackOrder = [
      1, // row 0 (apex)
      9, 2, // row 1
      3, 8, 10, // row 2 (8 center)
      11, 4, 12, 5, // row 3
      6, 13, 7, 14, 15, // row 4 (rear corners: 6 solid, 15 stripe)
    ];

    let idx = 0;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        const num = rackOrder[idx++];
        const x = this.spec.footSpotX + row * rowDx;
        const z = (col - row * 0.5) * d;
        const kind = num === 8 ? 'eight' : num < 8 ? 'solid' : 'stripe';
        balls.push(
          createBallState({
            id: num,
            number: num,
            kind,
            colorHex: POOL_BALL_COLORS[num],
            x,
            z,
            radius: R,
          })
        );
      }
    }

    return balls;
  }

  public startNewFrame(breaker: PlayerIndex = 0): BallState[] {
    this.breaker = breaker;
    this.activePlayer = breaker;
    this.playerGroup = ['open', 'open'];
    this.isBreakShot = true;
    this.ballInHand = 'behind_head_string';
    this.calledPocketIndex = null;
    this.frameOver = false;
    this.winner = undefined;
    this.winReasonZh = '';
    this.winReasonEn = '';
    this.lastBannerZh = '开球局 — 请在开球线后击球';
    this.lastBannerEn = 'Break shot — cue ball behind head string';
    this.kitchenRestrictionActive = false;
    this.preShotKitchenIds = null;
    return this.createInitialRack();
  }

  private remainingInGroup(balls: BallState[], group: 'solid' | 'stripe'): BallState[] {
    return balls.filter((b) => b.active && !b.pocketed && b.kind === group);
  }

  private updateEightBallEligibility(balls: BallState[]): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const g = this.playerGroup[p];
      if (g === 'solid' || g === 'stripe') {
        if (this.remainingInGroup(balls, g).length === 0) {
          this.playerGroup[p] = 'eight';
        }
      }
    }
  }

  public getLegalTargetIds(balls: BallState[]): number[] {
    if (this.frameOver) return [];
    const activeObj = balls.filter((b) => b.active && !b.pocketed && b.id !== 0);
    if (this.isBreakShot) {
      return activeObj.map((b) => b.id);
    }

    const group = this.playerGroup[this.activePlayer];
    if (group === 'open') {
      return activeObj.filter((b) => b.kind === 'solid' || b.kind === 'stripe').map((b) => b.id);
    }
    if (group === 'eight') {
      return activeObj.filter((b) => b.kind === 'eight').map((b) => b.id);
    }
    return activeObj.filter((b) => b.kind === group).map((b) => b.id);
  }

  public isCuePlacementValid(x: number, z: number, balls: BallState[]): boolean {
    return isCueInsideBounds(x, z, balls, this.spec, this.ballInHand);
  }

  public setCalledPocket(pocketIndex: number | null): void {
    this.calledPocketIndex = pocketIndex;
  }

  public setNominatedColor(_colorNumber: number | null): void {
    // Not used in Chinese 8-Ball
  }

  public setFreeBallTarget(_ballId: number | null): void {
    // Not used in Chinese 8-Ball
  }

  public capturePreShotState(balls: BallState[]): void {
    if (this.kitchenRestrictionActive) {
      const inKitchen = new Set<number>();
      for (const b of balls) {
        if (b.active && !b.pocketed && b.id !== 0 && b.x <= this.spec.headStringX + 1e-4) {
          inKitchen.add(b.id);
        }
      }
      this.preShotKitchenIds = inKitchen;
    } else {
      this.preShotKitchenIds = null;
    }
  }

  public evaluateShot(
    events: ShotEvents,
    balls: BallState[],
    declaredPocket?: number | null
  ): TurnDecision {
    const shooter = this.activePlayer;
    const opponent: PlayerIndex = shooter === 0 ? 1 : 0;
    const pocketCall = declaredPocket ?? this.calledPocketIndex;
    const reSpottedBallIds: number[] = [];

    const pottedNonCue = events.pottedBalls.filter((p) => p.ballId !== 0);
    const eightPottedEntry = pottedNonCue.find((p) => p.ballId === 8);
    const scratched = events.cueBallScratched || events.jumpedOffTable.includes(0);
    const eightJumped = events.jumpedOffTable.includes(8);
    const otherJumped = events.jumpedOffTable.some((id) => id !== 0 && id !== 8);

    // 1. Break shot evaluation
    if (this.isBreakShot) {
      // Shot-clock timeout before striking: preserve fresh rack and pass break to opponent
      if (!events.cueHit) {
        this.activePlayer = opponent;
        this.ballInHand = 'behind_head_string';
        this.lastBannerZh = '开球超时 — 换由对方开球';
        this.lastBannerEn = 'Break shot clock expired — Opponent to break';
        return {
          nextPlayer: opponent,
          foul: true,
          foulReasonZh: '开球超时',
          foulReasonEn: 'Break shot clock expired',
          ballInHand: 'behind_head_string',
          reSpottedBallIds,
          frameOver: false,
          bannerZh: this.lastBannerZh,
          bannerEn: this.lastBannerEn,
        };
      }

      this.isBreakShot = false;
      this.ballInHand = 'none';
      this.kitchenRestrictionActive = false;

      // Count distinct object balls touching a cushion during break
      const objectRailHits = [...events.allCushionContacts].filter((id) => id !== 0).length;
      const legalBreakDrive = objectRailHits >= 4 || pottedNonCue.length >= 1;

      // Re-spot 8-ball if potted or jumped on break (CBSA Chinese 8-Ball)
      if (eightPottedEntry || eightJumped) {
        const eightBall = balls.find((b) => b.id === 8);
        if (eightBall) {
          reSpotBallOnAxis(eightBall, this.spec.footSpotX, 0, balls, this.spec);
          reSpottedBallIds.push(8);
        }
      }

      if (scratched || otherJumped || events.firstContactBallId === null) {
        this.activePlayer = opponent;
        // CBSA / WPA 8-Ball: break scratch/foul awards Ball-in-Hand behind the head string
        this.ballInHand = 'behind_head_string';
        this.kitchenRestrictionActive = true;
        placeCueBall(balls, this.spec.headStringX - 0.12, 0, this.spec);
        this.lastBannerZh = scratched
          ? '开球白球落袋 — 对方开球线后自由球'
          : '开球犯规 — 对方开球线后自由球';
        this.lastBannerEn = scratched
          ? 'Scratch on break — Opponent Ball-in-Hand behind head string'
          : 'Break foul — Opponent Ball-in-Hand behind head string';
        return {
          nextPlayer: opponent,
          foul: true,
          foulReasonZh: this.lastBannerZh,
          foulReasonEn: this.lastBannerEn,
          ballInHand: 'behind_head_string',
          reSpottedBallIds,
          frameOver: false,
          bannerZh: this.lastBannerZh,
          bannerEn: this.lastBannerEn,
        };
      }
      if (!legalBreakDrive) {
        // Illegal break (< 4 rails and no pot) -> offer opponent choices
        this.activePlayer = opponent;
        this.lastBannerZh = `开球失机（仅 ${objectRailHits} 颗球碰库且未进球）`;
        this.lastBannerEn = `Illegal break (${objectRailHits} object rails, no pot)`;
        return {
          nextPlayer: opponent,
          foul: false,
          ballInHand: 'none',
          reSpottedBallIds,
          pendingDecision: {
            kind: 'illegal_break',
            titleZh: '开球失机 — 选择处理方式',
            titleEn: 'Illegal Break — Choose Action',
            detailZh: `开球仅 ${objectRailHits} 颗目标球碰库且未进球（需至少 4 颗碰库或进球）。`,
            detailEn: `Only ${objectRailHits} object balls hit a cushion with no pot (requires 4+ rails or a pot).`,
            forPlayer: opponent,
            choices: [
              { id: 'accept', labelZh: '接受当前球局继续击球', labelEn: 'Accept table and shoot' },
              { id: 'rebreak', labelZh: '要求对方重新摆球开球', labelEn: 'Force opponent to re-break' },
              { id: 'break_myself', labelZh: '重新摆球由我开球', labelEn: 'Re-rack and break myself' },
            ],
          },
          frameOver: false,
          bannerZh: this.lastBannerZh,
          bannerEn: this.lastBannerEn,
        };
      }

      // Legal break: table stays OPEN after break in Chinese 8-Ball
      if (pottedNonCue.length > 0) {
        this.lastBannerZh = eightPottedEntry
          ? '开球进8号球（已置回置球点）— 开放球局继续击球'
          : '合法开球并进球 — 开放球局继续击球';
        this.lastBannerEn = eightPottedEntry
          ? '8-ball on break (re-spotted) — Open table, continue'
          : 'Legal break with pot — Open table, continue';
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

      this.activePlayer = opponent;
      this.lastBannerZh = '合法开球未进球 — 开放球局换方击球';
      this.lastBannerEn = 'Legal dry break — Open table, turn passes';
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

    // 2. Post-break normal play
    this.ballInHand = 'none';
    const wasKitchenRestricted = this.kitchenRestrictionActive;
    const kitchenIdsBefore = this.preShotKitchenIds;
    this.kitchenRestrictionActive = false;
    this.preShotKitchenIds = null;
    const shooterGroupBefore = this.playerGroup[shooter];
    const hitFirst = events.firstContactBallId;
    // Check legality against pre-shot ball kind (cannot use getLegalTargetIds(balls) because a ball potted on this shot is already marked pocketed!)
    const firstBall = hitFirst !== null ? balls.find((b) => b.id === hitFirst) : undefined;
    const hitLegalFirst =
      firstBall !== undefined &&
      firstBall.id !== 0 &&
      (shooterGroupBefore === 'open'
        ? firstBall.kind === 'solid' || firstBall.kind === 'stripe'
        : shooterGroupBefore === 'eight'
          ? firstBall.kind === 'eight'
          : firstBall.kind === shooterGroupBefore);
    const hasRailAfterContact = events.cushionContactsAfterContact.size > 0;
    const noRailFoul = pottedNonCue.length === 0 && !hasRailAfterContact;

    const foulReasonsZh: string[] = [];
    const foulReasonsEn: string[] = [];
    if (scratched) {
      foulReasonsZh.push('白球落袋');
      foulReasonsEn.push('Cue ball scratch');
    }
    if (!events.cueHit) {
      foulReasonsZh.push('击球超时');
      foulReasonsEn.push('Shot clock expired');
    } else if (hitFirst === null) {
      foulReasonsZh.push('未击中任何目标球');
      foulReasonsEn.push('No ball contacted');
    } else if (!hitLegalFirst) {
      foulReasonsZh.push('先击中非本方目标球');
      foulReasonsEn.push('Wrong ball contacted first');
    } else if (wasKitchenRestricted && kitchenIdsBefore && firstBall && kitchenIdsBefore.has(firstBall.id)) {
      const hasLegalOutsideKitchen = balls.some(
        (b) =>
          b.id !== 0 &&
          (b.active || pottedNonCue.some((p) => p.ballId === b.id)) &&
          (shooterGroupBefore === 'open'
            ? b.kind === 'solid' || b.kind === 'stripe'
            : b.kind === shooterGroupBefore) &&
          !kitchenIdsBefore.has(b.id)
      );
      if (hasLegalOutsideKitchen) {
        foulReasonsZh.push('线后自由球直接击打线内目标球');
        foulReasonsEn.push('Shot ball inside kitchen from behind head string');
      }
    }
    if (noRailFoul && hitFirst !== null) {
      foulReasonsZh.push('击球后无球进袋且无球碰库');
      foulReasonsEn.push('No pot and no cushion after contact');
    }
    if (otherJumped) {
      foulReasonsZh.push('目标球跳出台面');
      foulReasonsEn.push('Ball jumped off table');
    }
    if (events.doubleHitFoul) {
      foulReasonsZh.push('连击犯规');
      foulReasonsEn.push('Double-Hit foul');
    }
    const isFoul = foulReasonsZh.length > 0;

    // 3. Check 8-ball outcomes
    if (eightJumped) {
      return this.finishFrame(
        opponent,
        '8号球跳出台面，判负',
        '8-ball jumped off table — loss of frame',
        reSpottedBallIds
      );
    }

    if (eightPottedEntry) {
      if (shooterGroupBefore !== 'eight') {
        return this.finishFrame(
          opponent,
          '过早打进8号球，判负',
          'Early 8-ball pot — loss of frame',
          reSpottedBallIds
        );
      }
      if (isFoul) {
        return this.finishFrame(
          opponent,
          `击打8号球犯规（${foulReasonsZh.join('、')}），判负`,
          `Foul on 8-ball (${foulReasonsEn.join(', ')}) — loss of frame`,
          reSpottedBallIds
        );
      }
      if (pocketCall === null) {
        return this.finishFrame(
          opponent,
          '未指定袋口打进8号球，判负',
          '8-ball potted without calling a pocket — loss of frame',
          reSpottedBallIds
        );
      }
      if (eightPottedEntry.pocketIndex !== pocketCall) {
        return this.finishFrame(
          opponent,
          '8号球未进指定袋口，判负',
          '8-ball potted in wrong pocket — loss of frame',
          reSpottedBallIds
        );
      }
      return this.finishFrame(
        shooter,
        '8号球合法进袋，赢得本局！',
        '8-ball legally potted — Frame won!',
        reSpottedBallIds
      );
    }

    // 4. Foul without 8-ball potted
    if (isFoul) {
      this.updateEightBallEligibility(balls);
      this.activePlayer = opponent;
      this.ballInHand = 'anywhere';
      this.calledPocketIndex = null;
      if (scratched) {
        placeCueBall(balls, this.spec.headStringX - 0.12, 0, this.spec);
      }
      this.lastBannerZh = `犯规：${foulReasonsZh.join('、')} — 对方全场自由球`;
      this.lastBannerEn = `Foul: ${foulReasonsEn.join(', ')} — Ball-in-Hand`;
      return {
        nextPlayer: opponent,
        foul: true,
        foulReasonZh: foulReasonsZh.join('、'),
        foulReasonEn: foulReasonsEn.join(', '),
        ballInHand: 'anywhere',
        reSpottedBallIds,
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    // 5. Legal shot without 8-ball potted
    let pottedOwnGroup = false;
    let mixedOpenPot = false;
    if (shooterGroupBefore === 'open') {
      const pottedSolids = pottedNonCue.filter((p) => p.ballId >= 1 && p.ballId <= 7);
      const pottedStripes = pottedNonCue.filter((p) => p.ballId >= 9 && p.ballId <= 15);
      if (pottedSolids.length > 0 && pottedStripes.length === 0) {
        this.playerGroup[shooter] = 'solid';
        this.playerGroup[opponent] = 'stripe';
        pottedOwnGroup = true;
      } else if (pottedStripes.length > 0 && pottedSolids.length === 0) {
        this.playerGroup[shooter] = 'stripe';
        this.playerGroup[opponent] = 'solid';
        pottedOwnGroup = true;
      } else if (pottedSolids.length > 0 && pottedStripes.length > 0) {
        // CBSA Rule 3.4: potting both solids & stripes on an open table keeps table OPEN and continues turn
        mixedOpenPot = true;
        pottedOwnGroup = true;
      }
    } else if (shooterGroupBefore === 'solid' || shooterGroupBefore === 'stripe') {
      pottedOwnGroup = pottedNonCue.some((p) =>
        shooterGroupBefore === 'solid' ? p.ballId >= 1 && p.ballId <= 7 : p.ballId >= 9 && p.ballId <= 15
      );
    }

    this.updateEightBallEligibility(balls);
    this.calledPocketIndex = null;

    if (pottedOwnGroup) {
      const grpTextZh = mixedOpenPot
        ? '同时打进全色与花色 — 保持开放球局继续击球'
        : this.playerGroup[shooter] === 'eight'
          ? '本方球已清台，请指定袋口击打8号球'
          : this.playerGroup[shooter] === 'solid'
            ? '全色球进袋 — 继续击球'
            : '花色球进袋 — 继续击球';
      const grpTextEn = mixedOpenPot
        ? 'Both groups potted — Table remains open, continue'
        : this.playerGroup[shooter] === 'eight'
          ? 'Group cleared — Call pocket for 8-ball'
          : this.playerGroup[shooter] === 'solid'
            ? 'Solid potted — Continue'
            : 'Stripe potted — Continue';
      this.lastBannerZh = grpTextZh;
      this.lastBannerEn = grpTextEn;
      return {
        nextPlayer: shooter,
        foul: false,
        ballInHand: 'none',
        reSpottedBallIds,
        frameOver: false,
        bannerZh: grpTextZh,
        bannerEn: grpTextEn,
      };
    }

    this.activePlayer = opponent;
    this.lastBannerZh = '未进本方球 — 换方击球';
    this.lastBannerEn = 'No own ball potted — Turn passes';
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

  public applyChoice(choiceId: string, balls: BallState[]): TurnDecision {
    if (choiceId === 'accept') {
      this.ballInHand = 'none';
      this.lastBannerZh = '接受球局 — 开放球局继续击球';
      this.lastBannerEn = 'Table accepted — Open table';
      return {
        nextPlayer: this.activePlayer,
        foul: false,
        ballInHand: 'none',
        reSpottedBallIds: [],
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    const newBreaker: PlayerIndex = choiceId === 'rebreak' ? this.breaker : this.activePlayer;
    const freshRack = this.startNewFrame(newBreaker);
    balls.splice(0, balls.length, ...freshRack);
    return {
      nextPlayer: newBreaker,
      foul: false,
      ballInHand: 'behind_head_string',
      reSpottedBallIds: freshRack.map((b) => b.id),
      frameOver: false,
      bannerZh: '重新摆球开球',
      bannerEn: 'Re-rack for break',
    };
  }

  public concedeFrame(_balls: BallState[]): TurnDecision {
    const winner: PlayerIndex = this.activePlayer === 0 ? 1 : 0;
    return this.finishFrame(winner, '对手认输，赢得本局', 'Opponent conceded — Frame won', []);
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
    const g = this.playerGroup[this.activePlayer];
    const targetDescZh = this.isBreakShot
      ? '开球（任意球）'
      : g === 'open'
        ? '开放球局（全色或花色）'
        : g === 'solid'
          ? '全色球 (1-7)'
          : g === 'stripe'
            ? '花色球 (9-15)'
            : '黑8（需指袋）';
    const targetDescEn = this.isBreakShot
      ? 'Break (Any ball)'
      : g === 'open'
        ? 'Open Table (Solids or Stripes)'
        : g === 'solid'
          ? 'Solids (1-7)'
          : g === 'stripe'
            ? 'Stripes (9-15)'
            : '8-Ball (Call Pocket)';

    const solidsLeft = this.remainingInGroup(balls, 'solid').length;
    const stripesLeft = this.remainingInGroup(balls, 'stripe').length;

    const scoreFor = (p: PlayerIndex): number => {
      const pg = this.playerGroup[p];
      if (pg === 'solid') return 7 - solidsLeft;
      if (pg === 'stripe') return 7 - stripesLeft;
      if (pg === 'eight') return 7;
      return 0;
    };

    return {
      mode: 'chinese8',
      activePlayer: this.activePlayer,
      players: [
        {
          nameZh: '玩家 1',
          nameEn: 'Player 1',
          score: scoreFor(0),
          group: this.playerGroup[0],
          framesWon: this.framesWon[0],
        },
        {
          nameZh: '玩家 2',
          nameEn: 'Player 2',
          score: scoreFor(1),
          group: this.playerGroup[1],
          framesWon: this.framesWon[1],
        },
      ],
      statusTextZh: this.lastBannerZh,
      statusTextEn: this.lastBannerEn,
      phaseHintZh: this.ballInHand !== 'none' ? '拖动摆放白球并点击确认' : targetDescZh,
      phaseHintEn: this.ballInHand !== 'none' ? 'Place cue ball and click to confirm' : targetDescEn,
      targetDescriptionZh: targetDescZh,
      targetDescriptionEn: targetDescEn,
      legalTargetIds: this.getLegalTargetIds(balls),
      needsPocketCall: !this.isBreakShot && g === 'eight' && !this.frameOver,
      calledPocketIndex: this.calledPocketIndex,
      needsColorNomination: false,
      nominatedColorNumber: null,
      isFreeBall: false,
      ballInHand: this.ballInHand,
      frameOver: this.frameOver,
      winner: this.winner,
      winReasonZh: this.winReasonZh,
      winReasonEn: this.winReasonEn,
    };
  }
}
