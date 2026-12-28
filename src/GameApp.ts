import type {
  AIDifficulty,
  AimAssistLevel,
  BallState,
  CameraMode,
  CueModelId,
  CueSlot,
  CueStrike,
  CueType,
  GameMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  ImpactEvent,
  PlayerStats,
  ReplayCameraMode,
  SessionKind,
  ShotEvents,
  TableSpec,
  TurnDecision,
  VenueId,
} from './types/game';
import { createBallState, evaluateCloseBallState, FIXED_DT, PhysicsWorld } from './physics/PhysicsWorld';
import { resolveTableSpec } from './physics/tableSpecs';
import {
  applyChalkWear,
  clampAimAssistForPreset,
  computeEffectiveSafeTipRadius,
  DEFAULT_EQUIPPED_CUES,
  getLegalCuesForMode,
  resolveActiveCueModelId,
  sanitizeEquippedCues,
  type StrokeStraightnessResult,
} from './physics/cueKit';
import { DEFAULT_VENUE_ID, sanitizeVenueId } from './render/venueCatalog';
import { computeMinCueElevationDeg } from './physics/cueClearance';
import { AI_PERSONAS } from './ai/aiPersonas';
import {
  CAREER_TOUR_STOPS,
  CareerTourManager,
  createRaceMatch,
  recordRaceFrameWin,
  ShotClockController,
  type RaceMatchState,
} from './match/careerTour';
import {
  createDefaultStats,
  createLiveMatchMetrics,
  evaluateMilestones,
  getPotAccuracyPct,
  isHardcoreRealism,
  type LiveMatchMetrics,
} from './match/MatchStats';
import {
  CORE_DRILLS,
  evaluateDrillShot,
  getDrillById,
  startDrillRun,
  type DrillDefinition,
  type DrillLayout,
  type DrillRunState,
} from './practice/drills';
import { PracticeManager, type SavedTableSetup } from './practice/PracticeManager';
import { Chinese8BallEngine } from './rules/Chinese8BallEngine';
import { NineBallEngine } from './rules/NineBallEngine';
import { SnookerEngine } from './rules/SnookerEngine';
import { placeCueBall, type RuleEngine } from './rules/RuleEngine';
import { AIPlayer } from './ai/AIPlayer';
import { LoungeScene } from './render/LoungeScene';
import type { BurnishSkidSegment } from './render/ProceduralTextures';
import { getShaftVibrationProfile } from './render/CueStickMesh';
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
import { MenuModal, type MenuTab } from './ui/MenuModal';

const LEGACY_V1_SETTINGS_KEY = 'leaffish_pool_settings_v1';
const LEGACY_V2_SETTINGS_KEY = 'leaffish_settings_v2';
export const SETTINGS_KEY = 'leaffish_settings_v3';
const LEGACY_STATS_KEY = 'leaffish_pool_stats_v1';
const STATS_KEY = 'leaffish_stats_v2';

export function migrateAndNormalizeSettings(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined
): GameSettings {
  const inferNapFromPreset = (preset: unknown): GameSettings['snookerNapMode'] => {
    if (preset === 'vp4_hardcore') return 'tournament';
    if (preset === 'pro_sim' || preset === 'custom') return 'standard';
    return 'off';
  };

  const normalize = (parsed: Record<string, unknown>, fromLegacy: boolean): GameSettings => {
    const merged = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      venueId: sanitizeVenueId(parsed.venueId),
      equippedCues: sanitizeEquippedCues(
        parsed.equippedCues as Partial<Record<'poolPlay' | 'snookerPlay' | 'breakCue' | 'jumpCue', unknown>> | undefined
      ),
    } as GameSettings;
    if (fromLegacy) {
      merged.ambienceEnabled = true;
      merged.roomPresenceEnabled = true;
      merged.cameraPresenceEnabled = true;
      merged.snookerNapMode =
        parsed.snookerNapMode === 'off' ||
        parsed.snookerNapMode === 'standard' ||
        parsed.snookerNapMode === 'tournament'
          ? parsed.snookerNapMode
          : inferNapFromPreset(parsed.realismPreset);
    } else if (
      merged.snookerNapMode !== 'off' &&
      merged.snookerNapMode !== 'standard' &&
      merged.snookerNapMode !== 'tournament'
    ) {
      merged.snookerNapMode = inferNapFromPreset(merged.realismPreset);
    }
    return merged;
  };

  try {
    if (storage) {
      const rawV3 = storage.getItem(SETTINGS_KEY);
      if (rawV3) return normalize(JSON.parse(rawV3) as Record<string, unknown>, false);

      const rawLegacy =
        storage.getItem(LEGACY_V2_SETTINGS_KEY) ?? storage.getItem(LEGACY_V1_SETTINGS_KEY);
      if (rawLegacy) {
        const migrated = normalize(JSON.parse(rawLegacy) as Record<string, unknown>, true);
        storage.setItem(SETTINGS_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SETTINGS, equippedCues: { ...DEFAULT_EQUIPPED_CUES } };
}

const DEFAULT_SETTINGS: GameSettings = {
  mode: 'chinese8',
  opponentType: 'ai',
  aiDifficulty: 'club',
  aiPace: 'normal',
  raceTo: 1,
  breakFormat: 'alternate',
  shotClockEnabled: false,
  feltTheme: 'tournament_green',
  venueId: DEFAULT_VENUE_ID,
  equippedCues: { ...DEFAULT_EQUIPPED_CUES },
  tableCondition: 'tournament',
  clothSpeedOverride: null,
  pocketTightnessOverride: null,
  realismPreset: 'club',
  strokeStraightness: 'off',
  chalkWearMode: 'auto',
  showTargetHalos: true,
  enforceDoubleHit: false,
  strokeMode: 'vp4_stroke',
  snookerNapMode: 'off',
  aimAssist: 'full',
  sensitivity: 1.0,
  soundEnabled: true,
  ambienceEnabled: true,
  roomPresenceEnabled: true,
  cameraPresenceEnabled: true,
  language: 'zh',
};
const DEFAULT_STATS: PlayerStats = createDefaultStats();

const AI_LABELS: Record<AIDifficulty, { zh: string; en: string }> = {
  novice: { zh: AI_PERSONAS.novice.nameZh, en: AI_PERSONAS.novice.nameEn },
  club: { zh: AI_PERSONAS.club.nameZh, en: AI_PERSONAS.club.nameEn },
  pro: { zh: AI_PERSONAS.pro.nameZh, en: AI_PERSONAS.pro.nameEn },
  master: { zh: AI_PERSONAS.master.nameZh, en: AI_PERSONAS.master.nameEn },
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

  private phase: GamePhase = 'LOBBY';
  private phaseBeforeMenu: GamePhase = 'AIMING';
  private hasActiveSession = false;
  private cameThroughLobby = false;
  private activeVenueOverride: VenueId | null = null;
  private cueRackOrigin: 'lobby' | 'menu' | null = null;
  private cameraBeforeLobby: { mode: CameraMode; aimYaw: number } = { mode: 'aim', aimYaw: 0 };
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
    flexAmpM: number;
    flexFreqHz: number;
    flexDecay: number;
  } | null = null;
  /** Remaining post-shot settle beat (s); < 0 when inactive */
  private settleRemainingSec = -1;
  private lastTintedChalk = -1;
  private pendingBurnishOrigin: { x: number; z: number; chalkIntensity: number } | null = null;
  private pendingBurnishSkids: BurnishSkidSegment[] = [];
  private prevBallBurnishPos = new Map<number, { x: number; z: number }>();

  // M2 Cue Kit, Chalk Wear, Stroke Straightness Telemetry, Sighting & Deterministic Replay
  private activeCue: CueType = 'play_cue';
  private chalkLevel = 1.0;
  private straightnessToast: { textZh: string; textEn: string; warn: boolean; untilMs: number } | null = null;
  private sightBallId: number | null = null;
  private sightPocketIndex = 2;
  private sightingWasAlreadyActiveOnDown = false;
  private lastShotRecord: {
    initialBalls: BallState[];
    strike: CueStrike;
    targetPocketIndex: number;
    spec: TableSpec;
  } | null = null;
  private liveBallsBackup: BallState[] | null = null;
  private replayWorld: PhysicsWorld | null = null;
  private readonly replayRates = [0.125, 0.25, 0.5, 1.0];
  private replayRateIdx = 1; // 0.25x default
  private replayPaused = false;
  private replayCamMode: ReplayCameraMode = 'replay_pocket';
  private replayAccum = 0;
  private replayElapsed = 0;

  // M3 Practice Sandbox, L Ball Editor, 10-step U Undo & 9 Drills
  private sessionKind: SessionKind = 'match';
  private readonly practiceManager = new PracticeManager();
  private activeDrill: DrillDefinition | null = null;
  private drillRun: DrillRunState | null = null;
  private draggingBallId: number | null = null;

  // M4 Race-to-N Matches, 4-Stop Career Tour, 45s Shot Clock, Live Stats & Milestones
  private readonly careerTour = new CareerTourManager();
  private raceMatch: RaceMatchState = createRaceMatch(1, 'alternate');
  private readonly shotClock = new ShotClockController();
  private liveMetrics: LiveMatchMetrics = createLiveMatchMetrics();
  private milestoneToast: { icon: string; titleZh: string; titleEn: string; untilMs: number } | null = null;

  private physicsAccum = 0;
  private lastRafMs = 0;
  private simTimeElapsed = 0;
  private rafId = 0;

  constructor(canvasContainer: HTMLElement, hudRoot: HTMLElement, modalRoot: HTMLElement) {
    this.settings = this.loadSettings();
    this.stats = this.loadStats();
    this.sound.setEnabled(this.settings.soundEnabled);
    this.sound.setAmbienceEnabled(this.settings.ambienceEnabled);
    this.sound.setVenue(this.settings.venueId);
    this.raceMatch = createRaceMatch(this.settings.raceTo, this.settings.breakFormat);

    this.lounge = new LoungeScene(canvasContainer);
    this.lounge.setVenue(this.settings.venueId);
    this.lounge.scene.add(this.aimAssist.group);

    this.hud = new HudOverlay(hudRoot, {
      onOpenLobby: () => this.openLobby(),
      onOpenMenu: () => this.openMenu('match'),
      onOpenSetupsModal: () => this.openSetupsModal(),
      onOpenDrillsModal: () => this.openMenu('drills'),
      onToggleRulesHelp: () => this.hud.toggleRulesDrawer(),
      onToggleStrokeMode: () => this.toggleStrokeMode(),
      onCycleAimAssist: () => this.cycleAimAssist(),
      onCycleCueKit: () => this.cycleCueKit(),
      onChalkCue: () => this.chalkCue(),
      onToggleReplay: () => this.toggleReplay(),
      onReplayPauseToggle: () => {
        if (this.phase === 'REPLAYING') this.replayPaused = !this.replayPaused;
      },
      onReplayRateStep: (delta) => this.stepReplayRate(delta),
      onReplayCameraSelect: (cam) => this.selectReplayCamera(cam),
      onUndoShot: () => this.undoPracticeShot(),
      onToggleLayoutEdit: () => this.toggleLayoutEdit(),
      onResetPracticeOrDrill: () => this.resetPracticeOrDrill(),
      onBrushCloth: () => this.lounge.resetClothBurnish(),
      onUseShotClockExtension: () => {
        if (this.shotClock.useExtension()) {
          this.sound.playClockTick(false);
          this.syncHudNow();
        }
      },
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
      onApplySettings: (next, restart) => {
        if (restart) {
          this.activeVenueOverride = null;
          this.hasActiveSession = true;
          this.cameThroughLobby = false;
          this.hud.setVisible(true);
          this.sessionKind = 'match';
          this.activeDrill = null;
          this.drillRun = null;
          this.engine = this.createEngineForMode(next.mode);
          this.raceMatch = createRaceMatch(next.raceTo, next.breakFormat, null, 0);
          this.liveMetrics = createLiveMatchMetrics();
        }
        this.applySettings(next, restart);
      },
      onStartQuickMatch: (next) => this.startQuickMatch(next),
      onPreviewLobbyMode: (mode, language) => {
        if (this.settings.language !== language) {
          this.settings.language = language;
          this.saveSettings();
        }
        this.previewLobbyMode(mode);
      },
      onSelectVenue: (venueId) => this.selectVenue(venueId),
      onEquipCueModel: (slot, modelId) => this.equipCueModel(slot, modelId),
      onOpenCueRack: (origin, draft) => {
        if (draft) {
          if (!this.hasActiveSession) {
            this.settings = { ...this.settings, ...draft, equippedCues: sanitizeEquippedCues(draft.equippedCues) };
            this.saveSettings();
          } else if (draft.language !== this.settings.language) {
            this.settings.language = draft.language;
            this.saveSettings();
          }
        }
        this.openCueRack(origin);
      },
      onCloseCueRack: (origin) => this.closeCueRack(origin),
      onPreviewCueStrike: (timbre) => this.sound.previewCueStrike(timbre),
      onOpenLobby: () => this.openLobby(),
      onOpenMenuTab: (tab, draft) => {
        if (!this.hasActiveSession) {
          this.settings = { ...this.settings, ...draft, equippedCues: sanitizeEquippedCues(draft.equippedCues) };
          this.sound.setEnabled(this.settings.soundEnabled);
          this.sound.setAmbienceEnabled(this.settings.ambienceEnabled);
          this.saveSettings();
        } else if (draft.language !== this.settings.language) {
          this.settings.language = draft.language;
          this.saveSettings();
        }
        this.openMenu(tab);
      },
      onResumeLobby: () => this.resumeFromLobby(),
      onStartCareerStop: (stopId, next) => this.startCareerStop(stopId, next),
      onStartPractice: (next) => this.startPractice(next),
      onStartDrill: (drillId, next) => this.startDrill(drillId, next),
      onSaveSetup: (name) => {
        this.practiceManager.saveCurrentSetup({
          name,
          mode: this.settings.mode,
          tableCondition: this.settings.tableCondition,
          aimYaw: this.controller.state.yaw,
          balls: this.world.balls,
        });
        this.modal.showSetupsModal(this.practiceManager.getSavedSetups(), this.settings.language);
      },
      onLoadSetup: (setupId) => {
        const found = this.practiceManager.getSavedSetups().find((s) => s.id === setupId);
        if (found) this.loadSavedSetup(found);
      },
      onDeleteSetup: (setupId) => {
        this.practiceManager.deleteSetup(setupId);
        this.modal.showSetupsModal(this.practiceManager.getSavedSetups(), this.settings.language);
      },
      onImportSetupJson: (json) => {
        const imported = this.practiceManager.importSetupJson(json);
        if (!imported) return false;
        this.loadSavedSetup(imported);
        return true;
      },
      onExportSetupJson: (setupId) => {
        const found = this.practiceManager.getSavedSetups().find((s) => s.id === setupId);
        return found ? this.practiceManager.exportSetupJson(found) : '';
      },
      onResume: () => this.resumeFromMenu(),
      onSelectDecision: (choiceId) => this.resolveDecision(choiceId),
      onNextFrame: () => this.handleNextFrameOrMatch(),
      onRestartDrill: () => this.resetPracticeOrDrill(),
    });

    this.controller = new CueController(this.lounge.renderer.domElement, {
      canInteract: () => this.canHumanInteract(),
      canLookAround: () =>
        this.phase !== 'LOBBY' &&
        this.phase !== 'MENU' &&
        this.phase !== 'DECISION' &&
        this.phase !== 'FRAME_OVER' &&
        this.phase !== 'BALL_IN_HAND' &&
        this.phase !== 'LAYOUT_EDIT',
      canZoom: () =>
        this.phase !== 'LOBBY' &&
        this.phase !== 'MENU' &&
        this.phase !== 'DECISION' &&
        this.phase !== 'FRAME_OVER',
      isBallInHand: () => this.phase === 'BALL_IN_HAND',
      isLayoutEditing: () => this.phase === 'LAYOUT_EDIT',
      isAimCameraActive: () => this.cameraRig.mode === 'aim',
      isReplaying: () => this.phase === 'REPLAYING',
      getStrokeMode: () => this.settings.strokeMode,
      getStrokeStraightnessMode: () => this.settings.strokeStraightness,
      getSensitivity: () => this.settings.sensitivity,
      onUnlockAudio: () => this.sound.unlock(),
      onAimPitchDelta: (d) => this.cameraRig.adjustAimPitch(d),
      onWalkOrbitDelta: (dy, dp) => this.cameraRig.adjustWalkOrbit(dy, dp),
      onFreeLookDelta: (dy, dp) => this.cameraRig.adjustFirstPersonLook(dy, dp),
      onZoomDelta: (d) => this.cameraRig.adjustZoom(d, this.world.spec),
      onCameraShortcut: (key, toggle) => this.handleCameraKey(key, toggle),
      onSightingDown: () => this.handleSightingDown(),
      onSightingUp: (wasHold) => this.handleSightingUp(wasHold),
      onSightingCyclePocket: () => this.handleSightingCyclePocket(),
      onSightingCycleBall: () => this.handleSightingCycleBall(),
      onToggleReplay: () => this.toggleReplay(),
      onReplayPauseToggle: () => {
        if (this.phase === 'REPLAYING') this.replayPaused = !this.replayPaused;
      },
      onReplayRateStep: (delta) => this.stepReplayRate(delta),
      onReplayCameraSelect: (cam) => this.selectReplayCamera(cam),
      onCycleCueKit: () => this.cycleCueKit(),
      onChalkCue: () => this.chalkCue(),
      onToggleAimAssist: () => this.cycleAimAssist(),
      onToggleStrokeMode: () => this.toggleStrokeMode(),
      onUseShotClockExtension: () => {
        if (this.shotClock.useExtension()) {
          this.sound.playClockTick(false);
          this.syncHudNow();
        }
      },
      onToggleMenu: () => {
        if (this.cueRackOrigin !== null) {
          this.closeCueRack(this.cueRackOrigin);
          return;
        }
        if (this.phase === 'LOBBY') {
          if (this.hasActiveSession) this.resumeFromLobby();
        } else if (this.phase === 'MENU') {
          if (this.hasActiveSession) this.resumeFromMenu();
          else this.openLobby();
        } else if (this.phase !== 'DECISION' && this.phase !== 'FRAME_OVER') {
          this.openMenu('match');
        }
      },
      onToggleRulesHelp: () => this.hud.toggleRulesDrawer(),
      onNominateSnookerColor: (num) => this.engine.setNominatedColor(num),
      onStrike: (speed, yaw, elev, tipX, tipY, straightness) => {
        this.executeStrike(speed, yaw, elev, tipX, tipY, straightness);
      },
      onBallInHandMove: (ndcX, ndcY) => this.handleBallInHandMove(ndcX, ndcY),
      onBallInHandConfirm: () => this.confirmBallInHand(),
      onLayoutMouseDown: (ndcX, ndcY, btn) => this.handleLayoutMouseDown(ndcX, ndcY, btn),
      onLayoutMouseMove: (ndcX, ndcY) => this.handleLayoutMouseMove(ndcX, ndcY),
      onLayoutMouseUp: () => {
        this.draggingBallId = null;
      },
      onToggleLayoutEdit: () => this.toggleLayoutEdit(),
      onUndoShot: () => this.undoPracticeShot(),
      onCanvasClick: (ndcX, ndcY) => this.handleCanvasClick(ndcX, ndcY),
      onSkipSettle: () => this.skipSettleBeat(),
    });
    this.lounge.scene.add(this.lounge.cueStick.chalkMistMesh);
    this.sound.setRoomPresenceEnabled(this.settings.roomPresenceEnabled);
    this.lounge.setRoomPresenceEnabled(this.settings.roomPresenceEnabled);
    window.addEventListener('resize', () => {
      this.lounge.resize(window.innerWidth, window.innerHeight);
    });

    this.previewLobbyMode(this.settings.mode);
    this.openLobby();
    this.startLoop();
    // Expose clean test/debug inspection hook on window for automated verification
    (window as unknown as Record<string, unknown>).__leaffishApp = this;
  }

  private loadSettings(): GameSettings {
    return migrateAndNormalizeSettings(
      typeof localStorage !== 'undefined' ? localStorage : null
    );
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
      const rawV2 = localStorage.getItem(STATS_KEY);
      const raw = rawV2 ?? localStorage.getItem(LEGACY_STATS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const merged: PlayerStats = {
          ...DEFAULT_STATS,
          ...parsed,
          winsByMode: { ...DEFAULT_STATS.winsByMode, ...(parsed.winsByMode ?? {}) },
          milestonesUnlocked: Array.isArray(parsed.milestonesUnlocked) ? parsed.milestonesUnlocked : [],
        };
        if (!rawV2) localStorage.setItem(STATS_KEY, JSON.stringify(merged));
        return merged;
      }
    } catch {
      // Ignore storage errors
    }
    return createDefaultStats();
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
    if (mode === 'nineBall') {
      const engine = new NineBallEngine();
      engine.setThreePointBreak(this.settings.tableCondition === 'pro_tight');
      return engine;
    }
    return new SnookerEngine();
  }

  private getActiveTableSpec() {
    return resolveTableSpec(
      this.settings.mode,
      this.settings.tableCondition,
      this.settings.clothSpeedOverride,
      this.settings.pocketTightnessOverride,
      this.settings.snookerNapMode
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
    if (this.phase === 'REPLAYING') this.exitReplay();
    this.hasActiveSession = true;
    this.cameThroughLobby = false;
    this.hud.setVisible(true);
    this.modal.hide();
    this.manualPocketCall = null;
    this.predictedPocketCall = null;
    this.isBreakShotFlag = true;
    this.lastShotRecord = null;
    this.straightnessToast = null;
    this.chalkLevel = 1.0;
    this.liveMetrics.p0CurrentVisitPots = 0;
    this.liveMetrics.p0VisitedOnlyOnBreak = true;
    this.shotClock.resetForNewFrame(this.sessionKind === 'match' && this.settings.shotClockEnabled);
    // Smart auto-break: equip Break Cue on Chinese 8-Ball & 9-Ball breaks; Snooker stays Play Cue
    this.activeCue = this.settings.mode === 'snooker' ? 'play_cue' : 'break_cue';
    this.syncCueStickVisual();
    this.sound.resetPocketCounts();

    const breaker = this.sessionKind === 'match' ? this.raceMatch.currentBreaker : 0;
    const balls = this.engine.startNewFrame(breaker);
    this.world.reset(balls);
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    this.controller.resetSpinAndElevation();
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

    this.controller.state.yaw = 0;
    if (this.sessionKind === 'match') {
      const initialBallInHand = this.engine.getHudState(this.world.balls).ballInHand;
      this.cameraRig.snapToAim(cue, 0, this.world.spec);
      this.enterTurn(initialBallInHand);
    } else {
      this.phase = 'AIMING';
      this.cameraRig.snapToAim(cue, 0, this.world.spec);
      this.syncHudNow();
    }
  }

  public getPublicState(): {
    mode: GameMode;
    venueId: VenueId;
    activeCueModelId: CueModelId;
    sessionKind: SessionKind;
    hasActiveSession: boolean;
    phase: GamePhase;
    strokeMode: GameSettings['strokeMode'];
    aimAssist: AimAssistLevel;
    ballCount: number;
    activePlayer: number;
    hud: HudSnapshot;
  } {
    return {
      mode: this.settings.mode,
      venueId: this.getEffectiveVenueId(),
      activeCueModelId: this.getActiveCueModelId(),
      sessionKind: this.sessionKind,
      hasActiveSession: this.hasActiveSession,
      phase: this.phase,
      strokeMode: this.settings.strokeMode,
      aimAssist: this.settings.aimAssist,
      ballCount: this.world.balls.filter((b) => b.active && !b.pocketed).length,
      activePlayer: this.engine.activePlayer,
      hud: this.engine.getHudState(this.world.balls),
    };
  }

  private getEffectiveVenueId(): VenueId {
    return this.activeVenueOverride ?? this.settings.venueId;
  }

  private getActiveCueModelId(cueType: CueType = this.activeCue): CueModelId {
    return resolveActiveCueModelId(cueType, this.settings.mode, this.settings.equippedCues);
  }

  private syncCueStickVisual(): void {
    this.lounge.cueStick.setCueModel(this.getActiveCueModelId());
  }

  public selectVenue(venueId: VenueId): void {
    const clean = sanitizeVenueId(venueId);
    this.activeVenueOverride = null;
    this.settings.venueId = clean;
    this.saveSettings();
    this.lounge.setVenue(clean);
    this.sound.setVenue(clean);
    if (this.phase !== 'LOBBY') {
      this.syncHudNow();
    }
  }

  public equipCueModel(slot: CueSlot, modelId: CueModelId): void {
    this.settings.equippedCues = sanitizeEquippedCues({
      ...this.settings.equippedCues,
      [slot]: modelId,
    });
    this.saveSettings();
    this.syncCueStickVisual();
    if (this.phase !== 'LOBBY') {
      this.syncHudNow();
    }
  }

  public openCueRack(origin: 'lobby' | 'menu'): void {
    this.cueRackOrigin = origin;
    if (origin === 'menu' && this.phase !== 'MENU' && this.phase !== 'LOBBY') {
      this.phaseBeforeMenu = this.phase;
      this.phase = 'MENU';
    }
    this.controller.releaseLock();
    this.modal.showCueRack({ ...this.settings, venueId: this.getEffectiveVenueId() }, origin);
  }

  public closeCueRack(origin: 'lobby' | 'menu'): void {
    this.cueRackOrigin = null;
    if (origin === 'lobby' || !this.hasActiveSession) {
      this.openLobby(true);
    } else if (this.cameThroughLobby) {
      this.resumeFromLobby();
    } else {
      this.modal.hide();
      this.phase = this.phaseBeforeMenu;
      this.syncHudNow();
    }
  }

  public applySettings(next: GameSettings, restartFrame: boolean): void {
    const modeChanged = next.mode !== this.settings.mode;
    const feltChanged = next.feltTheme !== this.settings.feltTheme;
    const nextVenue = sanitizeVenueId(next.venueId);
    const conditionChanged =
      next.tableCondition !== this.settings.tableCondition ||
      next.clothSpeedOverride !== this.settings.clothSpeedOverride ||
      next.pocketTightnessOverride !== this.settings.pocketTightnessOverride ||
      next.snookerNapMode !== this.settings.snookerNapMode;
    this.settings = {
      ...next,
      venueId: nextVenue,
      equippedCues: sanitizeEquippedCues(next.equippedCues),
    };
    const targetVenue = this.getEffectiveVenueId();
    this.lounge.setVenue(targetVenue);
    this.sound.setVenue(targetVenue);
    this.sound.setEnabled(this.settings.soundEnabled);
    this.sound.setAmbienceEnabled(this.settings.ambienceEnabled);
    this.sound.setRoomPresenceEnabled(this.settings.roomPresenceEnabled);
    this.lounge.setRoomPresenceEnabled(this.settings.roomPresenceEnabled);
    this.shotClock.enabled = this.sessionKind === 'match' && this.settings.shotClockEnabled;
    this.saveSettings();
    this.syncCueStickVisual();
    if (modeChanged) {
      this.initMode(this.settings.mode);
      return;
    }

    if (this.engine instanceof NineBallEngine) {
      this.engine.setThreePointBreak(this.settings.tableCondition === 'pro_tight');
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

  private previewLobbyMode(mode: GameMode): void {
    if (this.hasActiveSession) return;
    this.settings.mode = mode;
    this.saveSettings();
    this.engine = this.createEngineForMode(mode);
    const spec = this.getActiveTableSpec();
    this.world = new PhysicsWorld(spec);
    this.lounge.rebuildTable(spec, this.settings.feltTheme);
    const balls = this.engine.startNewFrame(0);
    this.world.reset(balls);
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    const cue = this.world.getCueBall();
    if (cue) {
      this.lounge.cueStick.updatePose({
        visible: false,
        ballX: cue.x,
        ballY: cue.y,
        ballZ: cue.z,
        ballRadius: spec.ballRadius,
        yaw: 0,
        elevationDeg: 3.5,
        tipX: 0,
        tipY: 0,
        pullback: 0,
      });
    }
    this.cameraRig.walkDistance = spec.mode === 'snooker' ? 3.35 : 2.55;
  }

  public openLobby(force: boolean = false): void {
    if (!force && this.phase === 'LOBBY' && this.modal.isOpen() && this.cueRackOrigin === null) return;
    this.cueRackOrigin = null;
    if (this.phase === 'REPLAYING') this.exitReplay();
    if (this.phase === 'FRAME_OVER') {
      this.hasActiveSession = false;
      if (this.activeVenueOverride !== null) {
        this.activeVenueOverride = null;
        this.lounge.setVenue(this.settings.venueId);
        this.sound.setVenue(this.settings.venueId);
      }
      this.previewLobbyMode(this.settings.mode);
    } else if (this.phase !== 'MENU' && this.phase !== 'LOBBY' && this.hasActiveSession) {
      this.phaseBeforeMenu = this.phase;
      this.cameraBeforeLobby = {
        mode: this.cameraRig.mode,
        aimYaw: this.controller.state.yaw,
      };
    } else if (this.phase === 'MENU' && !this.cameThroughLobby && this.hasActiveSession) {
      this.cameraBeforeLobby = {
        mode: this.cameraRig.mode,
        aimYaw: this.controller.state.yaw,
      };
    }

    this.phase = 'LOBBY';
    this.cameThroughLobby = true;
    this.controller.cancelStroke();
    this.controller.releaseLock();
    this.hud.setVisible(false);
    const prevWalkYaw = this.cameraRig.walkYaw;
    this.cameraRig.setMode('walk', this.world.spec, this.world.getCueBall(), prevWalkYaw);
    this.cameraRig.walkPitchDeg = 28;
    this.cameraRig.walkDistance = this.world.spec.mode === 'snooker' ? 3.35 : 2.55;
    this.modal.showLobby(
      { ...this.settings, venueId: this.getEffectiveVenueId() },
      this.stats,
      this.hasActiveSession,
      {
        drillStars: this.practiceManager.getAllDrillStars(),
        clearedCareerStops: this.careerTour.getProgress().clearedStopIds,
      }
    );
  }

  public resumeFromLobby(): void {
    if (!this.hasActiveSession) return;
    this.modal.hide();
    this.hud.setVisible(true);
    this.cameThroughLobby = false;
    this.phase = this.phaseBeforeMenu;
    if (this.phase === 'LAYOUT_EDIT') {
      this.cameraRig.setMode('overhead', this.world.spec, this.world.getCueBall(), this.cameraBeforeLobby.aimYaw);
    } else if (this.cameraBeforeLobby.mode === 'aim') {
      this.cameraRig.snapToAim(this.world.getCueBall(), this.cameraBeforeLobby.aimYaw, this.world.spec);
    } else {
      this.cameraRig.setMode(
        this.cameraBeforeLobby.mode,
        this.world.spec,
        this.world.getCueBall(),
        this.cameraBeforeLobby.aimYaw
      );
    }
    this.syncHudNow();
  }

  public startQuickMatch(next: GameSettings): void {
    this.cueRackOrigin = null;
    this.activeVenueOverride = null;
    this.hasActiveSession = true;
    this.cameThroughLobby = false;
    this.hud.setVisible(true);
    this.sessionKind = 'match';
    this.activeDrill = null;
    this.drillRun = null;
    this.engine = this.createEngineForMode(next.mode);
    this.raceMatch = createRaceMatch(next.raceTo, next.breakFormat, null, 0);
    this.liveMetrics = createLiveMatchMetrics();
    this.applySettings(next, true);
    this.lounge.resetClothBurnish();
  }

  private openMenu(initialTab: MenuTab = 'match'): void {
    if (this.phase === 'MENU' && this.cueRackOrigin === null) return;
    this.cueRackOrigin = null;
    if (this.phase !== 'LOBBY') {
      this.phaseBeforeMenu = this.phase;
    }
    this.phase = 'MENU';
    this.controller.releaseLock();
    this.modal.showMenu(
      { ...this.settings, venueId: this.getEffectiveVenueId() },
      this.stats,
      this.hasActiveSession,
      {
        initialTab,
        drillStars: this.practiceManager.getAllDrillStars(),
        savedSetups: this.practiceManager.getSavedSetups(),
        clearedCareerStops: this.careerTour.getProgress().clearedStopIds,
      }
    );
  }

  public startCareerStop(stopId: string, baseSettings?: GameSettings): void {
    const stop = CAREER_TOUR_STOPS.find((s) => s.id === stopId);
    if (!stop) return;
    // Preserve player's saved free-play venueId; apply Career venue strictly as session override
    const savedVenue = this.settings.venueId;
    const next: GameSettings = {
      ...(baseSettings ?? this.settings),
      venueId: savedVenue,
      mode: stop.mode,
      opponentType: 'ai',
      aiDifficulty: stop.opponentTier,
      raceTo: stop.raceTo,
      breakFormat: stop.breakFormat,
      tableCondition: stop.tableCondition,
      clothSpeedOverride: null,
      pocketTightnessOverride: null,
      feltTheme: stop.feltTheme,
      shotClockEnabled: stop.shotClock,
    };
    this.cueRackOrigin = null;
    this.activeVenueOverride = stop.venueId;
    this.hasActiveSession = true;
    this.cameThroughLobby = false;
    this.hud.setVisible(true);
    this.sessionKind = 'match';
    this.activeDrill = null;
    this.drillRun = null;
    this.engine = this.createEngineForMode(stop.mode);
    this.raceMatch = createRaceMatch(stop.raceTo, stop.breakFormat, stop.id, 0);
    this.liveMetrics = createLiveMatchMetrics();
    this.applySettings(next, true);
    this.lounge.resetClothBurnish();
  }

  private handleNextFrameOrMatch(): void {
    // Persist Cloth Burnish across frames of the same Race Match; reset only when starting a fresh match
    if (this.raceMatch.matchOver) {
      this.raceMatch = createRaceMatch(
        this.settings.raceTo,
        this.settings.breakFormat,
        this.raceMatch.careerStopId,
        0
      );
      this.liveMetrics = createLiveMatchMetrics();
      this.lounge.resetClothBurnish();
    }
    this.startNewFrame();
  }

  private checkAndShowMilestones(): void {
    const newly = evaluateMilestones({
      stats: this.stats,
      drillStars: this.practiceManager.getAllDrillStars(),
      allTourStopsCleared: this.careerTour.isAllStopsCleared(),
    });
    if (newly.length > 0) {
      this.saveStats();
      const top = newly[0];
      this.milestoneToast = {
        icon: top.icon,
        titleZh: top.titleZh,
        titleEn: top.titleEn,
        untilMs: performance.now() + 4500,
      };
    }
  }

  private handleShotClockTimeout(): void {
    if (this.sessionKind !== 'match' || this.phase !== 'AIMING' || this.isAITurn()) return;
    this.controller.cancelStroke();
    this.sound.playClockTick(true);
    const decision = this.engine.evaluateShot(
      {
        cueHit: false,
        miscue: false,
        firstContactBallId: null,
        pottedBalls: [],
        cushionContactsAfterContact: new Set<number>(),
        allCushionContacts: new Set<number>(),
        cueBallScratched: false,
        jumpedOffTable: [],
        impacts: [],
        duration: 0,
      },
      this.world.balls,
      null
    );
    this.liveMetrics.p0CurrentVisitPots = 0;
    this.liveMetrics.p0VisitedOnlyOnBreak = false;
    this.applyTurnDecision(decision);
  }
  private openSetupsModal(): void {
    if (this.phase === 'MENU' || this.phase === 'LOBBY') return;
    this.phaseBeforeMenu = this.phase;
    this.phase = 'MENU';
    this.controller.releaseLock();
    this.modal.showSetupsModal(this.practiceManager.getSavedSetups(), this.settings.language);
  }

  public startPractice(next?: GameSettings): void {
    this.cueRackOrigin = null;
    this.activeVenueOverride = null;
    if (next && next.mode) {
      this.settings = {
        ...this.settings,
        ...next,
        venueId: sanitizeVenueId(next.venueId),
        equippedCues: sanitizeEquippedCues(next.equippedCues),
      };
      this.sound.setEnabled(this.settings.soundEnabled);
      this.saveSettings();
    }
    this.lounge.setVenue(this.settings.venueId);
    this.sound.setVenue(this.settings.venueId);
    this.sessionKind = 'practice';
    this.activeDrill = null;
    this.drillRun = null;
    this.practiceManager.clearUndo();
    this.initMode(this.settings.mode);
  }

  public startDrill(drillId: string, next?: GameSettings): void {
    const drill = getDrillById(drillId);
    if (!drill) return;
    this.cueRackOrigin = null;
    this.activeVenueOverride = null;
    if (next && next.language) {
      this.settings = {
        ...this.settings,
        ...next,
        venueId: sanitizeVenueId(next.venueId),
        equippedCues: sanitizeEquippedCues(next.equippedCues),
        mode: drill.mode,
      };
    } else {
      this.settings = { ...this.settings, mode: drill.mode };
    }
    this.lounge.setVenue(this.settings.venueId);
    this.sound.setVenue(this.settings.venueId);
    this.sound.setEnabled(this.settings.soundEnabled);
    this.saveSettings();

    this.hasActiveSession = true;
    this.cameThroughLobby = false;
    this.hud.setVisible(true);
    this.sessionKind = 'drill';
    this.activeDrill = drill;
    this.practiceManager.clearUndo();
    this.lastShotRecord = null;
    const spec = this.getActiveTableSpec();
    this.engine = this.createEngineForMode(drill.mode);
    this.world = new PhysicsWorld(spec);
    this.lounge.rebuildTable(spec, this.settings.feltTheme);
    this.drillRun = startDrillRun(drill, spec);
    this.lounge.resetClothBurnish();
    this.applyDrillLayout(this.drillRun.currentLayout);
  }

  private applyDrillLayout(layout: DrillLayout): void {
    this.modal.hide();
    this.isBreakShotFlag = false;
    this.sound.resetPocketCounts();
    this.world.reset(layout.balls.map((b) => ({ ...b })));
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    this.controller.resetSpinAndElevation();
    this.controller.cancelStroke();
    this.cueFollowThrough = null;
    this.activeCue = layout.preferredCue;
    this.syncCueStickVisual();
    if (typeof layout.preferredElevationDeg === 'number') {
      this.controller.setElevation(layout.preferredElevationDeg);
    }
    this.controller.state.yaw = layout.initialYaw;
    this.phase = 'AIMING';
    this.cameraRig.snapToAim(this.world.getCueBall(), layout.initialYaw, this.world.spec);
    this.syncHudNow();
  }

  private resetPracticeOrDrill(): void {
    if (this.sessionKind === 'drill' && this.activeDrill) {
      this.startDrill(this.activeDrill.id);
    } else if (this.sessionKind === 'practice') {
      this.practiceManager.clearUndo();
      this.startNewFrame();
    }
  }

  private loadSavedSetup(setup: SavedTableSetup): void {
    this.cueRackOrigin = null;
    this.activeVenueOverride = null;
    this.lounge.setVenue(this.settings.venueId);
    this.sound.setVenue(this.settings.venueId);
    this.hasActiveSession = true;
    this.cameThroughLobby = false;
    this.hud.setVisible(true);
    this.sessionKind = 'practice';
    this.activeDrill = null;
    this.drillRun = null;
    this.practiceManager.clearUndo();
    this.settings = { ...this.settings, mode: setup.mode, tableCondition: setup.tableCondition };
    this.saveSettings();
    const spec = this.getActiveTableSpec();
    this.engine = this.createEngineForMode(setup.mode);
    this.world = new PhysicsWorld(spec);
    this.lounge.rebuildTable(spec, this.settings.feltTheme);
    const balls = setup.balls.map((b) =>
      createBallState({
        id: b.id,
        number: b.number,
        kind: b.kind,
        colorHex: b.colorHex,
        points: b.points,
        x: b.x,
        z: b.z,
        radius: spec.ballRadius,
      })
    );
    this.world.reset(balls);
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    this.controller.resetSpinAndElevation();
    this.controller.state.yaw = setup.aimYaw;
    this.activeCue = 'play_cue';
    this.syncCueStickVisual();
    this.phase = 'AIMING';
    this.cameraRig.snapToAim(this.world.getCueBall(), setup.aimYaw, this.world.spec);
    this.syncHudNow();
  }

  private undoPracticeShot(): void {
    if (this.sessionKind === 'match') return;
    if (this.phase === 'SIMULATING' && this.settleRemainingSec >= 0) {
      this.settleRemainingSec = -1;
      this.finishShotSimulation();
    }
    if (this.phase === 'SIMULATING' || this.phase === 'REPLAYING' || this.phase === 'MENU' || this.phase === 'LOBBY') return;
    const snap = this.practiceManager.popUndo();
    if (!snap) return;
    this.world.reset(snap.balls);
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    this.controller.cancelStroke();
    this.controller.state.yaw = snap.aimYaw;
    this.controller.setSpin(snap.tipX, snap.tipY);
    this.controller.setElevation(snap.elevationDeg);
    this.controller.setPowerLimit(snap.powerLimit);
    this.activeCue = snap.activeCue;
    this.syncCueStickVisual();
    this.phase = 'AIMING';
    this.cameraRig.snapToAim(this.world.getCueBall(), snap.aimYaw, this.world.spec);
    this.syncHudNow();
  }

  private toggleLayoutEdit(): void {
    if (this.sessionKind !== 'practice') return;
    if (this.phase === 'LAYOUT_EDIT') {
      this.draggingBallId = null;
      this.phase = 'AIMING';
      this.cameraRig.snapToAim(this.world.getCueBall(), this.controller.state.yaw, this.world.spec);
      this.syncHudNow();
    } else if (this.phase === 'AIMING' || this.phase === 'BALL_IN_HAND') {
      this.controller.cancelStroke();
      this.controller.releaseLock();
      this.draggingBallId = null;
      this.phase = 'LAYOUT_EDIT';
      this.cameraRig.setMode('overhead', this.world.spec, this.world.getCueBall(), this.controller.state.yaw);
      this.syncHudNow();
    }
  }

  private handleLayoutMouseDown(ndcX: number, ndcY: number, button: number): void {
    const pickedId = this.lounge.pickBallAtScreen(ndcX, ndcY, this.world.balls);
    if (button === 2) {
      if (pickedId !== null && pickedId !== 0) {
        const b = this.world.balls.find((x) => x.id === pickedId);
        if (b) {
          b.active = false;
          b.pocketed = true;
          this.lounge.syncBalls(this.world.balls, this.world.spec);
        }
      } else {
        const pt = this.lounge.screenToTablePoint(ndcX, ndcY);
        const hiddenBall = this.world.balls.find((x) => x.id !== 0 && (!x.active || x.pocketed));
        if (pt && hiddenBall) {
          const pos = this.clampBallInTableNoOverlap(hiddenBall.id, pt.x, pt.z);
          if (pos) {
            hiddenBall.x = pos.x;
            hiddenBall.y = this.world.spec.ballRadius;
            hiddenBall.z = pos.z;
            hiddenBall.vx = 0;
            hiddenBall.vy = 0;
            hiddenBall.vz = 0;
            hiddenBall.wx = 0;
            hiddenBall.wy = 0;
            hiddenBall.wz = 0;
            hiddenBall.active = true;
            hiddenBall.pocketed = false;
            this.lounge.syncBalls(this.world.balls, this.world.spec);
          }
        }
      }
      return;
    }
    if (button === 0 && pickedId !== null) {
      this.draggingBallId = pickedId;
    }
  }

  private handleLayoutMouseMove(ndcX: number, ndcY: number): void {
    if (this.draggingBallId === null) return;
    const pt = this.lounge.screenToTablePoint(ndcX, ndcY);
    if (!pt) return;
    const pos = this.clampBallInTableNoOverlap(this.draggingBallId, pt.x, pt.z);
    if (!pos) return;
    const b = this.world.balls.find((x) => x.id === this.draggingBallId);
    if (b) {
      b.x = pos.x;
      b.y = this.world.spec.ballRadius;
      b.z = pos.z;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      b.wx = 0;
      b.wy = 0;
      b.wz = 0;
      this.lounge.syncBalls(this.world.balls, this.world.spec);
    }
  }

  private clampBallInTableNoOverlap(
    ballId: number,
    rawX: number,
    rawZ: number
  ): { x: number; z: number } | null {
    const spec = this.world.spec;
    const R = spec.ballRadius;
    const x = Math.max(-spec.halfL + R + 0.006, Math.min(spec.halfL - R - 0.006, rawX));
    const z = Math.max(-spec.halfW + R + 0.006, Math.min(spec.halfW - R - 0.006, rawZ));
    const minSep = 2 * R + 0.002;
    for (const other of this.world.balls) {
      if (!other.active || other.pocketed || other.id === ballId) continue;
      if (Math.hypot(x - other.x, z - other.z) < minSep) return null;
    }
    return { x, z };
  }

  private resumeFromMenu(): void {
    if (!this.hasActiveSession) {
      this.openLobby();
      return;
    }
    if (this.cameThroughLobby) {
      this.resumeFromLobby();
      return;
    }
    this.modal.hide();
    if (this.phase === 'MENU') {
      this.phase = this.phaseBeforeMenu;
    }
  }

  private isAITurn(): boolean {
    if (this.sessionKind !== 'match') return false;
    return this.settings.opponentType === 'ai' && this.engine.activePlayer === 1;
  }
  private canHumanInteract(): boolean {
    if (
      this.phase === 'LOBBY' ||
      this.phase === 'MENU' ||
      this.phase === 'SIMULATING' ||
      this.phase === 'REPLAYING' ||
      this.phase === 'DECISION' ||
      this.phase === 'FRAME_OVER' ||
      this.phase === 'AI_THINKING'
    ) {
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
    const allOrder: AimAssistLevel[] =
      this.settings.realismPreset === 'vp4_hardcore'
        ? ['off']
        : this.settings.realismPreset === 'pro_sim'
          ? ['ghost', 'off']
          : ['full', 'ghost', 'off'];
    const idx = allOrder.indexOf(this.settings.aimAssist);
    this.settings.aimAssist = clampAimAssistForPreset(
      allOrder[(idx + 1) % allOrder.length],
      this.settings.realismPreset
    );
    this.saveSettings();
    this.syncHudNow();
  }

  private cycleCueKit(): void {
    const legal = getLegalCuesForMode(this.settings.mode);
    if (legal.length <= 1) return;
    const idx = legal.indexOf(this.activeCue);
    this.activeCue = legal[(idx + 1) % legal.length];
    this.syncCueStickVisual();
    this.syncHudNow();
  }

  private chalkCue(): void {
    this.chalkLevel = 1.0;
    this.sound.playChalkScrape();
    this.syncHudNow();
  }

  private resolveBestPocketForBall(ball: BallState): number {
    let bestIdx = 2;
    let bestDist = Infinity;
    for (const p of this.world.spec.pockets) {
      const d = Math.hypot(p.dropX - ball.x, p.dropZ - ball.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = p.index;
      }
    }
    return bestIdx;
  }

  private applySightFocusToCamera(resetOrbit: boolean): void {
    const ob =
      (this.sightBallId !== null ? this.world.getBallById(this.sightBallId) : undefined) ??
      this.world.balls.find((b) => b.active && !b.pocketed && b.id !== 0);
    if (!ob) return;
    this.sightBallId = ob.id;
    const pk = this.world.spec.pockets[this.sightPocketIndex] ?? this.world.spec.pockets[2];
    this.cameraRig.setTargetSightFocus(ob.x, ob.z, pk.dropX, pk.dropZ, resetOrbit);
  }

  private handleSightingDown(): void {
    if (this.cameraRig.mode === 'target_sight') {
      this.sightingWasAlreadyActiveOnDown = true;
      this.cameraRig.setMode('aim', this.world.spec, this.world.getCueBall(), this.controller.state.yaw);
      return;
    }
    this.sightingWasAlreadyActiveOnDown = false;
    const hud = this.engine.getHudState(this.world.balls);
    const legalSet = new Set<number>(hud.legalTargetIds);
    const preferredBall =
      (this.predictedFirstBallId !== null ? this.world.getBallById(this.predictedFirstBallId) : undefined) ??
      this.world.balls.find((b) => b.active && !b.pocketed && legalSet.has(b.id)) ??
      this.world.balls.find((b) => b.active && !b.pocketed && b.id !== 0);
    if (!preferredBall) return;
    this.sightBallId = preferredBall.id;
    this.sightPocketIndex = this.predictedPocketCall ?? this.resolveBestPocketForBall(preferredBall);
    this.applySightFocusToCamera(true);
    this.cameraRig.mode = 'target_sight';
  }

  private handleSightingUp(wasHold: boolean): void {
    if (wasHold && !this.sightingWasAlreadyActiveOnDown && this.cameraRig.mode === 'target_sight') {
      this.cameraRig.setMode('aim', this.world.spec, this.world.getCueBall(), this.controller.state.yaw);
    }
  }

  private handleSightingCyclePocket(): void {
    if (this.cameraRig.mode !== 'target_sight') {
      this.handleSightingDown();
      return;
    }
    this.sightPocketIndex = (this.sightPocketIndex + 1) % this.world.spec.pockets.length;
    if (this.engine.getHudState(this.world.balls).needsPocketCall) {
      this.manualPocketCall = this.sightPocketIndex;
    }
    this.applySightFocusToCamera(true);
  }

  private handleSightingCycleBall(): void {
    const hud = this.engine.getHudState(this.world.balls);
    const legalSet = new Set<number>(hud.legalTargetIds);
    const candidates = this.world.balls.filter(
      (b) => b.active && !b.pocketed && b.id !== 0 && (legalSet.size === 0 || legalSet.has(b.id))
    );
    if (candidates.length === 0) return;
    const idx = candidates.findIndex((b) => b.id === this.sightBallId);
    const next = candidates[(idx + 1) % candidates.length];
    this.sightBallId = next.id;
    this.sightPocketIndex = this.resolveBestPocketForBall(next);
    this.applySightFocusToCamera(true);
    this.cameraRig.mode = 'target_sight';
  }

  private toggleReplay(): void {
    if (this.phase === 'REPLAYING') {
      this.exitReplay();
      return;
    }
    if (!this.lastShotRecord || this.phase === 'SIMULATING' || this.phase === 'MENU' || this.phase === 'LOBBY') return;
    this.liveBallsBackup = this.world.balls.map((b) => ({ ...b }));
    this.phase = 'REPLAYING';
    this.replayPaused = false;
    this.replayRateIdx = 1; // 0.25x slow-mo default
    this.replayCamMode = 'replay_pocket';
    this.startReplayPass();
    this.syncHudNow();
  }

  private startReplayPass(): void {
    if (!this.lastShotRecord) return;
    const rec = this.lastShotRecord;
    this.replayWorld = new PhysicsWorld(rec.spec);
    this.replayWorld.reset(rec.initialBalls);
    this.replayWorld.applyCueStrike(0, rec.strike);
    this.replayAccum = 0;
    this.replayElapsed = 0;
    const cue0 = rec.initialBalls.find((b) => b.id === 0);
    this.cameraRig.configureReplay(
      cue0?.x ?? 0,
      cue0?.z ?? 0,
      rec.strike.yaw,
      rec.targetPocketIndex,
      this.replayCamMode
    );
  }

  private exitReplay(): void {
    if (this.phase !== 'REPLAYING') return;
    if (this.liveBallsBackup) {
      this.world.reset(this.liveBallsBackup);
      this.liveBallsBackup = null;
    }
    this.replayWorld = null;
    this.phase = 'AIMING';
    this.cameraRig.setMode('aim', this.world.spec, this.world.getCueBall(), this.controller.state.yaw);
    this.lounge.syncBalls(this.world.balls, this.world.spec);
    this.syncHudNow();
  }

  private stepReplayRate(delta: -1 | 1): void {
    this.replayRateIdx = Math.max(0, Math.min(this.replayRates.length - 1, this.replayRateIdx + delta));
    this.syncHudNow();
  }

  private selectReplayCamera(cam: ReplayCameraMode): void {
    this.replayCamMode = cam;
    if (this.phase === 'REPLAYING') {
      this.cameraRig.setReplayCameraMode(cam);
      this.syncHudNow();
    }
  }
  private handleCameraKey(key: 'v' | 'o' | 'c', toggle: boolean = false): void {
    const cue = this.world.getCueBall();
    if (key === 'v') {
      const nextMode = toggle && this.cameraRig.mode === 'walk' ? 'aim' : 'walk';
      this.cameraRig.setMode(nextMode, this.world.spec, cue, this.controller.state.yaw);
    } else if (key === 'o') {
      const nextMode = toggle && this.cameraRig.mode === 'overhead' ? 'aim' : 'overhead';
      this.cameraRig.setMode(nextMode, this.world.spec, cue, this.controller.state.yaw);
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
    if (this.isBreakShotFlag) {
      this.controller.state.yaw = Math.atan2(
        0 - this.cuePlacementZ,
        this.world.spec.footSpotX - this.cuePlacementX
      );
    } else {
      this.autoAimAtNearestLegalTarget();
    }
    this.cameraRig.setMode('aim', this.world.spec, this.world.getCueBall(), this.controller.state.yaw);
    this.syncHudNow();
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
    tipY: number,
    straightness?: StrokeStraightnessResult
  ): void {
    if (this.phase !== 'AIMING' && this.phase !== 'STROKE' && this.phase !== 'AI_THINKING') return;
    const isHumanShot = this.phase !== 'AI_THINKING';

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

    const activeCueForShot: CueType = isHumanShot
      ? this.activeCue
      : this.isBreakShotFlag && this.settings.mode !== 'snooker'
        ? 'break_cue'
        : 'play_cue';
    const activeModelForShot: CueModelId = isHumanShot
      ? this.getActiveCueModelId(activeCueForShot)
      : resolveActiveCueModelId(activeCueForShot, this.settings.mode);
    const safeTipR = isHumanShot
      ? computeEffectiveSafeTipRadius(this.chalkLevel, activeCueForShot, activeModelForShot)
      : 0.78;

    const strikePayload: CueStrike = {
      yaw,
      elevationDeg: physicalElev,
      speed,
      tipX,
      tipY,
      cueType: activeCueForShot,
      cueModelId: activeModelForShot,
      safeTipRadius: safeTipR,
      enforceDoubleHit: this.settings.enforceDoubleHit,
    };
    // Capture deterministic replay, Snooker Foul & Miss, and practice undo snapshot BEFORE mutating physics world
    const initialBallsSnapshot = this.world.balls.map((b) => ({ ...b }));
    this.engine.capturePreShotState?.(initialBallsSnapshot);
    if (isHumanShot && this.sessionKind !== 'match') {
      this.practiceManager.pushSnapshot({
        balls: initialBallsSnapshot,
        aimYaw: yaw,
        tipX,
        tipY,
        elevationDeg,
        powerLimit: this.controller.state.powerLimit,
        activeCue: activeCueForShot,
      });
    }
    const ok = this.world.applyCueStrike(0, strikePayload);
    if (!ok) return;

    this.lastShotRecord = {
      initialBalls: initialBallsSnapshot,
      strike: { ...strikePayload },
      targetPocketIndex: this.manualPocketCall ?? this.predictedPocketCall ?? 2,
      spec: this.world.spec,
    };
    if (isHumanShot) {
      this.chalkLevel = applyChalkWear(
        this.chalkLevel,
        tipX,
        tipY,
        this.settings.chalkWearMode,
        activeCueForShot,
        false,
        activeModelForShot
      );
      if (straightness && this.settings.strokeStraightness !== 'off') {
        const absDeg = Math.abs(straightness.errorDeg);
        const warn = absDeg >= 0.35;
        const dirZh = straightness.errorDeg >= 0 ? '偏右' : '偏左';
        const dirEn = straightness.errorDeg >= 0 ? 'Right' : 'Left';
        this.straightnessToast = {
          textZh:
            absDeg < 0.08
              ? `✓ 出杆直度 ${straightness.straightnessPct}%`
              : `出杆${dirZh} ${absDeg.toFixed(1)}° (直度 ${straightness.straightnessPct}%)`,
          textEn:
            absDeg < 0.08
              ? `✓ Straightness ${straightness.straightnessPct}%`
              : `Stroke ${dirEn} ${absDeg.toFixed(1)}° (${straightness.straightnessPct}%)`,
          warn,
          untilMs: performance.now() + 1850,
        };
      }
    }

    // 3-stage 0.62 s Follow-Through with material-scaled transverse shaft flex
    const flexProfile = getShaftVibrationProfile(activeModelForShot);
    const tipSign = tipX === 0 ? 1 : Math.sign(tipX);
    this.cueFollowThrough = {
      elapsed: 0,
      duration: 0.62,
      ballX: strikeBallX,
      ballY: strikeBallY,
      ballZ: strikeBallZ,
      yaw,
      elev: physicalElev,
      tipX,
      tipY,
      maxFollowMeters: Math.min(0.22, 0.065 + speed * 0.017),
      flexAmpM:
        0.0026 * flexProfile.ampScale * (speed / 6.5) * tipSign * Math.max(0.15, Math.hypot(tipX, tipY)),
      flexFreqHz: flexProfile.freqHz,
      flexDecay: flexProfile.decay,
    };

    const shotEv = this.world.getShotEvents();
    const fxDir = Math.cos(yaw);
    const fzDir = Math.sin(yaw);
    const R = this.world.spec.ballRadius;
    this.lounge.cueStick.spawnChalkMist({
      x: strikeBallX - fxDir * R,
      y: strikeBallY + tipY * R,
      z: strikeBallZ - fzDir * R,
      yaw,
      speed,
      tipX,
      tipY,
      miscue: shotEv.miscue,
      chalkLevel: this.chalkLevel,
    });
    this.pendingBurnishOrigin = {
      x: strikeBallX,
      z: strikeBallZ,
      chalkIntensity: Math.min(1, (speed / 6.5) * (0.3 + 0.7 * Math.hypot(tipX, tipY)) * this.chalkLevel),
    };
    this.pendingBurnishSkids.length = 0;
    this.prevBallBurnishPos.clear();
    for (const b of this.world.balls) {
      if (b.active && !b.pocketed) this.prevBallBurnishPos.set(b.id, { x: b.x, z: b.z });
    }

    this.cameraRig.triggerStrikeImpulse(speed);
    this.sound.hushApplause();

    this.sound.playImpacts(shotEv.impacts, this.world.spec.halfL);
    this.phase = 'SIMULATING';
    this.simTimeElapsed = 0;
    this.physicsAccum = 0;
    this.isBreakShotFlag = false;
    this.aimAssist.setVisible(false);
    this.cameraRig.holdCurrentStanceAfterStrike();
  }
  private settleBeatDurationSec(): number {
    if (this.sessionKind !== 'match') return 0.25;
    return this.world.getShotEvents().pottedBalls.length > 0 ? 0.6 : 0.45;
  }

  /** Zero-latency interrupt: any mouse/keyboard action skips the remaining settle beat. */
  private skipSettleBeat(): boolean {
    if (this.phase !== 'SIMULATING' || this.settleRemainingSec < 0) return false;
    this.settleRemainingSec = -1;
    this.finishShotSimulation();
    return true;
  }

  /**
   * Strict Snooker etiquette: polite Crucible applause only in matches, never on fouls, for
   * clean non-rattled long pots (>= 2.4 m), frame-winning pots, or 50+/100+ break milestones.
   */
  private maybeTriggerCrucibleApplause(
    events: ShotEvents,
    decision: TurnDecision,
    shooter: number,
    prevBreak: number,
    nextBreak: number
  ): void {
    if (this.getEffectiveVenueId() !== 'crucible_arena' || this.sessionKind !== 'match') return;
    if (decision.foul || events.pottedBalls.length === 0) return;

    let applaud = false;
    let intensity = 0.7;
    if (decision.frameOver && decision.winner === shooter) {
      applaud = true;
      intensity = 1.0;
    } else if ((prevBreak < 50 && nextBreak >= 50) || (prevBreak < 100 && nextBreak >= 100)) {
      applaud = true;
      intensity = nextBreak >= 100 ? 1.0 : 0.85;
    } else if (this.lastShotRecord && events.firstContactCuePos && events.firstContactBallId !== null) {
      const potted = events.pottedBalls.find((p) => p.ballId === events.firstContactBallId);
      const cue0 = this.lastShotRecord.initialBalls.find((b) => b.id === 0);
      if (potted && cue0) {
        const rattled = events.impacts.some(
          (imp) => imp.type === 'pocket' && imp.ballA === potted.ballId && imp.jawRattled
        );
        const pk = this.world.spec.pockets[potted.pocketIndex];
        const travel =
          Math.hypot(events.firstContactCuePos.x - cue0.x, events.firstContactCuePos.z - cue0.z) +
          (pk ? Math.hypot(pk.dropX - events.firstContactCuePos.x, pk.dropZ - events.firstContactCuePos.z) : 0);
        applaud = !rattled && travel >= 2.4;
      }
    }
    if (applaud) this.sound.playApplause(intensity);
  }

  private finishShotSimulation(): void {
    this.settleRemainingSec = -1;
    if (this.pendingBurnishOrigin || this.pendingBurnishSkids.length > 0) {
      this.lounge.stampShotBurnish(this.pendingBurnishOrigin, this.pendingBurnishSkids);
      this.pendingBurnishOrigin = null;
      this.pendingBurnishSkids.length = 0;
      this.prevBallBurnishPos.clear();
    }
    const events = this.world.getShotEvents();
    // Update replay target pocket if an actual object ball was potted!
    if (this.lastShotRecord && events.pottedBalls.length > 0) {
      this.lastShotRecord.targetPocketIndex = events.pottedBalls[0].pocketIndex;
    }

    // ---- M3 Practice Sandbox post-shot flow (no AI turn, instant respawn on scratch) ----
    if (this.sessionKind === 'practice') {
      if (this.activeCue === 'break_cue' || this.activeCue === 'jump_cue') {
        this.activeCue = 'play_cue';
        this.syncCueStickVisual();
      }
      const cue = this.world.getCueBall();
      if (!cue || !cue.active || cue.pocketed) {
        placeCueBall(this.world.balls, this.world.spec.headStringX - 0.12, 0, this.world.spec);
      }
      this.lounge.syncBalls(this.world.balls, this.world.spec);
      this.controller.resetSpinAndElevation();
      this.phase = 'AIMING';
      this.cameraRig.snapToAim(this.world.getCueBall(), this.controller.state.yaw, this.world.spec);
      this.syncHudNow();
      return;
    }

    // ---- M3 Curated Drill post-shot evaluation ----
    if (this.sessionKind === 'drill' && this.activeDrill && this.drillRun) {
      const { nextState, loadNewLayout } = evaluateDrillShot(
        this.activeDrill,
        this.drillRun,
        events,
        this.world.balls,
        this.world.spec
      );
      this.drillRun = nextState;
      if (nextState.completed) {
        const starsEarned = this.practiceManager.recordDrillCompletion(
          this.activeDrill.id,
          nextState.passed,
          nextState.misses,
          this.settings.aimAssist,
          this.settings.realismPreset
        );
        this.checkAndShowMilestones();
        const curIdx = CORE_DRILLS.findIndex((d) => d.id === this.activeDrill!.id);
        const nextDrillId = curIdx >= 0 && curIdx + 1 < CORE_DRILLS.length ? CORE_DRILLS[curIdx + 1].id : null;
        this.phase = 'FRAME_OVER';
        this.controller.releaseLock();
        const isZh = this.settings.language === 'zh';
        this.modal.showDrillResult({
          title: isZh ? this.activeDrill.titleZh : this.activeDrill.titleEn,
          passed: nextState.passed,
          starsEarned,
          detail: isZh ? nextState.lastFeedbackZh : nextState.lastFeedbackEn,
          nextDrillId,
          language: this.settings.language,
        });
        this.syncHudNow();
        return;
      }
      if (loadNewLayout) {
        this.applyDrillLayout(nextState.currentLayout);
        return;
      }
      const cue = this.world.getCueBall();
      if (!cue || !cue.active || cue.pocketed) {
        placeCueBall(this.world.balls, this.world.spec.headStringX - 0.12, 0, this.world.spec);
      }
      this.lounge.syncBalls(this.world.balls, this.world.spec);
      this.controller.resetSpinAndElevation();
      this.phase = 'AIMING';
      this.cameraRig.snapToAim(this.world.getCueBall(), this.controller.state.yaw, this.world.spec);
      this.syncHudNow();
      return;
    }

    // ---- Standard Match flow ----
    // Auto-return to Play Cue after Break or Jump shots so player never miscues on the next shot
    if (this.activeCue === 'break_cue' || this.activeCue === 'jump_cue') {
      this.activeCue = 'play_cue';
      this.syncCueStickVisual();
    }
    const shooter = this.engine.activePlayer;
    const pottedCount = events.pottedBalls.length;
    if (shooter === 0) {
      this.stats.shotsTaken += 1;
      this.liveMetrics.p0Shots += 1;
      if (pottedCount > 0 && !events.cueBallScratched) {
        this.stats.potsTotal += pottedCount;
        this.liveMetrics.p0Pots += pottedCount;
        this.liveMetrics.p0CurrentVisitPots += pottedCount;
        if (this.liveMetrics.p0CurrentVisitPots > this.liveMetrics.p0LongestRun) {
          this.liveMetrics.p0LongestRun = this.liveMetrics.p0CurrentVisitPots;
        }
        if (this.liveMetrics.p0CurrentVisitPots > this.stats.longestRunOut) {
          this.stats.longestRunOut = this.liveMetrics.p0CurrentVisitPots;
        }
      } else {
        this.liveMetrics.p0CurrentVisitPots = 0;
        this.liveMetrics.p0VisitedOnlyOnBreak = false;
      }
    } else {
      this.liveMetrics.p1Shots += 1;
      this.liveMetrics.p1Pots += pottedCount;
      this.liveMetrics.p0VisitedOnlyOnBreak = false;
    }

    const hudBefore = this.engine.getHudState(this.world.balls);
    const prevBreak = hudBefore.players[shooter]?.currentBreak ?? 0;
    const decision = this.engine.evaluateShot(
      events,
      this.world.balls,
      this.manualPocketCall ?? this.predictedPocketCall,
      hudBefore.isFreeBall ? this.predictedFirstBallId : undefined
    );
    this.manualPocketCall = null;
    this.predictedPocketCall = null;

    if (shooter === 0 && pottedCount === 0 && !decision.foul && decision.nextPlayer !== shooter) {
      this.stats.safetiesPlayed += 1;
      this.liveMetrics.p0Safeties += 1;
    }

    // Update highest Snooker break stat
    const hudAfter = this.engine.getHudState(this.world.balls);
    this.maybeTriggerCrucibleApplause(
      events,
      decision,
      shooter,
      prevBreak,
      hudAfter.players[shooter]?.currentBreak ?? 0
    );
    if (this.settings.mode === 'snooker') {
      const p0High = hudAfter.players[0].highestBreak ?? 0;
      if (p0High > this.stats.highestSnookerBreak) {
        this.stats.highestSnookerBreak = p0High;
      }
    }
    this.saveStats();
    this.checkAndShowMilestones();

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
      const winner = decision.winner ?? 0;
      if (winner === 0) {
        this.stats.framesWon += 1;
        this.stats.winsByMode[this.settings.mode] += 1;
        if (this.liveMetrics.p0VisitedOnlyOnBreak && this.liveMetrics.p0Pots >= 2) {
          this.stats.breakAndRuns += 1;
          this.liveMetrics.p0BreakAndRuns += 1;
        }
        if (isHardcoreRealism(this.settings.realismPreset)) {
          this.stats.hardcoreFrameWins += 1;
        }
      }

      this.raceMatch = recordRaceFrameWin(this.raceMatch, winner);
      let careerJustCleared = false;
      if (this.raceMatch.matchOver && winner === 0) {
        this.stats.matchesWon += 1;
        if (this.raceMatch.careerStopId) {
          careerJustCleared = this.careerTour.markStopCleared(this.raceMatch.careerStopId);
        }
      }
      this.saveStats();
      this.checkAndShowMilestones();

      const isZh = this.settings.language === 'zh';
      const p2Label =
        this.settings.opponentType === 'ai'
          ? AI_LABELS[this.settings.aiDifficulty][this.settings.language]
          : isZh
            ? '玩家 2'
            : 'Player 2';
      const isMatch = this.raceMatch.matchOver;
      const winnerLabel = isMatch
        ? winner === 0
          ? careerJustCleared
            ? isZh
              ? '🏆 巡回赛本站夺冠！'
              : '🏆 Career Stop Champion!'
            : isZh
              ? '🏆 玩家 1 赢得整场比赛！'
              : '🏆 Player 1 Wins the Match!'
          : `${p2Label} ${isZh ? '赢得比赛' : 'Wins the Match'}`
        : winner === 0
          ? isZh
            ? '玩家 1 赢得本局！'
            : 'Player 1 Wins Frame!'
          : `${p2Label} ${isZh ? '赢得本局' : 'Wins Frame'}`;

      const accPct = getPotAccuracyPct(this.liveMetrics.p0Pots, this.liveMetrics.p0Shots);
      this.modal.showFrameOver({
        winnerLabel,
        reason: (isZh ? decision.winReasonZh : decision.winReasonEn) ?? '',
        scoreLine:
          this.raceMatch.raceTo > 1
            ? `${this.raceMatch.scores[0]} : ${this.raceMatch.scores[1]}  (${isZh ? `抢 ${this.raceMatch.raceTo} 局` : `Race to ${this.raceMatch.raceTo}`})`
            : `${this.raceMatch.scores[0]} : ${this.raceMatch.scores[1]}`,
        language: this.settings.language,
        isMatchOver: isMatch,
        summaryStats: [
          { labelZh: '进球成功率', labelEn: 'Pot Accuracy', value: `${accPct}%` },
          { labelZh: '本场进球', labelEn: 'Balls Potted', value: `${this.liveMetrics.p0Pots}` },
          { labelZh: '单杆最长连清', labelEn: 'Best Run', value: `${this.liveMetrics.p0LongestRun}` },
        ],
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
          this.engine.getLegalTargetIds(this.world.balls),
          { isBreakShot: this.isBreakShotFlag, difficulty: this.settings.aiDifficulty }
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
        this.controller.state.yaw,
        this.settings.aiPace
      );
      this.cameraRig.holdCurrentStanceAfterStrike();
      this.syncHudNow();
      return;
    }
    // Human turn
    this.shotClock.resetForNewShot();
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

  private buildHudGuideContext(showAim: boolean, effectiveElev: number) {
    const now = performance.now();
    if (this.straightnessToast && now > this.straightnessToast.untilMs) {
      this.straightnessToast = null;
    }
    const closeState = showAim
      ? evaluateCloseBallState(
          this.world.balls,
          0,
          this.controller.state.yaw,
          effectiveElev,
          this.world.spec
        )
      : null;
    const showJumpPrompt =
      showAim &&
      !this.isAITurn() &&
      this.settings.mode !== 'snooker' &&
      this.activeCue === 'play_cue' &&
      effectiveElev >= 24;
    return {
      balls: this.phase === 'REPLAYING' && this.replayWorld ? this.replayWorld.balls : this.world.balls,
      phase: this.phase,
      cameraMode: this.cameraRig.mode,
      isBreakShot: this.isBreakShotFlag,
      aimedBallId: showAim ? this.predictedFirstBallId : null,
      predictedPocketIndex: showAim ? this.predictedPocketCall : null,
      isAITurn: this.isAITurn(),
      doubleHitMinElevDeg: closeState?.doubleHitHazard?.minSafeElevDeg ?? null,
      touchingBallIds: closeState?.touchingBallIds ?? [],
      activeCue: this.activeCue,
      chalkLevel: this.chalkLevel,
      safeTipRadius: computeEffectiveSafeTipRadius(this.chalkLevel, this.activeCue, this.getActiveCueModelId()),
      showJumpPrompt,
      straightnessBadge: this.straightnessToast
        ? {
            textZh: this.straightnessToast.textZh,
            textEn: this.straightnessToast.textEn,
            warn: this.straightnessToast.warn,
          }
        : null,
      hasLastShot: this.lastShotRecord !== null,
      replay: {
        active: this.phase === 'REPLAYING',
        paused: this.replayPaused,
        rate: this.replayRates[this.replayRateIdx],
        camMode: this.replayCamMode,
      },
      practice: {
        sessionKind: this.sessionKind,
        undoCount: this.practiceManager.getUndoCount(),
        layoutEditing: this.phase === 'LAYOUT_EDIT',
        drillTitleZh: this.activeDrill?.titleZh,
        drillTitleEn: this.activeDrill?.titleEn,
        drillProgressZh:
          this.activeDrill && this.drillRun
            ? this.activeDrill.continuousClear
              ? this.drillRun.stageStep === 0
                ? '第 1 步：进球并走位入圈'
                : '第 2 步：清台剩余球'
              : `第 ${Math.min(this.drillRun.trialIndex + 1, this.activeDrill.totalTrials)}/${this.activeDrill.totalTrials} 题 · 成功 ${this.drillRun.successes}/${this.activeDrill.requiredSuccesses}`
            : undefined,
        drillProgressEn:
          this.activeDrill && this.drillRun
            ? this.activeDrill.continuousClear
              ? this.drillRun.stageStep === 0
                ? 'Step 1: Pot & Land in Zone'
                : 'Step 2: Clear Table'
              : `Trial ${Math.min(this.drillRun.trialIndex + 1, this.activeDrill.totalTrials)}/${this.activeDrill.totalTrials} · Score ${this.drillRun.successes}/${this.activeDrill.requiredSuccesses}`
            : undefined,
        drillFeedbackZh: this.drillRun?.lastFeedbackZh,
        drillFeedbackEn: this.drillRun?.lastFeedbackEn,
      },
      match: (() => {
        const stop = this.raceMatch.careerStopId
          ? CAREER_TOUR_STOPS.find((s) => s.id === this.raceMatch.careerStopId)
          : undefined;
        return {
          raceTo: this.raceMatch.raceTo,
          matchScores: this.raceMatch.scores,
          careerVenueZh: stop?.venueZh,
          careerVenueEn: stop?.venueEn,
          shotClockEnabled: this.shotClock.enabled,
          shotClockSec: this.shotClock.remainingSec,
          extensionAvailable: this.shotClock.extensionAvailable,
        };
      })(),
      milestoneToast:
        this.milestoneToast && performance.now() <= this.milestoneToast.untilMs
          ? {
              icon: this.milestoneToast.icon,
              titleZh: this.milestoneToast.titleZh,
              titleEn: this.milestoneToast.titleEn,
            }
          : null,
    };
  }

  private getEffectiveHudState(): HudSnapshot {
    const hud = this.engine.getHudState(this.world.balls);
    if (this.sessionKind === 'practice') {
      hud.statusTextZh =
        this.phase === 'LAYOUT_EDIT'
          ? '摆球编辑：左键拖动任意球 · 右键隐藏/恢复目标球 · 按 L 完成'
          : '自由练习沙盒 · 无限击球 · 按 L 摆球 · 按 U 撤回重打';
      hud.statusTextEn =
        this.phase === 'LAYOUT_EDIT'
          ? 'Layout Editor: LMB Drag Balls · RMB Remove/Restore · Press L Done'
          : 'Practice Sandbox · Free Shooting · L Layout · U Undo';
    } else if (this.sessionKind === 'drill' && this.drillRun) {
      hud.statusTextZh = this.drillRun.lastFeedbackZh;
      hud.statusTextEn = this.drillRun.lastFeedbackEn;
    }
    return hud;
  }

  private syncHudNow(): void {
    const hud = this.getEffectiveHudState();
    const aiLabel = AI_LABELS[this.settings.aiDifficulty];
    const showAim = this.phase === 'AIMING' || this.phase === 'STROKE';
    const effElev = Math.max(this.controller.state.elevationDeg, this.controller.state.effectiveElevationDeg);
    this.hud.update(
      hud,
      this.settings,
      this.controller.state,
      aiLabel.zh,
      aiLabel.en,
      this.buildHudGuideContext(showAim, effElev)
    );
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
    if (this.phase === 'LOBBY') {
      this.cameraRig.walkYaw += dt * 0.14;
    }
    this.controller.updateCameraZoomKeys(dt);
    if (this.phase === 'AIMING' || this.phase === 'STROKE') {
      this.controller.update(dt);
    }
    const isClockCounting =
      this.sessionKind === 'match' &&
      this.phase === 'AIMING' &&
      !this.isAITurn() &&
      !this.controller.state.isStroking &&
      !this.controller.state.isCharging;
    const clk = this.shotClock.tick(dt, isClockCounting);
    if (clk.beep) {
      this.sound.playClockTick(this.shotClock.remainingSec <= 5);
    }
    if (clk.expired) {
      this.handleShotClockTimeout();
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

    if (this.controller.state.isStroking || this.controller.state.isCharging) {
      this.sound.hushApplause();
    }
    this.sound.updateAmbience(dt);

    if (this.phase === 'REPLAYING' && this.replayWorld) {
      if (!this.replayPaused) {
        const rate = this.replayRates[this.replayRateIdx];
        this.replayAccum += dt * rate;
        this.replayElapsed += dt * rate;
        const replayImpacts: ImpactEvent[] = [];
        let steps = 0;
        while (this.replayAccum >= FIXED_DT && steps < 16) {
          replayImpacts.push(...this.replayWorld.step(FIXED_DT));
          this.replayAccum -= FIXED_DT;
          steps++;
        }
        if (this.settings.soundEnabled) {
          if (replayImpacts.length > 0) {
            this.sound.playImpacts(replayImpacts, this.replayWorld.spec.halfL, rate);
          }
          this.sound.updateRollingSound(this.replayWorld.balls, this.replayWorld.spec.halfL, rate);
        }
        if ((this.replayElapsed > 0.25 && this.replayWorld.isAtRest()) || this.replayElapsed > 10) {
          this.sound.stopRollingSound();
          this.startReplayPass(); // Seamless loop until user exits!
        }
      } else {
        this.sound.stopRollingSound();
      }
      this.lounge.syncBalls(this.replayWorld.balls, this.replayWorld.spec);
    } else if (this.phase === 'SIMULATING') {
      if (this.settleRemainingSec >= 0) {
        // Post-shot settle beat: shot breathes before snapping camera/HUD to the next turn
        this.settleRemainingSec -= dt;
        if (this.settleRemainingSec <= 0) {
          this.finishShotSimulation();
        }
      } else {
        this.physicsAccum += dt;
        this.simTimeElapsed += dt;
        const impacts: ImpactEvent[] = [];
        let steps = 0;
        while (this.physicsAccum >= FIXED_DT && steps < 16) {
          impacts.push(...this.world.step(FIXED_DT));
          this.physicsAccum -= FIXED_DT;
          steps++;
        }
        // Record high-slip initial skid streaks (< 0.35 s, cap 24 segments) for once-per-shot Cloth Burnish
        if (this.simTimeElapsed <= 0.35 && this.pendingBurnishSkids.length < 24) {
          const R = this.world.spec.ballRadius;
          for (const b of this.world.balls) {
            const prev = this.prevBallBurnishPos.get(b.id);
            if (!b.active || b.pocketed) {
              this.prevBallBurnishPos.delete(b.id);
              continue;
            }
            if (prev && b.y <= R + 0.002) {
              const slip = Math.hypot(b.vx + b.wz * R, b.vz - b.wx * R);
              if (slip > 1.5 && Math.hypot(b.x - prev.x, b.z - prev.z) > 0.006) {
                this.pendingBurnishSkids.push({
                  x0: prev.x,
                  z0: prev.z,
                  x1: b.x,
                  z1: b.z,
                  intensity: Math.min(1, (slip - 1.5) / 5.5),
                });
                prev.x = b.x;
                prev.z = b.z;
                if (this.pendingBurnishSkids.length >= 24) break;
              }
            } else if (!prev) {
              this.prevBallBurnishPos.set(b.id, { x: b.x, z: b.z });
            }
          }
        }
        if (impacts.length > 0) {
          this.sound.playImpacts(impacts, this.world.spec.halfL);
          for (const imp of impacts) {
            if (imp.type === 'ball_ball' && imp.speed > 5.5) {
              this.cameraRig.triggerRackSmashImpulse(imp.speed);
              break;
            }
          }
        }
        this.sound.updateRollingSound(this.world.balls, this.world.spec.halfL);

        if ((this.simTimeElapsed > 0.12 && this.world.isAtRest()) || this.simTimeElapsed > 18) {
          this.sound.stopRollingSound();
          this.settleRemainingSec = this.settleBeatDurationSec();
        }
      }
      this.lounge.syncBalls(this.world.balls, this.world.spec);
    } else {
      this.sound.stopRollingSound();
      this.lounge.syncBalls(this.world.balls, this.world.spec);
    }

    const activeBallsForView =
      this.phase === 'REPLAYING' && this.replayWorld ? this.replayWorld.balls : this.world.balls;
    const cue = activeBallsForView.find((b) => b.id === 0 || b.kind === 'cue');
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

    if (this.chalkLevel !== this.lastTintedChalk) {
      this.lastTintedChalk = this.chalkLevel;
      this.lounge.cueStick.setChalkLevel(this.chalkLevel);
    }
    this.lounge.cueStick.updateChalkMist(dt, this.lounge.camera);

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
        // Drive (cubic ease-out) -> Dwell (1.0 -> 0.92) -> Graceful Withdrawal with alpha = 1 - w^1.5
        const u = ft.elapsed / ft.duration;
        let follow: number;
        let opacity = 1;
        if (u < 0.28) {
          follow = 1 - Math.pow(1 - u / 0.28, 3);
        } else if (u < 0.56) {
          follow = 1 - 0.08 * ((u - 0.28) / 0.28);
        } else {
          const w = (u - 0.56) / 0.44;
          const ease = w * w * (3 - 2 * w);
          follow = 0.92 * (1 - ease) - 0.35 * ease;
          opacity = 1 - Math.pow(w, 1.5);
        }
        const flexOffsetMeters =
          ft.flexAmpM * Math.exp(-ft.flexDecay * ft.elapsed) * Math.sin(2 * Math.PI * ft.flexFreqHz * ft.elapsed);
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
          pullback: -ft.maxFollowMeters * follow,
          opacity,
          flexOffsetMeters,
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
    const hud = this.getEffectiveHudState();
    const legalTargetSet = new Set<number>(hud.legalTargetIds);
    const showAim = this.phase === 'AIMING' || this.phase === 'STROKE';
    if (showAim) {
      const activeCueModel = this.getActiveCueModelId();
      const activePower = this.controller.state.isCharging
        ? Math.max(0.08, this.controller.state.chargeRatio)
        : this.settings.strokeMode === 'vp4_stroke'
          ? Math.min(this.controller.state.powerLimit, DEFAULT_NORMAL_POWER)
          : this.controller.state.powerLimit;
      const info = this.aimAssist.update(
        this.world,
        {
          yaw: this.controller.state.yaw,
          elevationDeg: effectiveElev,
          speed: powerNormToSpeed(activePower),
          tipX: this.controller.state.tipX,
          tipY: this.controller.state.tipY,
          cueType: this.activeCue,
          cueModelId: activeCueModel,
          safeTipRadius: computeEffectiveSafeTipRadius(
            this.chalkLevel,
            this.activeCue,
            activeCueModel
          ),
          enforceDoubleHit: this.settings.enforceDoubleHit,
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

    const nowSec = performance.now() * 0.001;
    // 3D cloth target halo rings (respects Realism Preset showTargetHalos flag!)
    const showTargetRings =
      this.settings.showTargetHalos &&
      this.sessionKind === 'match' &&
      !this.isAITurn() &&
      !hud.frameOver &&
      (this.phase === 'AIMING' || this.phase === 'STROKE' || this.phase === 'BALL_IN_HAND');
    this.lounge.setTargetHighlights(
      this.world.balls,
      hud.legalTargetIds,
      showAim ? this.predictedFirstBallId : null,
      this.isBreakShotFlag,
      showTargetRings,
      nowSec
    );

    // 3D Drill Position Target Zone ring on green cloth!
    const zone =
      this.sessionKind === 'drill' && this.drillRun && this.phase !== 'REPLAYING'
        ? this.drillRun.currentLayout.targetZone
        : null;
    this.lounge.setPracticeTargetZone(
      zone !== null,
      zone?.x ?? 0,
      zone?.z ?? 0,
      zone?.radius ?? 0.15,
      nowSec
    );

    // Ball-in-hand & pocket call markers
    this.lounge.setBallInHandIndicator(
      this.phase === 'BALL_IN_HAND',
      this.cuePlacementX,
      this.cuePlacementZ,
      this.cuePlacementValid
    );

    this.lounge.setPocketCallMarkers(
      this.sessionKind === 'match' && hud.needsPocketCall && showAim,
      this.manualPocketCall ?? this.predictedPocketCall
    );

    this.cameraRig.update(dt, this.lounge.camera, this.world.spec, cue, this.controller.state.yaw, {
      enabled: this.settings.cameraPresenceEnabled,
      canBreathe:
        this.phase === 'AIMING' &&
        !this.controller.state.shiftHeld &&
        !this.controller.state.isStroking &&
        !this.controller.state.isCharging,
    });
    this.lounge.updateAtmosphere(nowSec);
    if (this.getEffectiveVenueId() === 'crucible_arena') {
      const isZh = this.settings.language === 'zh';
      const aiLbl = AI_LABELS[this.settings.aiDifficulty];
      const p0Name = isZh ? hud.players[0].nameZh : hud.players[0].nameEn;
      const p1Name =
        this.settings.opponentType === 'ai'
          ? isZh
            ? aiLbl.zh
            : aiLbl.en
          : isZh
            ? hud.players[1].nameZh
            : hud.players[1].nameEn;
      this.lounge.syncCrucibleScoreboard({
        p0Name,
        p1Name,
        p0Score: hud.players[0].score,
        p1Score: hud.players[1].score,
        p0Frames: this.raceMatch.raceTo > 1 ? this.raceMatch.scores[0] : hud.players[0].framesWon,
        p1Frames: this.raceMatch.raceTo > 1 ? this.raceMatch.scores[1] : hud.players[1].framesWon,
        raceTo: this.raceMatch.raceTo,
        activePlayer: hud.activePlayer,
        currentBreak: hud.players[hud.activePlayer]?.currentBreak,
      });
    }
    this.lounge.render();

    // Sync lightweight HUD updates (skipped while hidden in LOBBY)
    if (this.phase !== 'LOBBY') {
      const aiLabel = AI_LABELS[this.settings.aiDifficulty];
      this.hud.update(
        hud,
        this.settings,
        this.controller.state,
        aiLabel.zh,
        aiLabel.en,
        this.buildHudGuideContext(showAim, effectiveElev)
      );
    }
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
  }
}
