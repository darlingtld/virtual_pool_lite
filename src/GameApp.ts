import type {
  AIDifficulty,
  AimAssistLevel,
  GameMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  ImpactEvent,
  PlayerStats,
  TurnDecision,
} from './types/game';
import { evaluateCloseBallState, FIXED_DT, PhysicsWorld } from './physics/PhysicsWorld';
import { resolveTableSpec } from './physics/tableSpecs';
import { computeMinCueElevationDeg } from './physics/cueClearance';
import { Chinese8BallEngine } from './rules/Chinese8BallEngine';
import { NineBallEngine } from './rules/NineBallEngine';
import { SnookerEngine } from './rules/SnookerEngine';
import { placeCueBall, type RuleEngine } from './rules/RuleEngine';
import { AIPlayer } from './ai/AIPlayer';
import { LoungeScene } from './render/LoungeScene';
import { CameraRig } from './render/CameraRig';
import { AimAssistOverlay } from './render/AimAssistOverlay';
import { SoundEngine } from './audio/SoundEngine';
import {
  CueController,
  DEFAULT_BREAK_POWER,
  DEFAULT_NORMAL_POWER,
  powerNormToSpeed,
} from './input/CueController';
import { HudOverlay } from './ui/HudOverlay';
import { MenuModal } from './ui/MenuModal';

const LEGACY_SETTINGS_KEY = 'leaffish_pool_settings_v1';
const SETTINGS_KEY = 'leaffish_settings_v2';
const STATS_KEY = 'leaffish_pool_stats_v1';

const DEFAULT_SETTINGS: GameSettings = {
  mode: 'chinese8',
  opponentType: 'ai',
  aiDifficulty: 'club',
  feltTheme: 'tournament_green',
  tableCondition: 'tournament',
  clothSpeedOverride: null,
  pocketTightnessOverride: null,
  enforceDoubleHit: false,
  strokeMode: 'vp4_stroke',
  aimAssist: 'full',
  sensitivity: 1.0,
  soundEnabled: true,
  language: 'zh',
};
const DEFAULT_STATS: PlayerStats = {
  framesPlayed: 0,
  framesWon: 0,
  highestSnookerBreak: 0,
  potsTotal: 0,
  winsByMode: { chinese8: 0, nineBall: 0, snooker: 0 },
};

const AI_LABELS: Record<AIDifficulty, { zh: string; en: string }> = {
  novice: { zh: 'AI · 新手', en: 'AI · Novice' },
  club: { zh: 'AI · 俱乐部', en: 'AI · Club' },
  pro: { zh: 'AI · 职业', en: 'AI · Pro' },
  master: { zh: 'AI · 大师', en: 'AI · Master' },
};

export class GameApp {
  private readonly lounge: LoungeScene;
  private readonly cameraRig = new CameraRig();
  private readonly aimAssist = new AimAssistOverlay();
  private readonly sound = new SoundEngine();
  private readonly ai = new AIPlayer();
  private readonly hud: HudOverlay;
  private readonly modal: MenuModal;
  private readonly controller: CueController;

  private settings: GameSettings;
  private stats: PlayerStats;
  private engine!: RuleEngine;
  private world!: PhysicsWorld;

  private phase: GamePhase = 'AIMING';
  private phaseBeforeMenu: GamePhase = 'AIMING';
  private isBreakShotFlag = true;

  private cuePlacementX = -0.75;
  private cuePlacementZ = 0;
  private cuePlacementValid = true;
  private manualPocketCall: number | null = null;
  private predictedPocketCall: number | null = null;
  private predictedFirstBallId: number | null = null;
  private cueFollowThrough: {
    elapsed: number;
    duration: number;
    ballX: number;
    ballY: number;
    ballZ: number;
    yaw: number;
    elev: number;
    tipX: number;
    tipY: number;
    maxFollowMeters: number;
  } | null = null;

  private physicsAccum = 0;
  private lastRafMs = 0;
  private simTimeElapsed = 0;
  private rafId = 0;

  constructor(canvasContainer: HTMLElement, hudRoot: HTMLElement, modalRoot: HTMLElement) {
    this.settings = this.loadSettings();
    this.stats = this.loadStats();
    this.sound.setEnabled(this.settings.soundEnabled);

    this.lounge = new LoungeScene(canvasContainer);
    this.lounge.scene.add(this.aimAssist.group);

    this.hud = new HudOverlay(hudRoot, {
      onOpenMenu: () => this.openMenu(),
      onToggleRulesHelp: () => this.hud.toggleRulesDrawer(),
      onToggleStrokeMode: () => this.toggleStrokeMode(),
      onCycleAimAssist: () => this.cycleAimAssist(),
      onZoomStep: (delta) => this.cameraRig.adjustZoom(delta, this.world.spec),
      onSpinChange: (tx, ty) => this.controller.setSpin(tx, ty),
      onSpinReset: () => this.controller.resetSpinAndElevation(),
      onElevationChange: (deg) => this.controller.setElevation(deg),
      onPowerLimitChange: (p) => this.controller.setPowerLimit(p),
      onNominateSnookerColor: (num) => {
        this.engine.setNominatedColor(num);
      },
      onConcede: () => this.handleConcede(),
      onQuickFire: () => {
        if (this.canHumanInteract() && this.phase === 'AIMING') {
          this.sound.unlock();
          this.controller.triggerChargeShot();
        }
      },
    });

    this.modal = new MenuModal(modalRoot, {
      onApplySettings: (next, restart) => this.applySettings(next, restart),
      onResume: () => this.resumeFromMenu(),
      onSelectDecision: (choiceId) => this.resolveDecision(choiceId),
      onNextFrame: () => this.startNewFrame(),
    });

    this.controller = new CueController(this.lounge.renderer.domElement, {
      canInteract: () => this.canHumanInteract(),
      canLookAround: () =>
        this.phase !== 'MENU' &&
        this.phase !== 'DECISION' &&
        this.phase !== 'FRAME_OVER' &&
        this.phase !== 'BALL_IN_HAND',
      canZoom: () => this.phase !== 'MENU' && this.phase !== 'DECISION' && this.phase !== 'FRAME_OVER',
      isBallInHand: () => this.phase === 'BALL_IN_HAND',
      getStrokeMode: () => this.settings.strokeMode,
      getSensitivity: () => this.settings.sensitivity,
      onUnlockAudio: () => this.sound.unlock(),
      onAimPitchDelta: (d) => this.cameraRig.adjustAimPitch(d),
      onWalkOrbitDelta: (dy, dp) => this.cameraRig.adjustWalkOrbit(dy, dp),
      onFreeLookDelta: (dy, dp) => this.cameraRig.adjustFirstPersonLook(dy, dp),
      onZoomDelta: (d) => this.cameraRig.adjustZoom(d, this.world.spec),
      onCameraShortcut: (key) => this.handleCameraKey(key),
      onToggleAimAssist: () => this.cycleAimAssist(),
      onToggleStrokeMode: () => this.toggleStrokeMode(),
      onToggleMenu: () => {
        if (this.phase === 'MENU') this.resumeFromMenu();
        else this.openMenu();
      },
      onToggleRulesHelp: () => this.hud.toggleRulesDrawer(),
      onNominateSnookerColor: (num) => this.engine.setNominatedColor(num),
      onStrike: (speed, yaw, elev, tipX, tipY) => {
        this.executeStrike(speed, yaw, elev, tipX, tipY);
      },
      onBallInHandMove: (ndcX, ndcY) => this.handleBallInHandMove(ndcX, ndcY),
      onBallInHandConfirm: () => this.confirmBallInHand(),
      onCanvasClick: (ndcX, ndcY) => this.handleCanvasClick(ndcX, ndcY),
    });

    window.addEventListener('resize', () => {
      this.lounge.resize(window.innerWidth, window.innerHeight);
    });

    this.initMode(this.settings.mode);
    this.startLoop();

    // Expose clean test/debug inspection hook on window for automated verification
    (window as unknown as Record<string, unknown>).__leaffishApp = this;
  }

  private loadSettings(): GameSettings {
    try {
      const rawV2 = localStorage.getItem(SETTINGS_KEY);
      if (rawV2) return { ...DEFAULT_SETTINGS, ...JSON.parse(rawV2) };
      // Lossless migration from v1 settings
      const rawV1 = localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (rawV1) {
        const migrated = { ...DEFAULT_SETTINGS, ...JSON.parse(rawV1) };
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch {
      // Ignore storage errors
    }
    return { ...DEFAULT_SETTINGS };
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage errors
    }
  }

  private loadStats(): PlayerStats {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_STATS,
          ...parsed,
          winsByMode: { ...DEFAULT_STATS.winsByMode, ...(parsed.winsByMode ?? {}) },
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { ...DEFAULT_STATS, winsByMode: { ...DEFAULT_STATS.winsByMode } };
  }

  private saveStats(): void {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(this.stats));
    } catch {
      // Ignore storage errors
    }
  }

  private createEngineForMode(mode: GameMode): RuleEngine {
    if (mode === 'chinese8') return new Chinese8BallEngine();
    if (mode === 'nineBall') return new NineBallEngine();
    return new SnookerEngine();
  }

  private getActiveTableSpec() {
    return resolveTableSpec(
      this.settings.mode,
      this.settings.tableCondition,
      this.settings.clothSpeedOverride,
      this.settings.pocketTightnessOverride
    );
  }

  public initMode(mode: GameMode): void {
    this.settings.mode = mode;
    this.engine = this.createEngineForMode(mode);
    const spec = this.getActiveTableSpec();
    this.world = new PhysicsWorld(spec);
    this.lounge.rebuildTable(spec, this.settings.feltTheme);
    this.startNewFrame();
  }

  public startNewFrame(): void {
    this.modal.hide();
    this.manualPocketCall = null;
    this.predictedPocketCall = null;
    this.isBreakShotFlag = true;
    this.sound.resetPocketCounts();

    const balls = this.engine.startNewFrame(0);
    this.world.reset(balls);
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    this.controller.cancelStroke();
    this.cueFollowThrough = null;
    this.controller.setPowerLimit(
      this.settings.strokeMode === 'vp4_stroke'
        ? 1.0
        : this.settings.mode === 'snooker'
          ? DEFAULT_NORMAL_POWER
          : DEFAULT_BREAK_POWER
    );
    const cue = this.world.getCueBall();
    this.cuePlacementX = cue?.x ?? this.world.spec.headStringX - 0.12;
    this.cuePlacementZ = cue?.z ?? 0;

    // Start in aiming immediately on break (cue ball is pre-placed cleanly behind head string / in D)
    this.controller.state.yaw = 0;
    this.phase = 'AIMING';
    this.cameraRig.snapToAim(cue, 0, this.world.spec);
    this.syncHudNow();
  }

  public getPublicState(): {
    mode: GameMode;
    phase: GamePhase;
    strokeMode: GameSettings['strokeMode'];
    aimAssist: AimAssistLevel;
    ballCount: number;
    activePlayer: number;
    hud: HudSnapshot;
  } {
    return {
      mode: this.settings.mode,
      phase: this.phase,
      strokeMode: this.settings.strokeMode,
      aimAssist: this.settings.aimAssist,
      ballCount: this.world.balls.filter((b) => b.active && !b.pocketed).length,
      activePlayer: this.engine.activePlayer,
      hud: this.engine.getHudState(this.world.balls),
    };
  }

  public applySettings(next: GameSettings, restartFrame: boolean): void {
    const modeChanged = next.mode !== this.settings.mode;
    const feltChanged = next.feltTheme !== this.settings.feltTheme;
    const conditionChanged =
      next.tableCondition !== this.settings.tableCondition ||
      next.clothSpeedOverride !== this.settings.clothSpeedOverride ||
      next.pocketTightnessOverride !== this.settings.pocketTightnessOverride;
    this.settings = { ...next };
    this.sound.setEnabled(this.settings.soundEnabled);
    this.saveSettings();

    if (modeChanged) {
      this.initMode(this.settings.mode);
      return;
    }

    if (conditionChanged) {
      const spec = this.getActiveTableSpec();
      const prevBalls = this.world.balls;
      this.world = new PhysicsWorld(spec);
      this.world.reset(prevBalls);
      this.lounge.rebuildTable(spec, this.settings.feltTheme);
      this.lounge.syncBalls(this.world.balls, this.world.spec);
    } else if (feltChanged) {
      this.lounge.rebuildTable(this.world.spec, this.settings.feltTheme);
      this.lounge.syncBalls(this.world.balls, this.world.spec);
    }

    if (restartFrame) {
      this.startNewFrame();
    } else {
      this.syncHudNow();
    }
  }

  private openMenu(): void {
    if (this.phase === 'MENU') return;
    this.phaseBeforeMenu = this.phase;
    this.phase = 'MENU';
    this.controller.releaseLock();
    this.modal.showMenu(this.settings, this.stats, true);
  }

  private resumeFromMenu(): void {
    this.modal.hide();
    if (this.phase === 'MENU') {
      this.phase = this.phaseBeforeMenu;
    }
  }

  private isAITurn(): boolean {
    return this.settings.opponentType === 'ai' && this.engine.activePlayer === 1;
  }

  private canHumanInteract(): boolean {
    if (this.phase === 'MENU' || this.phase === 'SIMULATING' || this.phase === 'DECISION' || this.phase === 'FRAME_OVER' || this.phase === 'AI_THINKING') {
      return false;
    }
    return !this.isAITurn();
  }

  private toggleStrokeMode(): void {
    this.settings.strokeMode =
      this.settings.strokeMode === 'vp4_stroke' ? 'charge_bar' : 'vp4_stroke';
    this.controller.setPowerLimit(
      this.settings.strokeMode === 'vp4_stroke' ? 1.0 : DEFAULT_NORMAL_POWER
    );
    this.saveSettings();
    this.syncHudNow();
  }

  private cycleAimAssist(): void {
    const order: AimAssistLevel[] = ['full', 'ghost', 'off'];
    const idx = order.indexOf(this.settings.aimAssist);
    this.settings.aimAssist = order[(idx + 1) % order.length];
    this.saveSettings();
    this.syncHudNow();
  }

  private handleCameraKey(key: 'v' | 'o' | 'c'): void {
    const cue = this.world.getCueBall();
    if (key === 'v') {
      this.cameraRig.setMode('walk', this.world.spec, cue, this.controller.state.yaw);
    } else if (key === 'o') {
      this.cameraRig.setMode('overhead', this.world.spec, cue, this.controller.state.yaw);
    } else if (key === 'c') {
      this.cameraRig.setMode('aim', this.world.spec, cue, this.controller.state.yaw);
    }
  }

  private handleCanvasClick(ndcX: number, ndcY: number): void {
    const hud = this.engine.getHudState(this.world.balls);
    if (hud.needsPocketCall) {
      const picked = this.lounge.pickPocketAtScreen(ndcX, ndcY);
      if (picked !== null) {
        this.manualPocketCall = picked;
        this.engine.setCalledPocket(picked);
      }
    }
  }

  private handleBallInHandMove(ndcX: number, ndcY: number): void {
    const pt = this.lounge.screenToTablePoint(ndcX, ndcY);
    if (!pt) return;
    const spec = this.world.spec;
    const R = spec.ballRadius;
    const clampedX = Math.max(-spec.halfL + R + 0.005, Math.min(spec.halfL - R - 0.005, pt.x));
    const clampedZ = Math.max(-spec.halfW + R + 0.005, Math.min(spec.halfW - R - 0.005, pt.z));

    this.cuePlacementX = clampedX;
    this.cuePlacementZ = clampedZ;
    this.cuePlacementValid = this.engine.isCuePlacementValid(clampedX, clampedZ, this.world.balls);

    const cue = this.world.getCueBall();
    if (cue) {
      cue.x = clampedX;
      cue.y = R;
      cue.z = clampedZ;
      cue.active = true;
      cue.pocketed = false;
    }
  }

  private confirmBallInHand(): void {
    if (!this.cuePlacementValid) return;
    placeCueBall(this.world.balls, this.cuePlacementX, this.cuePlacementZ, this.world.spec);
    this.lounge.setBallInHandIndicator(false, 0, 0, true);
    this.phase = 'AIMING';
    this.autoAimAtNearestLegalTarget();
    this.cameraRig.setMode('aim', this.world.spec, this.world.getCueBall(), this.controller.state.yaw);
  }

  private autoAimAtNearestLegalTarget(): void {
    const cue = this.world.getCueBall();
    if (!cue || !cue.active) return;
    const legalIds = new Set(this.engine.getLegalTargetIds(this.world.balls));
    let bestDist = Infinity;
    let bestYaw = this.controller.state.yaw;

    for (const b of this.world.balls) {
      if (!b.active || b.pocketed || !legalIds.has(b.id)) continue;
      const d = Math.hypot(b.x - cue.x, b.z - cue.z);
      if (d < bestDist) {
        bestDist = d;
        bestYaw = Math.atan2(b.z - cue.z, b.x - cue.x);
      }
    }
    this.controller.state.yaw = bestYaw;
  }

  private executeStrike(
    speed: number,
    yaw: number,
    elevationDeg: number,
    tipX: number,
    tipY: number
  ): void {
    if (this.phase !== 'AIMING' && this.phase !== 'STROKE' && this.phase !== 'AI_THINKING') return;

    // Auto-resolve called pocket / snooker color / free ball if not manually overridden
    const hud = this.engine.getHudState(this.world.balls);
    if (hud.needsPocketCall && this.manualPocketCall === null && this.predictedPocketCall !== null) {
      this.engine.setCalledPocket(this.predictedPocketCall);
    }
    if (hud.isFreeBall && this.predictedFirstBallId !== null) {
      this.engine.setFreeBallTarget(this.predictedFirstBallId);
    }
    const cue = this.world.getCueBall();
    let physicalElev = elevationDeg;
    if (cue) {
      const clearance = computeMinCueElevationDeg({
        cueBall: cue,
        yaw,
        tipX,
        tipY,
        pullback: this.controller.state.pullbackMeters,
        balls: this.world.balls,
        spec: this.world.spec,
      });
      physicalElev = Math.max(elevationDeg, clearance.minElevationDeg);
    }
    const strikeBallX = cue?.x ?? 0;
    const strikeBallY = cue?.y ?? this.world.spec.ballRadius;
    const strikeBallZ = cue?.z ?? 0;

    const ok = this.world.applyCueStrike(0, {
      yaw,
      elevationDeg: physicalElev,
      speed,
      tipX,
      tipY,
      enforceDoubleHit: this.settings.enforceDoubleHit,
    });
    if (!ok) return;

    this.cueFollowThrough = {
      elapsed: 0,
      duration: 0.28,
      ballX: strikeBallX,
      ballY: strikeBallY,
      ballZ: strikeBallZ,
      yaw,
      elev: physicalElev,
      tipX,
      tipY,
      maxFollowMeters: Math.min(0.16, 0.04 + speed * 0.014),
    };

    this.sound.playImpacts(this.world.getShotEvents().impacts, this.world.spec.halfL);
    this.phase = 'SIMULATING';
    this.simTimeElapsed = 0;
    this.physicsAccum = 0;
    this.isBreakShotFlag = false;
    this.aimAssist.setVisible(false);
    this.cameraRig.holdCurrentStanceAfterStrike();
  }
  private finishShotSimulation(): void {
    const events = this.world.getShotEvents();
    this.stats.potsTotal += events.pottedBalls.length;

    const hudBefore = this.engine.getHudState(this.world.balls);
    const decision = this.engine.evaluateShot(
      events,
      this.world.balls,
      this.manualPocketCall ?? this.predictedPocketCall,
      hudBefore.isFreeBall ? this.predictedFirstBallId : undefined
    );

    this.manualPocketCall = null;
    this.predictedPocketCall = null;

    // Update highest Snooker break stat
    const hudAfter = this.engine.getHudState(this.world.balls);
    if (this.settings.mode === 'snooker') {
      const p0High = hudAfter.players[0].highestBreak ?? 0;
      if (p0High > this.stats.highestSnookerBreak) {
        this.stats.highestSnookerBreak = p0High;
      }
    }
    this.saveStats();

    this.applyTurnDecision(decision);
  }

  private applyTurnDecision(decision: TurnDecision): void {
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    this.controller.resetSpinAndElevation();
    if (
      this.settings.strokeMode === 'charge_bar' &&
      !this.isBreakShotFlag &&
      this.controller.state.powerLimit > 0.78
    ) {
      this.controller.setPowerLimit(DEFAULT_NORMAL_POWER);
    }
    if (decision.frameOver) {
      this.phase = 'FRAME_OVER';
      this.controller.releaseLock();
      this.stats.framesPlayed += 1;
      if (decision.winner === 0) {
        this.stats.framesWon += 1;
        this.stats.winsByMode[this.settings.mode] += 1;
      }
      this.saveStats();

      const hud = this.engine.getHudState(this.world.balls);
      const isZh = this.settings.language === 'zh';
      const p2Label =
        this.settings.opponentType === 'ai'
          ? AI_LABELS[this.settings.aiDifficulty][this.settings.language]
          : isZh
            ? '玩家 2'
            : 'Player 2';
      const winnerLabel =
        decision.winner === 0
          ? isZh
            ? '玩家 1 获胜！'
            : 'Player 1 Wins!'
          : `${p2Label} ${isZh ? '获胜' : 'Wins!'}`;

      this.modal.showFrameOver({
        winnerLabel,
        reason: (isZh ? decision.winReasonZh : decision.winReasonEn) ?? '',
        scoreLine: `${hud.players[0].framesWon} : ${hud.players[1].framesWon}`,
        language: this.settings.language,
      });
      this.syncHudNow();
      return;
    }

    if (decision.pendingDecision) {
      if (this.settings.opponentType === 'ai' && decision.pendingDecision.forPlayer === 1) {
        const aiChoice = this.ai.chooseDecision(decision.pendingDecision);
        this.resolveDecision(aiChoice);
        return;
      }
      this.phase = 'DECISION';
      this.controller.releaseLock();
      this.modal.showDecision(decision.pendingDecision, this.settings.language);
      this.syncHudNow();
      return;
    }

    this.enterTurn(decision.ballInHand);
  }

  private resolveDecision(choiceId: string): void {
    const next = this.engine.applyChoice(choiceId, this.world.balls);
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    if (choiceId === 'rebreak' || choiceId === 'break_myself') {
      this.isBreakShotFlag = true;
    }
    this.enterTurn(next.ballInHand);
  }

  private handleConcede(): void {
    if (this.phase !== 'AIMING' && this.phase !== 'BALL_IN_HAND') return;
    const dec = this.engine.concedeFrame(this.world.balls);
    this.applyTurnDecision(dec);
  }

  private enterTurn(ballInHand: 'none' | 'behind_head_string' | 'd_zone' | 'anywhere'): void {
    if (this.isAITurn()) {
      this.controller.cancelStroke();
      if (ballInHand !== 'none') {
        const spot = this.ai.chooseCuePlacement(
          this.world.balls,
          this.world.spec,
          ballInHand,
          this.engine.getLegalTargetIds(this.world.balls)
        );
        placeCueBall(this.world.balls, spot.x, spot.z, this.world.spec);
      }
      this.phase = 'AI_THINKING';
      this.ai.beginTurn(
        this.world,
        this.settings.mode,
        this.settings.aiDifficulty,
        this.engine.getLegalTargetIds(this.world.balls),
        this.isBreakShotFlag,
        this.controller.state.yaw
      );
      this.cameraRig.holdCurrentStanceAfterStrike();
      this.syncHudNow();
      return;
    }
    // Human turn
    if (ballInHand !== 'none') {
      this.phase = 'BALL_IN_HAND';
      this.controller.releaseLock();
      const cue = this.world.getCueBall();
      this.cuePlacementX = cue?.x ?? this.world.spec.headStringX - 0.12;
      this.cuePlacementZ = cue?.z ?? 0;
      this.cuePlacementValid = this.engine.isCuePlacementValid(
        this.cuePlacementX,
        this.cuePlacementZ,
        this.world.balls
      );
      this.cameraRig.setMode('overhead', this.world.spec, cue, this.controller.state.yaw);
    } else {
      this.phase = 'AIMING';
      this.autoAimAtNearestLegalTarget();
      this.cameraRig.setMode('aim', this.world.spec, this.world.getCueBall(), this.controller.state.yaw);
    }
    this.syncHudNow();
  }

  private syncHudNow(): void {
    const hud = this.engine.getHudState(this.world.balls);
    const aiLabel = AI_LABELS[this.settings.aiDifficulty];
    const showAim = this.phase === 'AIMING' || this.phase === 'STROKE';
    const closeState = showAim
      ? evaluateCloseBallState(
          this.world.balls,
          0,
          this.controller.state.yaw,
          Math.max(this.controller.state.elevationDeg, this.controller.state.effectiveElevationDeg),
          this.world.spec
        )
      : null;
    this.hud.update(hud, this.settings, this.controller.state, aiLabel.zh, aiLabel.en, {
      balls: this.world.balls,
      phase: this.phase,
      isBreakShot: this.isBreakShotFlag,
      aimedBallId: showAim ? this.predictedFirstBallId : null,
      predictedPocketIndex: showAim ? this.predictedPocketCall : null,
      isAITurn: this.isAITurn(),
      doubleHitMinElevDeg: closeState?.doubleHitHazard?.minSafeElevDeg ?? null,
      touchingBallIds: closeState?.touchingBallIds ?? [],
    });
  }

  private startLoop(): void {
    this.lastRafMs = performance.now();
    const tick = (nowMs: number): void => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (nowMs - this.lastRafMs) / 1000;
      this.lastRafMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.updateFrame(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private updateFrame(dt: number): void {
    this.controller.updateCameraZoomKeys(dt);
    if (this.phase === 'AIMING' || this.phase === 'STROKE') {
      this.controller.update(dt);
    }
    if (this.phase === 'AI_THINKING') {
      const anim = this.ai.update(dt, this.settings.aiDifficulty);
      this.controller.state.yaw = anim.yaw;
      this.controller.state.elevationDeg = anim.elevationDeg;
      this.controller.state.tipX = anim.tipX;
      this.controller.state.tipY = anim.tipY;
      this.controller.state.pullbackMeters = anim.pullback;

      if (anim.targetPocketIndex !== null) {
        this.manualPocketCall = anim.targetPocketIndex;
        this.engine.setCalledPocket(anim.targetPocketIndex);
      }
      if (anim.nominatedColorNumber !== null) {
        this.engine.setNominatedColor(anim.nominatedColorNumber);
      }

      if (anim.readyToStrike && anim.finalStrike) {
        const s = anim.finalStrike;
        this.executeStrike(s.speed, s.yaw, s.elevationDeg, s.tipX, s.tipY);
      }
    }

    if (this.phase === 'SIMULATING') {
      this.physicsAccum += dt;
      this.simTimeElapsed += dt;
      const impacts: ImpactEvent[] = [];
      let steps = 0;
      while (this.physicsAccum >= FIXED_DT && steps < 16) {
        impacts.push(...this.world.step(FIXED_DT));
        this.physicsAccum -= FIXED_DT;
        steps++;
      }
      if (impacts.length > 0) {
        this.sound.playImpacts(impacts, this.world.spec.halfL);
      }
      this.sound.updateRollingSound(this.world.balls);

      if ((this.simTimeElapsed > 0.12 && this.world.isAtRest()) || this.simTimeElapsed > 18) {
        this.sound.stopRollingSound();
        this.finishShotSimulation();
      }
    } else {
      this.sound.stopRollingSound();
    }

    // Sync 3D scene visuals
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    const cue = this.world.getCueBall();
    const showAimCue =
      (this.phase === 'AIMING' || this.phase === 'STROKE' || this.phase === 'AI_THINKING') &&
      Boolean(cue && cue.active && !cue.pocketed);

    let effectiveElev = this.controller.state.elevationDeg;
    if (cue && showAimCue) {
      const clearance = computeMinCueElevationDeg({
        cueBall: cue,
        yaw: this.controller.state.yaw,
        tipX: this.controller.state.tipX,
        tipY: this.controller.state.tipY,
        pullback: this.controller.state.pullbackMeters,
        balls: this.world.balls,
        spec: this.world.spec,
      });
      effectiveElev = Math.max(this.controller.state.elevationDeg, clearance.minElevationDeg);
      this.controller.state.effectiveElevationDeg = effectiveElev;
      this.controller.state.elevationBlockedBy = clearance.blockedBy;
    } else {
      this.controller.state.effectiveElevationDeg = this.controller.state.elevationDeg;
      this.controller.state.elevationBlockedBy = 'none';
    }

    if (this.phase === 'SIMULATING' && this.cueFollowThrough) {
      this.cueFollowThrough.elapsed += dt;
      const ft = this.cueFollowThrough;
      if (ft.elapsed >= ft.duration) {
        this.cueFollowThrough = null;
        this.lounge.cueStick.updatePose({
          visible: false,
          ballX: ft.ballX,
          ballY: ft.ballY,
          ballZ: ft.ballZ,
          ballRadius: this.world.spec.ballRadius,
          yaw: ft.yaw,
          elevationDeg: ft.elev,
          tipX: ft.tipX,
          tipY: ft.tipY,
          pullback: 0,
        });
      } else {
        // Smooth physical forward follow-through past struck cue-ball position
        const t = ft.elapsed / ft.duration;
        const drive = t < 0.35 ? 1 - Math.pow(1 - t / 0.35, 3) : 1 - ((t - 0.35) / 0.65) * 0.25;
        this.lounge.cueStick.updatePose({
          visible: true,
          ballX: ft.ballX,
          ballY: ft.ballY,
          ballZ: ft.ballZ,
          ballRadius: this.world.spec.ballRadius,
          yaw: ft.yaw,
          elevationDeg: ft.elev,
          tipX: ft.tipX,
          tipY: ft.tipY,
          pullback: -ft.maxFollowMeters * drive,
        });
      }
    } else if (cue) {
      this.lounge.cueStick.updatePose({
        visible: showAimCue,
        ballX: cue.x,
        ballY: cue.y,
        ballZ: cue.z,
        ballRadius: this.world.spec.ballRadius,
        yaw: this.controller.state.yaw,
        elevationDeg: effectiveElev,
        tipX: this.controller.state.tipX,
        tipY: this.controller.state.tipY,
        pullback: this.controller.state.pullbackMeters,
      });
    }

    // Aim assist overlay & target highlights
    const hud = this.engine.getHudState(this.world.balls);
    const legalTargetSet = new Set<number>(hud.legalTargetIds);
    const showAim = this.phase === 'AIMING' || this.phase === 'STROKE';
    if (showAim) {
      const activePower =
        this.controller.state.isCharging || this.controller.state.isStroking
          ? Math.max(0.2, this.controller.state.chargeRatio)
          : this.controller.state.powerLimit;
      const info = this.aimAssist.update(
        this.world,
        {
          yaw: this.controller.state.yaw,
          elevationDeg: effectiveElev,
          speed: powerNormToSpeed(activePower),
          tipX: this.controller.state.tipX,
          tipY: this.controller.state.tipY,
        },
        this.settings.aimAssist,
        true,
        legalTargetSet
      );
      this.predictedFirstBallId = info.firstContactBallId;
      this.predictedPocketCall = info.predictedPocketIndex;
    } else {
      this.aimAssist.setVisible(false);
    }

    // 3D cloth target halo rings for legal balls (plus warning ring if aiming at illegal ball)
    const showTargetRings =
      !this.isAITurn() &&
      !hud.frameOver &&
      (this.phase === 'AIMING' || this.phase === 'STROKE' || this.phase === 'BALL_IN_HAND');
    this.lounge.setTargetHighlights(
      this.world.balls,
      hud.legalTargetIds,
      showAim ? this.predictedFirstBallId : null,
      this.isBreakShotFlag,
      showTargetRings,
      performance.now() * 0.001
    );

    // Ball-in-hand & pocket call markers
    this.lounge.setBallInHandIndicator(
      this.phase === 'BALL_IN_HAND',
      this.cuePlacementX,
      this.cuePlacementZ,
      this.cuePlacementValid
    );

    this.lounge.setPocketCallMarkers(
      hud.needsPocketCall && showAim,
      this.manualPocketCall ?? this.predictedPocketCall
    );

    this.cameraRig.update(dt, this.lounge.camera, this.world.spec, cue, this.controller.state.yaw);
    this.lounge.render();

    // Sync lightweight HUD updates
    const aiLabel = AI_LABELS[this.settings.aiDifficulty];
    const closeState = showAim
      ? evaluateCloseBallState(
          this.world.balls,
          0,
          this.controller.state.yaw,
          effectiveElev,
          this.world.spec
        )
      : null;
    this.hud.update(hud, this.settings, this.controller.state, aiLabel.zh, aiLabel.en, {
      balls: this.world.balls,
      phase: this.phase,
      isBreakShot: this.isBreakShotFlag,
      aimedBallId: showAim ? this.predictedFirstBallId : null,
      predictedPocketIndex: showAim ? this.predictedPocketCall : null,
      isAITurn: this.isAITurn(),
      doubleHitMinElevDeg: closeState?.doubleHitHazard?.minSafeElevDeg ?? null,
      touchingBallIds: closeState?.touchingBallIds ?? [],
    });
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
  }
}
