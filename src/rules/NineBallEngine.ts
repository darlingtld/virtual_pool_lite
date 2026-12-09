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

export class NineBallEngine implements RuleEngine {
  public readonly mode = 'nineBall' as const;
  public readonly spec: TableSpec = TABLE_SPECS.nineBall;
  public activePlayer: PlayerIndex = 0;
  public framesWon: [number, number] = [0, 0];

  private consecutiveFouls: [number, number] = [0, 0];
  private playerPots: [number, number] = [0, 0];
  private isBreakShot = true;
  private threePointBreak = false;
  private pushOutActive = false;
  private ballInHand: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere' = 'behind_head_string';
  private frameOver = false;
  private winner: PlayerIndex | undefined;
  private winReasonZh = '';
  private winReasonEn = '';
  private lastBannerZh = '美式9球开球 — 必须先击中1号球';
  private lastBannerEn = '9-Ball Break — Must hit 1-ball first';

  public createInitialRack(): BallState[] {
    const R = this.spec.ballRadius;
    const gap = 0.0005;
    const d = 2 * R + gap;
    const rowDx = d * Math.sin(Math.PI / 3);
    const balls: BallState[] = [];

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

    // Official WPA 9-ball diamond rack: 1 on foot spot, 9 in center, 2 on rear apex
    const positions: Array<{ num: number; row: number; colOffset: number }> = [
      { num: 1, row: 0, colOffset: 0 },
      { num: 8, row: 1, colOffset: -0.5 },
      { num: 3, row: 1, colOffset: 0.5 },
      { num: 4, row: 2, colOffset: -1.0 },
      { num: 9, row: 2, colOffset: 0 },
      { num: 5, row: 2, colOffset: 1.0 },
      { num: 6, row: 3, colOffset: -0.5 },
      { num: 7, row: 3, colOffset: 0.5 },
      { num: 2, row: 4, colOffset: 0 },
    ];

    for (const p of positions) {
      balls.push(
        createBallState({
          id: p.num,
          number: p.num,
          kind: p.num === 9 ? 'nine' : p.num === 8 ? 'eight' : 'solid',
          colorHex: POOL_BALL_COLORS[p.num],
          x: this.spec.footSpotX + p.row * rowDx,
          z: p.colOffset * d,
          radius: R,
        })
      );
    }

    return balls;
  }

  public startNewFrame(breaker: PlayerIndex = 0): BallState[] {
    this.activePlayer = breaker;
    this.consecutiveFouls = [0, 0];
    this.playerPots = [0, 0];
    this.isBreakShot = true;
    this.pushOutActive = false;
    this.ballInHand = 'behind_head_string';
    this.frameOver = false;
    this.winner = undefined;
    this.winReasonZh = '';
    this.winReasonEn = '';
    this.lastBannerZh = '美式9球开球 — 必须先击中1号球';
    this.lastBannerEn = '9-Ball Break — Must hit 1-ball first';
    return this.createInitialRack();
  }

  private getLowestBall(balls: BallState[]): BallState | undefined {
    let lowest: BallState | undefined;
    for (const b of balls) {
      if (!b.active || b.pocketed || b.id === 0) continue;
      if (!lowest || b.number < lowest.number) {
        lowest = b;
      }
    }
    return lowest;
  }

  public getLegalTargetIds(balls: BallState[]): number[] {
    if (this.frameOver) return [];
    if (this.pushOutActive) {
      return balls.filter((b) => b.active && !b.pocketed && b.id !== 0).map((b) => b.id);
    }
    const lowest = this.getLowestBall(balls);
    return lowest ? [lowest.id] : [];
  }

  public isCuePlacementValid(x: number, z: number, balls: BallState[]): boolean {
    return isCueInsideBounds(x, z, balls, this.spec, this.ballInHand);
  }

  public setCalledPocket(_pocketIndex: number | null): void {
    // 9-ball is slop / call-free
  }

  public setNominatedColor(_colorNumber: number | null): void {
    // Not used in 9-Ball
  }

  public setFreeBallTarget(_ballId: number | null): void {
    // Not used in 9-Ball
  }

  public setThreePointBreak(enabled: boolean): void {
    this.threePointBreak = enabled;
  }

  public evaluateShot(events: ShotEvents, balls: BallState[]): TurnDecision {
    const shooter = this.activePlayer;
    const opponent: PlayerIndex = shooter === 0 ? 1 : 0;
    const reSpottedBallIds: number[] = [];

    const pottedNonCue = events.pottedBalls.filter((p) => p.ballId !== 0);
    const ninePotted = pottedNonCue.some((p) => p.ballId === 9);
    const nineJumped = events.jumpedOffTable.includes(9);
    const scratched = events.cueBallScratched || events.jumpedOffTable.includes(0);
    const otherJumped = events.jumpedOffTable.some((id) => id !== 0 && id !== 9);

    // Determine what the lowest ball on the table WAS before this shot (including potted/jumped balls)
    const remainingIds = balls
      .filter((b) => b.active && !b.pocketed && b.id !== 0)
      .map((b) => b.id);
    const shotRemovedIds = [
      ...pottedNonCue.map((p) => p.ballId),
      ...events.jumpedOffTable.filter((id) => id !== 0),
    ];
    const allPreShotIds = [...new Set([...remainingIds, ...shotRemovedIds])];
    const lowestPreShotId = allPreShotIds.length > 0 ? Math.min(...allPreShotIds) : 1;

    this.ballInHand = 'none';

    // 1. Handle active Push Out shot
    if (this.pushOutActive) {
      this.pushOutActive = false;

      if (ninePotted || nineJumped) {
        const nineBall = balls.find((b) => b.id === 9);
        if (nineBall) {
          reSpotBallOnAxis(nineBall, this.spec.footSpotX, 0, balls, this.spec);
          reSpottedBallIds.push(9);
        }
      }

      if (scratched || otherJumped || nineJumped || events.doubleHitFoul) {
        return this.handleFoul(
          shooter,
          opponent,
          balls,
          reSpottedBallIds,
          scratched
            ? '推杆白球落袋'
            : events.doubleHitFoul
              ? '推杆连击犯规'
              : '推杆球跳出台面',
          scratched
            ? 'Scratch on Push Out'
            : events.doubleHitFoul
              ? 'Double-Hit foul on Push Out'
              : 'Ball jumped off table on Push Out',
          scratched
        );
      }

      // Valid Push Out: consecutive foul counter is NOT reset on push-out, opponent chooses
      this.activePlayer = opponent;
      this.lastBannerZh = '推杆完成 — 对手选择接手或退回';
      this.lastBannerEn = 'Push Out completed — Opponent may play or pass back';
      return {
        nextPlayer: opponent,
        foul: false,
        ballInHand: 'none',
        reSpottedBallIds,
        pendingDecision: {
          kind: 'push_out_response',
          titleZh: '对方已推杆 — 选择接手或退回',
          titleEn: 'Push Out — Play or Pass Back',
          detailZh: '你可以选择直接击打当前局面，或将球权退回给推杆方。',
          detailEn: 'You may shoot from the resulting position or pass the shot back.',
          forPlayer: opponent,
          choices: [
            { id: 'push_accept', labelZh: '接受局面直接击球', labelEn: 'Accept position and shoot' },
            { id: 'push_pass_back', labelZh: '退回给对方击球', labelEn: 'Pass shot back to opponent' },
          ],
        },
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    // 2. Break shot
    if (this.isBreakShot) {
      // Shot-clock timeout before breaking: record foul but preserve racked break for opponent
      if (!events.cueHit) {
        this.consecutiveFouls[shooter] += 1;
        if (this.consecutiveFouls[shooter] >= 3) {
          return this.finishFrame(
            opponent,
            '连续 3 次犯规（开球超时），判负！',
            '3 consecutive fouls (Break shot clock expired) — Loss of frame!',
            reSpottedBallIds
          );
        }
        this.activePlayer = opponent;
        this.ballInHand = 'behind_head_string';
        this.lastBannerZh = '开球超时犯规 — 换由对方开球';
        this.lastBannerEn = 'Break shot clock foul — Opponent to break';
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
      const objectRailHits = [...events.allCushionContacts].filter((id) => id !== 0).length;
      const hitOneFirst = events.firstContactBallId === 1;
      const legalDrive = objectRailHits >= 4 || pottedNonCue.length >= 1;

      const foulReasonsZh: string[] = [];
      const foulReasonsEn: string[] = [];
      if (scratched) {
        foulReasonsZh.push('开球白球落袋');
        foulReasonsEn.push('Scratch on break');
      }
      if (!hitOneFirst) {
        foulReasonsZh.push('开球未先击中1号球');
        foulReasonsEn.push('Did not contact 1-ball first on break');
      }
      if (!legalDrive) {
        foulReasonsZh.push(`仅 ${objectRailHits} 颗球碰库且未进球`);
        foulReasonsEn.push(`Only ${objectRailHits} object rails and no pot`);
      }
      if (otherJumped || nineJumped) {
        foulReasonsZh.push('球跳出台面');
        foulReasonsEn.push('Ball jumped off table');
      }

      if (foulReasonsZh.length > 0) {
        if (ninePotted || nineJumped) {
          const nineBall = balls.find((b) => b.id === 9);
          if (nineBall) {
            reSpotBallOnAxis(nineBall, this.spec.footSpotX, 0, balls, this.spec);
            reSpottedBallIds.push(9);
          }
        }
        return this.handleFoul(
          shooter,
          opponent,
          balls,
          reSpottedBallIds,
          foulReasonsZh.join('、'),
          foulReasonsEn.join(', '),
          scratched
        );
      }

      // Optional WPA Tournament 3-Point Break Rule: distinct (potted + crossed head string) >= 3
      if (this.threePointBreak) {
        const breakPointSet = new Set<number>([
          ...pottedNonCue.map((p) => p.ballId),
          ...[...(events.headStringCrossings ?? [])].filter((id) => id !== 0),
        ]);
        if (breakPointSet.size < 3) {
          if (ninePotted) {
            const nineBall = balls.find((b) => b.id === 9);
            if (nineBall) {
              reSpotBallOnAxis(nineBall, this.spec.footSpotX, 0, balls, this.spec);
              reSpottedBallIds.push(9);
            }
          }
          this.consecutiveFouls[shooter] = 0;
          this.activePlayer = opponent;
          this.lastBannerZh = `开球违例（三球过线仅得 ${breakPointSet.size} 分，需至少 3 分）`;
          this.lastBannerEn = `Illegal 3-Point Break (${breakPointSet.size}/3 points)`;
          return {
            nextPlayer: opponent,
            foul: false,
            ballInHand: 'none',
            reSpottedBallIds,
            pendingDecision: {
              kind: 'illegal_break',
              titleZh: '三球过线开球违例 — 选择处理方式',
              titleEn: '3-Point Break Violation — Choose Action',
              detailZh: `开球进球与过开球线球数合计仅 ${breakPointSet.size} 分（WPA 赛级规则需 ≥ 3 分）。`,
              detailEn: `Break scored only ${breakPointSet.size} points (WPA 3-Point Break requires 3+).`,
              forPlayer: opponent,
              choices: [
                { id: 'illegal_break_accept', labelZh: '接受当前局面击球', labelEn: 'Accept table and shoot' },
                { id: 'illegal_break_pass_back', labelZh: '退回给开球方击球', labelEn: 'Pass shot back to breaker' },
              ],
            },
            frameOver: false,
            bannerZh: this.lastBannerZh,
            bannerEn: this.lastBannerEn,
          };
        }
      }

      // Legal break resets shooter's foul counter
      this.consecutiveFouls[shooter] = 0;
      this.playerPots[shooter] += pottedNonCue.length;

      if (ninePotted) {
        return this.finishFrame(
          shooter,
          '金色开球！合法开进9号球直接获胜！',
          'Golden Break! 9-ball potted legally on break!',
          reSpottedBallIds
        );
      }
      if (pottedNonCue.length > 0) {
        // Legal break with pot -> breaker may still opt for Push Out in WPA 9-ball
        this.lastBannerZh = '合法开球进球 — 可直接击球或宣布推杆';
        this.lastBannerEn = 'Legal break pot — Shoot or declare Push Out';
        return {
          nextPlayer: shooter,
          foul: false,
          ballInHand: 'none',
          reSpottedBallIds,
          pendingDecision: {
            kind: 'push_out',
            titleZh: '开球后首杆 — 是否宣布推杆 (Push Out)？',
            titleEn: 'Shot After Break — Declare Push Out?',
            detailZh: '合法开球后的第一杆可以选择正常击球，或宣布推杆（无需先碰最小号球或碰库）。',
            detailEn: 'On the shot immediately following a legal break, you may shoot normally or call Push Out.',
            forPlayer: shooter,
            choices: [
              { id: 'play_normal', labelZh: '正常击球', labelEn: 'Shoot normally' },
              { id: 'declare_push_out', labelZh: '宣布推杆 (Push Out)', labelEn: 'Declare Push Out' },
            ],
          },
          frameOver: false,
          bannerZh: this.lastBannerZh,
          bannerEn: this.lastBannerEn,
        };
      }

      // Legal non-potting break -> opponent gets Push Out option
      this.activePlayer = opponent;
      this.lastBannerZh = '合法开球未进球 — 对手可选择推杆 (Push Out)';
      this.lastBannerEn = 'Legal dry break — Opponent has Push Out option';
      return {
        nextPlayer: opponent,
        foul: false,
        ballInHand: 'none',
        reSpottedBallIds,
        pendingDecision: {
          kind: 'push_out',
          titleZh: '开球后首杆 — 是否宣布推杆 (Push Out)？',
          titleEn: 'Shot After Break — Declare Push Out?',
          detailZh: '开球未进球，你可以直接正常击打1号球，或宣布推杆。',
          detailEn: 'Break was dry. You may shoot normally at the lowest ball or declare a Push Out.',
          forPlayer: opponent,
          choices: [
            { id: 'play_normal', labelZh: '正常击球', labelEn: 'Shoot normally' },
            { id: 'declare_push_out', labelZh: '宣布推杆 (Push Out)', labelEn: 'Declare Push Out' },
          ],
        },
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }

    // 3. Normal post-break shot
    const hitLowestFirst = events.firstContactBallId === lowestPreShotId;
    const hasRailAfterContact = events.cushionContactsAfterContact.size > 0;
    const noRailFoul = pottedNonCue.length === 0 && !hasRailAfterContact;

    const foulReasonsZh: string[] = [];
    const foulReasonsEn: string[] = [];
    if (scratched) {
      foulReasonsZh.push('白球落袋');
      foulReasonsEn.push('Scratch');
    }
    if (!events.cueHit) {
      foulReasonsZh.push('击球超时');
      foulReasonsEn.push('Shot clock expired');
    } else if (events.firstContactBallId === null) {
      foulReasonsZh.push('未击中目标球');
      foulReasonsEn.push('No ball contacted');
    } else if (!hitLowestFirst) {
      foulReasonsZh.push(`未先击中最小号球 (${lowestPreShotId}号)`);
      foulReasonsEn.push(`Failed to hit lowest ball (#${lowestPreShotId}) first`);
    }
    if (noRailFoul && events.firstContactBallId !== null) {
      foulReasonsZh.push('无进球且无球碰库');
      foulReasonsEn.push('No pot and no cushion after contact');
    }
    if (otherJumped || nineJumped) {
      foulReasonsZh.push('球跳出台面');
      foulReasonsEn.push('Ball jumped off table');
    }
    if (events.doubleHitFoul) {
      foulReasonsZh.push('连击犯规');
      foulReasonsEn.push('Double-Hit foul');
    }

    if (foulReasonsZh.length > 0) {
      if (ninePotted || nineJumped) {
        const nineBall = balls.find((b) => b.id === 9);
        if (nineBall) {
          reSpotBallOnAxis(nineBall, this.spec.footSpotX, 0, balls, this.spec);
          reSpottedBallIds.push(9);
        }
      }
      return this.handleFoul(
        shooter,
        opponent,
        balls,
        reSpottedBallIds,
        foulReasonsZh.join('、'),
        foulReasonsEn.join(', '),
        scratched
      );
    }

    // Legal non-push shot: reset shooter's foul counter and credit shooter's pots
    this.consecutiveFouls[shooter] = 0;
    this.playerPots[shooter] += pottedNonCue.length;

    if (ninePotted) {
      return this.finishFrame(
        shooter,
        '合法打进9号球，赢得本局！',
        '9-ball legally potted — Frame won!',
        reSpottedBallIds
      );
    }

    if (pottedNonCue.length > 0) {
      this.lastBannerZh = '合法进球 — 继续击球';
      this.lastBannerEn = 'Legal pot — Continue';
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
    this.lastBannerZh = '未进球 — 换方击球';
    this.lastBannerEn = 'No pot — Turn passes';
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

  private handleFoul(
    shooter: PlayerIndex,
    opponent: PlayerIndex,
    balls: BallState[],
    reSpottedBallIds: number[],
    reasonZh: string,
    reasonEn: string,
    scratched: boolean
  ): TurnDecision {
    this.consecutiveFouls[shooter] += 1;

    if (this.consecutiveFouls[shooter] >= 3) {
      return this.finishFrame(
        opponent,
        `连续 3 次犯规（${reasonZh}），判负！`,
        `3 consecutive fouls (${reasonEn}) — Loss of frame!`,
        reSpottedBallIds
      );
    }

    this.activePlayer = opponent;
    this.ballInHand = 'anywhere';
    if (scratched) {
      placeCueBall(balls, this.spec.headStringX - 0.12, 0, this.spec);
    }

    const warnZh = this.consecutiveFouls[shooter] === 2 ? '（警告：已连犯2次！）' : '';
    const warnEn = this.consecutiveFouls[shooter] === 2 ? ' (Warning: 2 fouls!)' : '';

    this.lastBannerZh = `犯规：${reasonZh}${warnZh} — 对方全场自由球`;
    this.lastBannerEn = `Foul: ${reasonEn}${warnEn} — Ball-in-Hand`;
    return {
      nextPlayer: opponent,
      foul: true,
      foulReasonZh: reasonZh,
      foulReasonEn: reasonEn,
      ballInHand: 'anywhere',
      reSpottedBallIds,
      frameOver: false,
      bannerZh: this.lastBannerZh,
      bannerEn: this.lastBannerEn,
    };
  }

  public applyChoice(choiceId: string, _balls: BallState[]): TurnDecision {
    if (choiceId === 'declare_push_out') {
      this.pushOutActive = true;
      this.lastBannerZh = '已宣布推杆 (Push Out) — 可击打任意球';
      this.lastBannerEn = 'Push Out declared — Shoot anywhere';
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

    if (choiceId === 'push_pass_back' || choiceId === 'illegal_break_pass_back') {
      const other: PlayerIndex = this.activePlayer === 0 ? 1 : 0;
      this.activePlayer = other;
      this.lastBannerZh =
        choiceId === 'illegal_break_pass_back'
          ? '对手退回球权 — 请由开球方继续击球'
          : '对方退回球权 — 请继续击球';
      this.lastBannerEn =
        choiceId === 'illegal_break_pass_back'
          ? 'Breaker required to play on'
          : 'Shot passed back — Your turn';
      return {
        nextPlayer: other,
        foul: false,
        ballInHand: 'none',
        reSpottedBallIds: [],
        frameOver: false,
        bannerZh: this.lastBannerZh,
        bannerEn: this.lastBannerEn,
      };
    }
    // play_normal or push_accept
    this.pushOutActive = false;
    this.lastBannerZh = '正常击球';
    this.lastBannerEn = 'Play normal shot';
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
    const lowest = this.getLowestBall(balls);
    const targetDescZh = this.pushOutActive
      ? '推杆模式 (Push Out)'
      : lowest
        ? `目标球：${lowest.number}号球（最小号）`
        : '清台完成';
    const targetDescEn = this.pushOutActive
      ? 'Push Out Active'
      : lowest
        ? `Ball On: #${lowest.number} (Lowest)`
        : 'Rack Cleared';

    return {
      mode: 'nineBall',
      activePlayer: this.activePlayer,
      players: [
        {
          nameZh: '玩家 1',
          nameEn: 'Player 1',
          score: this.playerPots[0],
          consecutiveFouls: this.consecutiveFouls[0],
          framesWon: this.framesWon[0],
        },
        {
          nameZh: '玩家 2',
          nameEn: 'Player 2',
          score: this.playerPots[1],
          consecutiveFouls: this.consecutiveFouls[1],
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
      needsPocketCall: false,
      calledPocketIndex: null,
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
