import type {
  AimAssistLevel,
  BallState,
  CameraMode,
  CueType,
  GameMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  Language,
  ReplayCameraMode,
  SessionKind,
} from '../types/game';
import { powerNormToSpeed, type CueControlState } from '../input/CueController';
import { CUE_PROFILES } from '../physics/cueKit';

export interface HudGuideContext {
  balls: BallState[];
  phase: GamePhase;
  cameraMode: CameraMode;
  isBreakShot: boolean;
  aimedBallId: number | null;
  predictedPocketIndex: number | null;
  isAITurn: boolean;
  doubleHitMinElevDeg?: number | null;
  touchingBallIds?: number[];
  activeCue: CueType;
  chalkLevel: number; // 0..1
  safeTipRadius: number; // 0.42..0.78
  showJumpPrompt: boolean;
  straightnessBadge?: { textZh: string; textEn: string; warn: boolean } | null;
  hasLastShot: boolean;
  replay?: {
    active: boolean;
    paused: boolean;
    rate: number;
    camMode: ReplayCameraMode;
  };
  practice?: {
    sessionKind: SessionKind;
    undoCount: number;
    layoutEditing: boolean;
    drillTitleZh?: string;
    drillTitleEn?: string;
    drillProgressZh?: string;
    drillProgressEn?: string;
    drillFeedbackZh?: string;
    drillFeedbackEn?: string;
  };
  match?: {
    raceTo: number;
    matchScores: [number, number];
    careerVenueZh?: string;
    careerVenueEn?: string;
    shotClockEnabled: boolean;
    shotClockSec: number;
    extensionAvailable: boolean;
  };
  milestoneToast?: {
    icon: string;
    titleZh: string;
    titleEn: string;
  } | null;
}
export interface HudCallbacks {
  onOpenLobby: () => void;
  onOpenMenu: () => void;
  onOpenSetupsModal: () => void;
  onOpenDrillsModal: () => void;
  onToggleRulesHelp: () => void;
  onToggleStrokeMode: () => void;
  onCycleAimAssist: () => void;
  onCycleCueKit: () => void;
  onChalkCue: () => void;
  onToggleReplay: () => void;
  onReplayPauseToggle: () => void;
  onReplayRateStep: (delta: -1 | 1) => void;
  onReplayCameraSelect: (cam: ReplayCameraMode) => void;
  onUndoShot: () => void;
  onToggleLayoutEdit: () => void;
  onResetPracticeOrDrill: () => void;
  onBrushCloth: () => void;
  onUseShotClockExtension: () => void;
  onZoomStep: (delta: number) => void;
  onSpinChange: (tipX: number, tipY: number) => void;
  onSpinReset: () => void;
  onElevationChange: (deg: number) => void;
  onPowerLimitChange: (powerLimit: number) => void;
  onNominateSnookerColor: (colorNumber: number) => void;
  onConcede: () => void;
  onQuickFire: () => void;
}
const SNOOKER_COLOR_BUTTONS = [
  { num: 2, hex: '#e8c41c', zh: '黄2', en: 'Y2' },
  { num: 3, hex: '#196e3c', zh: '绿3', en: 'G3' },
  { num: 4, hex: '#6e3b1e', zh: '棕4', en: 'Br4' },
  { num: 5, hex: '#1c59a8', zh: '蓝5', en: 'Bl5' },
  { num: 6, hex: '#e07898', zh: '粉6', en: 'P6' },
  { num: 7, hex: '#1c1d22', zh: '黑7', en: 'Bk7' },
];

export class HudOverlay {
  private readonly root: HTMLElement;
  private readonly cb: HudCallbacks;

  private topBar!: HTMLElement;
  private bannerEl!: HTMLElement;
  private snookerColorsEl!: HTMLElement;
  private concedeBtn!: HTMLButtonElement;
  private targetGuideEl!: HTMLElement;
  private replayBarEl!: HTMLElement;
  private practiceBarEl!: HTMLElement;
  private shotClockWrapEl!: HTMLElement;
  private milestoneToastEl!: HTMLElement;
  private replayPillBtn!: HTMLButtonElement;
  private jumpPromptBtn!: HTMLButtonElement;
  private cueKitBtn!: HTMLButtonElement;
  private chalkBtn!: HTMLButtonElement;
  private straightnessToastEl!: HTMLElement;
  private rulesBtn!: HTMLButtonElement;
  private rulesDrawerEl!: HTMLElement;
  private rulesDrawerOpen = false;
  private lastTargetGuideHtml = '';
  private lastRulesSig = '';
  private lastEquipSig = '';
  private lastReplayBarSig = '';
  private lastPracticeBarSig = '';
  private lastClockSig = '';
  private lastMilestoneSig = '';
  private lastSafeTipR = 0.78;
  private spinCanvas!: HTMLCanvasElement;
  private elevValueEl!: HTMLElement;
  private powerTrackEl!: HTMLElement;
  private powerFillEl!: HTMLElement;
  private powerCapLineEl!: HTMLElement;
  private powerReadoutEl!: HTMLElement;
  private powerPresetBtns: HTMLButtonElement[] = [];
  private strokeModeBtn!: HTMLButtonElement;
  private assistBtn!: HTMLButtonElement;
  private lobbyBtn!: HTMLButtonElement;
  private menuBtn!: HTMLButtonElement;
  private quickShotBtn!: HTMLButtonElement;
  private hintBarEl!: HTMLElement;

  private draggingSpin = false;
  private draggingPower = false;
  private lastTipX = 0;
  private lastTipY = 0;
  private lastLang: Language = 'zh';
  private lastScoreboardHtml = '';
  private lastBannerText = '';
  private lastAssistText = '';
  private lastStrokeText = '';
  private lastQuickShotText = '';
  private lastNavLang: Language | null = null;
  private lastPowerPct = -1;
  private lastPowerLimitPct = -1;
  private lastPowerReadout = '';
  private lastElevText = '';
  private lastHintsText = '';
  private lastSnookerBarSig = '';
  private lastConcedeSig = '';
  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.cb = callbacks;
    this.mount();
  }

  private mount(): void {
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="scoreboard" id="hud-scoreboard"></div>
        <div class="hud-actions-top">
          <div class="zoom-pill-group" title="滚轮 / 双指缩放 / Z·X 键">
            <button class="hud-pill zoom-btn" id="hud-zoom-in" aria-label="Zoom In">＋</button>
            <button class="hud-pill zoom-btn" id="hud-zoom-out" aria-label="Zoom Out">－</button>
          </div>
          <button class="hud-pill" id="hud-rules-btn" title="H / ?">? 规则</button>
          <button class="hud-pill" id="hud-assist-btn" title="T">T 辅助线</button>
          <button class="hud-pill" id="hud-stroke-btn" title="M">VP4 推拉</button>
          <button class="hud-pill hud-pill-gold" id="hud-lobby-btn" title="切换游戏模式 / 返回大厅">模式大厅</button>
          <button class="hud-pill" id="hud-menu-btn" title="Esc">设置 (Esc)</button>
        </div>
      </div>

      <div class="hud-banner-wrap">
        <div class="hud-banner-row" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center">
          <div class="hud-banner" id="hud-banner"></div>
          <button class="ctx-action-pill hidden" id="hud-replay-pill" title="P">⏪ 回放 (P)</button>
          <button class="ctx-action-pill gold hidden" id="hud-jump-prompt" title="F">按 F 切换跳球杆</button>
          <div class="shot-clock-wrap hidden" id="hud-shot-clock"></div>
        </div>
        <div class="milestone-toast hidden" id="hud-milestone-toast"></div>
        <div class="replay-bar hidden" id="hud-replay-bar"></div>
        <div class="practice-bar hidden" id="hud-practice-bar"></div>
        <div class="target-guide-strip" id="hud-target-guide"></div>
        <div class="snooker-color-bar hidden" id="hud-snooker-colors"></div>
        <button class="hud-concede-btn hidden" id="hud-concede-btn">超分认输</button>
      </div>

      <div class="rules-drawer hidden" id="hud-rules-drawer"></div>

      <div class="hud-bottom-left" id="hud-hints"></div>

      <div class="hud-bottom-right">
        <div class="power-panel">
          <div class="power-readout" id="hud-power-readout">52% · 2.7m/s</div>
          <div class="power-body">
            <div class="power-track" id="hud-power-track" title="拖动或点击调节出杆力度 (Q/W 或 -/+)">
              <div class="power-fill" id="hud-power-fill"></div>
              <div class="power-cap-line" id="hud-power-cap"></div>
            </div>
            <div class="power-presets">
              <button class="pwr-chip" data-pwr="1.00">100%</button>
              <button class="pwr-chip" data-pwr="0.72">72%</button>
              <button class="pwr-chip" data-pwr="0.50">50%</button>
              <button class="pwr-chip" data-pwr="0.30">30%</button>
            </div>
          </div>
          <button class="quick-shot-btn" id="hud-quick-shot" title="Space / Click">出杆</button>
        </div>
        <div class="cue-dock-col">
          <div class="straightness-toast hidden" id="hud-straightness-toast"></div>
          <div class="equip-strip">
            <button class="equip-btn" id="hud-cue-btn" title="F 切换球杆">F 打杆</button>
            <button class="equip-btn" id="hud-chalk-btn" title="K 擦巧粉">K 巧粉 100%</button>
          </div>
          <div class="cue-widget">
            <canvas id="hud-spin-canvas" width="116" height="116"></canvas>
            <div class="cue-widget-meta">
              <span id="hud-elev-val">俯角 3.5°</span>
              <button class="mini-link" id="hud-spin-reset">归中 (R)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.topBar = this.root.querySelector('#hud-scoreboard')!;
    this.bannerEl = this.root.querySelector('#hud-banner')!;
    this.snookerColorsEl = this.root.querySelector('#hud-snooker-colors')!;
    this.concedeBtn = this.root.querySelector('#hud-concede-btn')!;
    this.targetGuideEl = this.root.querySelector('#hud-target-guide')!;
    this.replayBarEl = this.root.querySelector('#hud-replay-bar')!;
    this.practiceBarEl = this.root.querySelector('#hud-practice-bar')!;
    this.shotClockWrapEl = this.root.querySelector('#hud-shot-clock')!;
    this.milestoneToastEl = this.root.querySelector('#hud-milestone-toast')!;
    this.replayPillBtn = this.root.querySelector('#hud-replay-pill')!;
    this.jumpPromptBtn = this.root.querySelector('#hud-jump-prompt')!;
    this.cueKitBtn = this.root.querySelector('#hud-cue-btn')!;
    this.chalkBtn = this.root.querySelector('#hud-chalk-btn')!;
    this.straightnessToastEl = this.root.querySelector('#hud-straightness-toast')!;
    this.rulesBtn = this.root.querySelector('#hud-rules-btn')!;
    this.rulesDrawerEl = this.root.querySelector('#hud-rules-drawer')!;
    this.spinCanvas = this.root.querySelector('#hud-spin-canvas')!;
    this.elevValueEl = this.root.querySelector('#hud-elev-val')!;
    this.powerTrackEl = this.root.querySelector('#hud-power-track')!;
    this.powerFillEl = this.root.querySelector('#hud-power-fill')!;
    this.powerCapLineEl = this.root.querySelector('#hud-power-cap')!;
    this.powerReadoutEl = this.root.querySelector('#hud-power-readout')!;
    this.powerPresetBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.pwr-chip'));
    this.strokeModeBtn = this.root.querySelector('#hud-stroke-btn')!;
    this.assistBtn = this.root.querySelector('#hud-assist-btn')!;
    this.lobbyBtn = this.root.querySelector('#hud-lobby-btn')!;
    this.menuBtn = this.root.querySelector('#hud-menu-btn')!;
    this.quickShotBtn = this.root.querySelector('#hud-quick-shot')!;
    this.hintBarEl = this.root.querySelector('#hud-hints')!;

    this.lobbyBtn.addEventListener('click', () => this.cb.onOpenLobby());
    this.menuBtn.addEventListener('click', () => this.cb.onOpenMenu());
    this.topBar.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.score-center')) {
        this.cb.onOpenLobby();
      }
    });
    this.rulesBtn.addEventListener('click', () => this.cb.onToggleRulesHelp());
    this.root.querySelector('#hud-zoom-in')!.addEventListener('click', () => this.cb.onZoomStep(-1.4));
    this.root.querySelector('#hud-zoom-out')!.addEventListener('click', () => this.cb.onZoomStep(1.4));
    this.strokeModeBtn.addEventListener('click', () => this.cb.onToggleStrokeMode());
    this.assistBtn.addEventListener('click', () => this.cb.onCycleAimAssist());
    this.cueKitBtn.addEventListener('click', () => this.cb.onCycleCueKit());
    this.jumpPromptBtn.addEventListener('click', () => this.cb.onCycleCueKit());
    this.chalkBtn.addEventListener('click', () => this.cb.onChalkCue());
    this.replayPillBtn.addEventListener('click', () => this.cb.onToggleReplay());
    this.root.querySelector('#hud-spin-reset')!.addEventListener('click', () => this.cb.onSpinReset());
    this.concedeBtn.addEventListener('click', () => this.cb.onConcede());
    this.quickShotBtn.addEventListener('click', () => this.cb.onQuickFire());
    const updatePowerFromPointer = (e: MouseEvent): void => {
      const rect = this.powerTrackEl.getBoundingClientRect();
      const ratio = 1 - (e.clientY - rect.top) / Math.max(1, rect.height);
      this.cb.onPowerLimitChange(Math.max(0.12, Math.min(1, ratio)));
    };
    this.powerTrackEl.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      this.draggingPower = true;
      updatePowerFromPointer(e);
    });
    for (const btn of this.powerPresetBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onPowerLimitChange(Number(btn.dataset.pwr));
      });
    }

    // Interactive 2D Cue-Ball Tip Widget
    const updateFromPointer = (e: MouseEvent): void => {
      const rect = this.spinCanvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = -(((e.clientY - rect.top) / rect.height - 0.5) * 2);
      this.cb.onSpinChange(nx * 0.85, ny * 0.85);
    };

    this.spinCanvas.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      this.draggingSpin = true;
      updateFromPointer(e);
    });
    window.addEventListener('mousemove', (e) => {
      if (this.draggingSpin) updateFromPointer(e);
      if (this.draggingPower) updatePowerFromPointer(e);
    });
    window.addEventListener('mouseup', () => {
      this.draggingSpin = false;
      this.draggingPower = false;
    });
    // Build Snooker color nomination buttons
    for (const c of SNOOKER_COLOR_BUTTONS) {
      const btn = document.createElement('button');
      btn.className = 'snooker-color-pill';
      btn.dataset.colorNum = String(c.num);
      btn.innerHTML = `<span class="dot" style="background:${c.hex}"></span><span class="lbl">${c.zh}</span>`;
      btn.addEventListener('click', () => this.cb.onNominateSnookerColor(c.num));
      this.snookerColorsEl.appendChild(btn);
    }

    this.drawSpinBall(0, 0);
  }

  public setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    if (!visible) this.toggleRulesDrawer(false);
  }

  public toggleRulesDrawer(force?: boolean): void {
    this.rulesDrawerOpen = force !== undefined ? force : !this.rulesDrawerOpen;
    this.rulesDrawerEl.classList.toggle('hidden', !this.rulesDrawerOpen);
    this.rulesBtn.classList.toggle('active', this.rulesDrawerOpen);
  }
  public update(
    hud: HudSnapshot,
    settings: GameSettings,
    cueState: CueControlState,
    aiNameZh: string,
    aiNameEn: string,
    guide?: HudGuideContext
  ): void {
    const lang = settings.language;
    this.lastLang = lang;
    const isZh = lang === 'zh';

    const modeTitle =
      hud.mode === 'chinese8'
        ? isZh
          ? '中式八球'
          : 'Chinese 8-Ball'
        : hud.mode === 'nineBall'
          ? isZh
            ? '美式 9 球'
            : 'American 9-Ball'
          : isZh
            ? '斯诺克 15 红'
            : 'Snooker 15-Red';

    const p1Name = isZh ? hud.players[0].nameZh : hud.players[0].nameEn;
    const p2Name =
      settings.opponentType === 'ai'
        ? isZh
          ? aiNameZh
          : aiNameEn
        : isZh
          ? hud.players[1].nameZh
          : hud.players[1].nameEn;

    const groupBadge = (group?: string): string => {
      if (!group || group === 'open') return isZh ? '开放' : 'Open';
      if (group === 'solid') return isZh ? '全色 1-7' : 'Solids';
      if (group === 'stripe') return isZh ? '花色 9-15' : 'Stripes';
      return isZh ? '黑8' : '8-Ball';
    };

    const foulDots = (n: number = 0): string => {
      if (hud.mode !== 'nineBall') return '';
      return `<span class="foul-dots" title="${isZh ? '连续犯规' : 'Consecutive Fouls'}">${[0, 1, 2]
        .map((i) => `<i class="${i < n ? 'on' : ''}"></i>`)
        .join('')}</span>`;
    };

    const p0Sub =
      hud.mode === 'chinese8'
        ? `<span class="grp-tag">${groupBadge(hud.players[0].group)}</span>`
        : hud.mode === 'snooker'
          ? `<span class="brk-tag">${isZh ? '单杆' : 'Brk'} ${hud.players[0].currentBreak ?? 0}</span>`
          : foulDots(hud.players[0].consecutiveFouls);

    const p1Sub =
      hud.mode === 'chinese8'
        ? `<span class="grp-tag">${groupBadge(hud.players[1].group)}</span>`
        : hud.mode === 'snooker'
          ? `<span class="brk-tag">${isZh ? '单杆' : 'Brk'} ${hud.players[1].currentBreak ?? 0}</span>`
          : foulDots(hud.players[1].consecutiveFouls);

    const centerMeta =
      hud.mode === 'snooker'
        ? `<div class="mode-sub">${isZh ? hud.targetDescriptionZh : hud.targetDescriptionEn} · ${isZh ? '余分' : 'Rem'} ${hud.snookerRemainingPoints ?? 0}</div>`
        : `<div class="mode-sub">${isZh ? hud.targetDescriptionZh : hud.targetDescriptionEn}</div>`;

    const mInfo = guide?.match;
    const p0Frames = mInfo && mInfo.raceTo > 1 ? mInfo.matchScores[0] : hud.players[0].framesWon;
    const p1Frames = mInfo && mInfo.raceTo > 1 ? mInfo.matchScores[1] : hud.players[1].framesWon;
    const raceBadge =
      mInfo && mInfo.raceTo > 1
        ? `<div class="race-sub-badge">${
            mInfo.careerVenueZh
              ? `${isZh ? mInfo.careerVenueZh : mInfo.careerVenueEn} · `
              : ''
          }${isZh ? `抢 ${mInfo.raceTo} 局` : `Race to ${mInfo.raceTo}`}</div>`
        : '';
    const scoreboardHtml = `
      <div class="player-card ${hud.activePlayer === 0 ? 'active' : ''}">
        <div class="p-row"><span class="p-name">${p1Name}</span><span class="p-frames">(${p0Frames})</span></div>
        <div class="p-row"><span class="p-score">${hud.players[0].score}</span>${p0Sub}</div>
      </div>
      <div class="score-center" title="${isZh ? '点击切换游戏模式' : 'Click to switch game mode'}">
        <div class="mode-badge">${modeTitle}</div>
        ${raceBadge}
        ${centerMeta}
      </div>
      <div class="player-card right ${hud.activePlayer === 1 ? 'active' : ''}">
        <div class="p-row"><span class="p-frames">(${p1Frames})</span><span class="p-name">${p2Name}</span></div>
        <div class="p-row">${p1Sub}<span class="p-score">${hud.players[1].score}</span></div>
      </div>
    `;
    if (scoreboardHtml !== this.lastScoreboardHtml) {
      this.lastScoreboardHtml = scoreboardHtml;
      this.topBar.innerHTML = scoreboardHtml;
    }
    // Status banner
    let bannerText = isZh ? hud.statusTextZh : hud.statusTextEn;
    if (hud.needsPocketCall) {
      const pocketLabel =
        hud.calledPocketIndex !== null ? `#${hud.calledPocketIndex + 1}` : isZh ? '自动瞄准袋' : 'Auto';
      bannerText += isZh
        ? ` · 指袋：${pocketLabel}（可点击袋口切换）`
        : ` · Called Pocket: ${pocketLabel} (Click pocket to override)`;
    }
    if (bannerText !== this.lastBannerText) {
      this.lastBannerText = bannerText;
      this.bannerEl.textContent = bannerText;
    }
    // Target ball guidance strip + live aim legality / foul warning
    if (guide) {
      const hideTargetStrip =
        guide.phase === 'LAYOUT_EDIT' ||
        guide.phase === 'REPLAYING' ||
        guide.practice?.sessionKind === 'practice';
      const targetHtml = hideTargetStrip ? '' : this.buildTargetGuideHtml(hud, guide, isZh);
      if (targetHtml !== this.lastTargetGuideHtml) {
        this.lastTargetGuideHtml = targetHtml;
        this.targetGuideEl.innerHTML = targetHtml;
      }
    }

    // Mode rules help button & drawer
    const rulesSig = `${hud.mode}:${lang}`;
    if (rulesSig !== this.lastRulesSig) {
      this.lastRulesSig = rulesSig;
      this.rulesBtn.textContent = isZh ? '? 规则' : '? Rules';
      this.rulesDrawerEl.innerHTML = this.buildRulesDrawerHtml(hud.mode, isZh);
      const closeBtn = this.rulesDrawerEl.querySelector('#hud-rules-close');
      closeBtn?.addEventListener('click', () => this.toggleRulesDrawer(false));
    }

    // Snooker color nomination bar
    const snookerSig = `${hud.needsColorNomination}:${hud.nominatedColorNumber ?? ''}:${lang}`;
    if (snookerSig !== this.lastSnookerBarSig) {
      this.lastSnookerBarSig = snookerSig;
      this.snookerColorsEl.classList.toggle('hidden', !hud.needsColorNomination);
      if (hud.needsColorNomination) {
        this.snookerColorsEl.querySelectorAll<HTMLButtonElement>('.snooker-color-pill').forEach((btn, idx) => {
          const c = SNOOKER_COLOR_BUTTONS[idx];
          btn.classList.toggle('selected', hud.nominatedColorNumber === c.num);
          const lbl = btn.querySelector('.lbl');
          if (lbl) lbl.textContent = isZh ? c.zh : c.en;
        });
      }
    }

    // Snooker concede button
    const concedeSig = `${Boolean(hud.canConcede)}:${lang}`;
    if (concedeSig !== this.lastConcedeSig) {
      this.lastConcedeSig = concedeSig;
      this.concedeBtn.classList.toggle('hidden', !hud.canConcede);
      this.concedeBtn.textContent = isZh ? '超分认输 (Concede)' : 'Concede Frame';
    }

    // Top control pills
    const assistLabel = `T ${this.formatAssist(settings.aimAssist, isZh)}`;
    if (assistLabel !== this.lastAssistText) {
      this.lastAssistText = assistLabel;
      this.assistBtn.textContent = assistLabel;
    }
    const strokeLabel =
      settings.strokeMode === 'vp4_stroke'
        ? isZh
          ? 'M · VP4 推拉出杆'
          : 'M · VP4 Stroke'
        : isZh
          ? 'M · 蓄力条击球'
          : 'M · Charge Bar';
    if (strokeLabel !== this.lastStrokeText) {
      this.lastStrokeText = strokeLabel;
      this.strokeModeBtn.textContent = strokeLabel;
    }
    if (lang !== this.lastNavLang) {
      this.lastNavLang = lang;
      this.lobbyBtn.textContent = isZh ? '模式大厅' : 'Modes';
      this.lobbyBtn.title = isZh ? '切换游戏模式 / 返回大厅' : 'Switch game mode / Open Mode Lobby';
      this.menuBtn.textContent = isZh ? '设置 (Esc)' : 'Menu (Esc)';
    }

    const quickLabel = isZh ? '出杆' : 'Shoot';
    if (quickLabel !== this.lastQuickShotText) {
      this.lastQuickShotText = quickLabel;
      this.quickShotBtn.textContent = quickLabel;
    }

    // Power / stroke meter & adjustable cap readout
    const limitPct = Math.round(Math.max(0.12, Math.min(1, cueState.powerLimit)) * 100);
    const activeRatio =
      cueState.isCharging || cueState.isStroking
        ? cueState.chargeRatio
        : settings.strokeMode === 'vp4_stroke'
          ? Math.min(cueState.powerLimit, cueState.lastStrikePowerNorm)
          : cueState.powerLimit;
    const pct = Math.round(Math.max(0, Math.min(1, activeRatio)) * 100);
    if (pct !== this.lastPowerPct) {
      this.lastPowerPct = pct;
      this.powerFillEl.style.height = `${pct}%`;
    }
    if (limitPct !== this.lastPowerLimitPct) {
      this.lastPowerLimitPct = limitPct;
      this.powerCapLineEl.style.bottom = `${limitPct}%`;
      for (const btn of this.powerPresetBtns) {
        const v = Math.round(Number(btn.dataset.pwr) * 100);
        btn.classList.toggle('active', Math.abs(v - limitPct) <= 4);
      }
    }
    const speedVal = powerNormToSpeed(activeRatio).toFixed(1);
    const readout = `${pct}% · ${speedVal}m/s`;
    if (readout !== this.lastPowerReadout) {
      this.lastPowerReadout = readout;
      this.powerReadoutEl.textContent = readout;
    }
    // Elevation & Spin ball (shows actual physical cue angle when raised by rail/ball clearance)
    const dispElev = Math.max(cueState.elevationDeg, cueState.effectiveElevationDeg);
    const liftTag =
      cueState.effectiveElevationDeg > cueState.elevationDeg + 0.4
        ? cueState.elevationBlockedBy === 'ball'
          ? isZh
            ? '(架)'
            : '(B)'
          : isZh
            ? '(库)'
            : '(R)'
        : '';
    const elevText = isZh
      ? `俯角 ${dispElev.toFixed(1)}°${liftTag}`
      : `Elev ${dispElev.toFixed(1)}°${liftTag}`;
    if (elevText !== this.lastElevText) {
      this.lastElevText = elevText;
      this.elevValueEl.textContent = elevText;
    }
    const safeTipR = guide?.safeTipRadius ?? 0.78;
    if (
      Math.abs(cueState.tipX - this.lastTipX) > 0.004 ||
      Math.abs(cueState.tipY - this.lastTipY) > 0.004 ||
      Math.abs(safeTipR - this.lastSafeTipR) > 0.004
    ) {
      this.lastTipX = cueState.tipX;
      this.lastTipY = cueState.tipY;
      this.lastSafeTipR = safeTipR;
      this.drawSpinBall(cueState.tipX, cueState.tipY, safeTipR);
    }

    // Equipment Strip (Cue Kit + Chalk Wear) & Straightness Toast
    if (guide) {
      const chalkPct = Math.round(guide.chalkLevel * 100);
      const isAutoChalk = settings.chalkWearMode === 'auto';
      const cueProf = CUE_PROFILES[guide.activeCue];
      const cueText =
        hud.mode === 'snooker'
          ? isZh
            ? '斯诺克杆'
            : 'Snooker Cue'
          : isZh
            ? `F ${cueProf.labelZh}`
            : `F ${cueProf.labelEn}`;
      const chalkText = isAutoChalk
        ? isZh
          ? '巧粉 自动'
          : 'Chalk Auto'
        : isZh
          ? `K 巧粉 ${chalkPct}%`
          : `K Chalk ${chalkPct}%`;
      const sb = guide.straightnessBadge;
      const equipSig = `${cueText}|${chalkText}|${chalkPct}|${isAutoChalk}|${guide.showJumpPrompt}|${guide.hasLastShot}|${guide.phase}|${sb ? sb.textZh + sb.warn : ''}`;
      if (equipSig !== this.lastEquipSig) {
        this.lastEquipSig = equipSig;
        this.cueKitBtn.textContent = cueText;
        this.cueKitBtn.classList.toggle('muted', hud.mode === 'snooker');
        this.chalkBtn.textContent = chalkText;
        this.chalkBtn.classList.toggle('muted', isAutoChalk);
        this.chalkBtn.classList.toggle('chalk-low', !isAutoChalk && chalkPct < 45 && chalkPct >= 20);
        this.chalkBtn.classList.toggle('chalk-crit', !isAutoChalk && chalkPct < 20);

        this.jumpPromptBtn.classList.toggle('hidden', !guide.showJumpPrompt);
        this.jumpPromptBtn.textContent = isZh ? '按 F 切换跳球杆' : 'Press F for Jump Cue';

        const showReplayPill =
          guide.hasLastShot && guide.phase !== 'REPLAYING' && guide.phase !== 'SIMULATING' && guide.phase !== 'MENU';
        this.replayPillBtn.classList.toggle('hidden', !showReplayPill);
        this.replayPillBtn.textContent = isZh ? '⏪ 回放 (P)' : '⏪ Replay (P)';

        if (sb) {
          this.straightnessToastEl.textContent = isZh ? sb.textZh : sb.textEn;
          this.straightnessToastEl.classList.toggle('warn', sb.warn);
          this.straightnessToastEl.classList.remove('hidden');
        } else {
          this.straightnessToastEl.classList.add('hidden');
        }
      }

      // Replay control bar
      const rep = guide.replay;
      const repSig = rep && rep.active ? `${rep.paused}:${rep.rate}:${rep.camMode}:${lang}` : 'off';
      if (repSig !== this.lastReplayBarSig) {
        this.lastReplayBarSig = repSig;
        if (!rep || !rep.active) {
          this.replayBarEl.classList.add('hidden');
        } else {
          this.replayBarEl.classList.remove('hidden');
          this.replayBarEl.innerHTML = `
            <span class="replay-dot">● ${isZh ? '回放' : 'REPLAY'} ${rep.rate}×</span>
            <button class="replay-btn" id="r-pause">${rep.paused ? (isZh ? '▶ 继续' : '▶ Play') : (isZh ? '⏸ 暂停' : '⏸ Pause')}</button>
            <button class="replay-btn" id="r-slow">[ -</button>
            <button class="replay-btn" id="r-fast">+ ]</button>
            <button class="replay-btn ${rep.camMode === 'replay_stance' ? 'active' : ''}" data-rcam="replay_stance">${isZh ? '1 击球' : '1 Stance'}</button>
            <button class="replay-btn ${rep.camMode === 'replay_pocket' ? 'active' : ''}" data-rcam="replay_pocket">${isZh ? '2 袋口' : '2 Pocket'}</button>
            <button class="replay-btn ${rep.camMode === 'replay_overhead' ? 'active' : ''}" data-rcam="replay_overhead">${isZh ? '3 俯视' : '3 Top'}</button>
            <button class="replay-btn" id="r-exit">${isZh ? '退出 (P)' : 'Exit (P)'}</button>
          `;
          this.replayBarEl.querySelector('#r-pause')?.addEventListener('click', () => this.cb.onReplayPauseToggle());
          this.replayBarEl.querySelector('#r-slow')?.addEventListener('click', () => this.cb.onReplayRateStep(-1));
          this.replayBarEl.querySelector('#r-fast')?.addEventListener('click', () => this.cb.onReplayRateStep(1));
          this.replayBarEl.querySelector('#r-exit')?.addEventListener('click', () => this.cb.onToggleReplay());
          this.replayBarEl.querySelectorAll<HTMLButtonElement>('[data-rcam]').forEach((b) => {
            b.addEventListener('click', () => this.cb.onReplayCameraSelect(b.dataset.rcam as ReplayCameraMode));
          });
        }
      }

      // Practice Sandbox / Drill Bar
      const prac = guide.practice;
      const pracSig =
        prac && prac.sessionKind !== 'match' && guide.phase !== 'REPLAYING'
          ? `${prac.sessionKind}|${prac.undoCount}|${prac.layoutEditing}|${prac.drillProgressZh ?? ''}|${lang}`
          : 'off';
      if (pracSig !== this.lastPracticeBarSig) {
        this.lastPracticeBarSig = pracSig;
        if (!prac || prac.sessionKind === 'match' || guide.phase === 'REPLAYING') {
          this.practiceBarEl.classList.add('hidden');
        } else if (prac.sessionKind === 'practice') {
          this.practiceBarEl.classList.remove('hidden');
          this.practiceBarEl.innerHTML = `
            <span class="practice-badge">● ${isZh ? '自由练习沙盒' : 'PRACTICE SANDBOX'}</span>
            <button class="practice-btn ${prac.layoutEditing ? 'active' : ''}" id="p-layout">${prac.layoutEditing ? (isZh ? '✓ 完成摆球 (L)' : '✓ Done Layout (L)') : isZh ? 'L 拖拽摆球' : 'L Layout Editor'}</button>
            <button class="practice-btn" id="p-undo" ${prac.undoCount === 0 ? 'disabled' : ''}>${isZh ? `U 撤回重打 (${prac.undoCount})` : `U Undo (${prac.undoCount})`}</button>
            <button class="practice-btn" id="p-setups">${isZh ? '保存/载入球型' : 'Setups & JSON'}</button>
            <button class="practice-btn" id="p-brush">${isZh ? '🧹 刷台' : '🧹 Brush'}</button>
            <button class="practice-btn" id="p-reset">${isZh ? '重新开局摆球' : 'Re-Rack'}</button>
          `;
          this.practiceBarEl.querySelector('#p-layout')?.addEventListener('click', () => this.cb.onToggleLayoutEdit());
          this.practiceBarEl.querySelector('#p-undo')?.addEventListener('click', () => this.cb.onUndoShot());
          this.practiceBarEl.querySelector('#p-setups')?.addEventListener('click', () => this.cb.onOpenSetupsModal());
          this.practiceBarEl.querySelector('#p-brush')?.addEventListener('click', () => this.cb.onBrushCloth());
          this.practiceBarEl.querySelector('#p-reset')?.addEventListener('click', () => this.cb.onResetPracticeOrDrill());
        } else {
          this.practiceBarEl.classList.remove('hidden');
          const title = isZh ? prac.drillTitleZh ?? '' : prac.drillTitleEn ?? '';
          const prog = isZh ? prac.drillProgressZh ?? '' : prac.drillProgressEn ?? '';
          this.practiceBarEl.innerHTML = `
            <span class="practice-badge">★ ${title} · ${prog}</span>
            <button class="practice-btn" id="p-undo" ${prac.undoCount === 0 ? 'disabled' : ''}>${isZh ? `U 重打此杆 (${prac.undoCount})` : `U Retry (${prac.undoCount})`}</button>
            <button class="practice-btn" id="p-reset">${isZh ? '重开本关' : 'Restart Drill'}</button>
            <button class="practice-btn" id="p-drills">${isZh ? '全部 9 关' : 'All 9 Drills'}</button>
          `;
          this.practiceBarEl.querySelector('#p-undo')?.addEventListener('click', () => this.cb.onUndoShot());
          this.practiceBarEl.querySelector('#p-reset')?.addEventListener('click', () => this.cb.onResetPracticeOrDrill());
          this.practiceBarEl.querySelector('#p-drills')?.addEventListener('click', () => this.cb.onOpenDrillsModal());
        }
      }

      // 45s Shot Clock + 1x 30s Extension pill
      const mc = guide.match;
      const showClock =
        Boolean(mc?.shotClockEnabled) &&
        guide.practice?.sessionKind === 'match' &&
        guide.phase !== 'MENU' &&
        guide.phase !== 'FRAME_OVER';
      const secWhole = Math.max(0, Math.ceil(mc?.shotClockSec ?? 45));
      const clockSig = showClock ? `${secWhole}|${mc?.extensionAvailable}|${lang}` : 'off';
      if (clockSig !== this.lastClockSig) {
        this.lastClockSig = clockSig;
        if (!showClock) {
          this.shotClockWrapEl.classList.add('hidden');
        } else {
          const isUrgent = secWhole <= 10;
          this.shotClockWrapEl.classList.remove('hidden');
          this.shotClockWrapEl.innerHTML = `
            <span class="clock-pill ${isUrgent ? 'urgent' : ''}">⏱ ${secWhole}s</span>
            ${
              mc?.extensionAvailable
                ? `<button class="clock-ext-btn" id="hud-clock-ext">+30s ${isZh ? '延时 (I)' : 'Ext (I)'}</button>`
                : ''
            }
          `;
          this.shotClockWrapEl.querySelector('#hud-clock-ext')?.addEventListener('click', () => {
            this.cb.onUseShotClockExtension();
          });
        }
      }

      // Milestone unlock celebration toast
      const mt = guide.milestoneToast;
      const mtSig = mt ? `${mt.icon}|${mt.titleZh}|${lang}` : 'off';
      if (mtSig !== this.lastMilestoneSig) {
        this.lastMilestoneSig = mtSig;
        if (!mt) {
          this.milestoneToastEl.classList.add('hidden');
        } else {
          this.milestoneToastEl.classList.remove('hidden');
          this.milestoneToastEl.textContent = `${mt.icon} ${isZh ? `成就解锁：${mt.titleZh}` : `Milestone Unlocked: ${mt.titleEn}`}`;
        }
      }
    }

    // Contextual bottom-left compact keybinds (always surfaces Y overhead & V walk views!)
    const isReplay = guide?.phase === 'REPLAYING';
    const isLayout = guide?.phase === 'LAYOUT_EDIT';
    const isSighting = guide?.cameraMode === 'target_sight';
    const isOverhead = guide?.cameraMode === 'overhead';
    const isWalk = guide?.cameraMode === 'walk';
    const isPractice = guide?.practice && guide.practice.sessionKind !== 'match';
    const hintsText = isLayout
      ? isZh
        ? '摆球编辑模式：左键拖曳任意球 · 右键隐藏/恢复目标球 · L 键完成回到瞄准'
        : 'Layout Editor: LMB Drag Any Ball · RMB Remove/Restore Object Ball · L Done'
      : isReplay
        ? isZh
          ? '回放模式：Space 暂停 · [/] 调速 · 1 击球 / 2 袋口 / 3 俯视 · 右键环绕 · P/Esc 退出'
          : 'Replay: Space Pause · [/] Speed · 1 Stance / 2 Pocket / 3 Top · RMB Orbit · P/Esc Exit'
        : isSighting
          ? isZh
            ? '目标球看线（瞄准已锁定）：Tab 切袋口 · N 切目标球 · 鼠标环绕 · Y 俯视 · V 绕桌 · C/G 回瞄准'
            : 'Target Sight (Aim Locked): Tab Pocket · N Ball · Orbit · Y Top · V Walk · C/G Return'
          : isOverhead
            ? isZh
              ? '俯视全桌：滚轮/Z/X 缩放 · V 绕桌环视 · Y/C 回趴低瞄准'
              : 'Overhead View: Wheel/Z/X Zoom · V Walk Orbit · Y/C Return to Stance'
            : isWalk
              ? isZh
                ? '绕桌环视：鼠标/右键环绕 · 滚轮/Z/X 缩放 · Y 俯视全桌 · V/C 回趴低瞄准'
                : 'Walk View: Mouse/RMB Orbit · Wheel/Z/X Zoom · Y Overhead · V/C Return to Stance'
              : isPractice
                ? isZh
                  ? '左键/S 出杆 · Y 俯视全桌 · V 绕桌环视 · G 看球 · U 撤回 · L 摆球 · P 回放 · F 切杆 · K 擦粉'
                  : 'LMB/S Stroke · Y Overhead · V Walk · G Sight · U Undo · L Layout · P Replay · F Cue · K Chalk'
                : isZh
                  ? settings.strokeMode === 'vp4_stroke'
                    ? '左键/S 推拉 · Y 俯视全桌 · V 绕桌环视 · G 看球 · F 切杆 · K 擦粉 · P 回放 · E 塞球 · H 规则'
                    : '左键/S/Space 蓄力 · Y 俯视全桌 · V 绕桌环视 · G 看球 · F 切杆 · K 擦粉 · P 回放 · E 塞球 · H 规则'
                  : settings.strokeMode === 'vp4_stroke'
                    ? 'LMB/S Stroke · Y Overhead · V Walk · G Sight · F Cue · K Chalk · P Replay · E Spin · H Rules'
                    : 'LMB/S/Space Charge · Y Overhead · V Walk · G Sight · F Cue · K Chalk · P Replay · E Spin · H Rules';
    if (hintsText !== this.lastHintsText) {
      this.lastHintsText = hintsText;
      this.hintBarEl.textContent = hintsText;
    }
  }

  private hexStr(hex: number): string {
    return `#${hex.toString(16).padStart(6, '0')}`;
  }

  private renderMiniBall(ball: BallState, mode: GameMode, emphasis: boolean = false): string {
    const color = this.hexStr(ball.colorHex);
    const cls = `mini-ball${emphasis ? ' emphasis' : ''}`;
    if (mode === 'snooker') {
      const pts = ball.kind === 'red' ? '1' : String(ball.number);
      const darkText = ball.number === 2;
      return `<span class="${cls} snooker-dot${darkText ? ' dark-txt' : ''}" style="background:${color}" title="${this.formatBallName(ball, mode, this.lastLang === 'zh')}">${pts}</span>`;
    }
    const isStripe = ball.number >= 9 && ball.number <= 15;
    if (isStripe) {
      return `<span class="${cls} stripe" style="--ball-col:${color}"><i class="num">${ball.number}</i></span>`;
    }
    return `<span class="${cls} solid" style="--ball-col:${color}"><i class="num">${ball.number}</i></span>`;
  }

  private formatBallName(ball: BallState, mode: GameMode, isZh: boolean): string {
    if (mode === 'snooker') {
      if (ball.kind === 'red') return isZh ? '红球 (1分)' : 'Red (1pt)';
      const names: Record<number, [string, string]> = {
        2: ['黄球 (2分)', 'Yellow (2pt)'],
        3: ['绿球 (3分)', 'Green (3pt)'],
        4: ['棕球 (4分)', 'Brown (4pt)'],
        5: ['蓝球 (5分)', 'Blue (5pt)'],
        6: ['粉球 (6分)', 'Pink (6pt)'],
        7: ['黑球 (7分)', 'Black (7pt)'],
      };
      const pair = names[ball.number];
      return pair ? (isZh ? pair[0] : pair[1]) : `#${ball.number}`;
    }
    if (ball.number === 8 && mode === 'chinese8') return isZh ? '黑8' : '8-Ball';
    if (mode === 'chinese8') {
      if (ball.number <= 7) return isZh ? `${ball.number}号全色球` : `Solid #${ball.number}`;
      return isZh ? `${ball.number}号花色球` : `Stripe #${ball.number}`;
    }
    return isZh ? `${ball.number}号球` : `#${ball.number} Ball`;
  }

  private buildTargetGuideHtml(hud: HudSnapshot, guide: HudGuideContext, isZh: boolean): string {
    const activeBalls = guide.balls.filter((b) => b.active && !b.pocketed && b.id !== 0);
    const legalSet = new Set<number>(hud.legalTargetIds);
    const legalBalls = activeBalls
      .filter((b) => legalSet.has(b.id))
      .sort((a, b) => a.number - b.number);

    let ballsIconsHtml = '';
    let actionHint = '';

    if (hud.mode === 'chinese8') {
      const activeGroup = hud.players[hud.activePlayer].group;
      const isEngineBreak = guide.isBreakShot || hud.targetDescriptionEn.startsWith('Break');
      if (isEngineBreak) {
        const head = activeBalls.find((b) => b.number === 1) ?? legalBalls[0];
        ballsIconsHtml = head ? this.renderMiniBall(head, 'chinese8', true) : '';
        actionHint = isZh
          ? '开球：大力击打球堆（需至少4颗球碰库或进球）'
          : 'Break: Hit rack firmly (4+ rails or pot)';
      } else if (activeGroup === 'open') {
        const exSolid = legalBalls.find((b) => b.number <= 7);
        const exStripe = legalBalls.find((b) => b.number >= 9);
        ballsIconsHtml =
          (exSolid ? this.renderMiniBall(exSolid, 'chinese8') : '') +
          (exStripe ? this.renderMiniBall(exStripe, 'chinese8') : '');
        actionHint = isZh
          ? '未分花色：可打任意全色(1-7)或花色(9-15)，先打进哪组即归属己方'
          : 'Open Table: Pot any Solid (1-7) or Stripe (9-15) to claim your group';
      } else if (activeGroup === 'solid' || activeGroup === 'stripe') {
        ballsIconsHtml = legalBalls.map((b) => this.renderMiniBall(b, 'chinese8')).join('');
        actionHint =
          activeGroup === 'solid'
            ? isZh
              ? `先碰全色球 (剩${legalBalls.length}颗)，清完后打黑8`
              : `Hit Solids first (${legalBalls.length} left), then 8-Ball`
            : isZh
              ? `先碰花色球 (剩${legalBalls.length}颗)，清完后打黑8`
              : `Hit Stripes first (${legalBalls.length} left), then 8-Ball`;
      } else {
        const eight = legalBalls.find((b) => b.number === 8);
        ballsIconsHtml = eight ? this.renderMiniBall(eight, 'chinese8', true) : '';
        actionHint = isZh
          ? '决胜黑8：瞄准目标袋（可点击袋口指袋）打进即获胜'
          : '8-Ball for win: Aim or click target pocket to call shot';
      }
    } else if (hud.mode === 'nineBall') {
      const lowest = legalBalls[0];
      if (hud.targetDescriptionEn.includes('Push Out')) {
        actionHint = isZh
          ? '推杆 (Push Out)：本杆可打任意球或轻推防守，对手可决定接打或退回'
          : 'Push Out: Hit any ball or play safe; opponent chooses to play or pass back';
      } else if (lowest) {
        const remainingOrder = activeBalls
          .slice()
          .sort((a, b) => a.number - b.number);
        const tail = remainingOrder
          .filter((b) => b.id !== lowest.id)
          .slice(0, 4)
          .map((b) => `<span class="seq-num">${b.number}</span>`)
          .join('<span class="seq-arr">›</span>');
        ballsIconsHtml =
          this.renderMiniBall(lowest, 'nineBall', true) +
          (tail ? `<span class="seq-arr">→</span>${tail}` : '');
        actionHint = isZh
          ? `必须先碰最小号 ${lowest.number}号球（任意合法球借下9号直接胜）`
          : `Must hit lowest #${lowest.number} first (combo/pot 9-Ball wins)`;
      }
    } else {
      // Snooker 15-Red
      const reds = legalBalls.filter((b) => b.kind === 'red');
      const colors = legalBalls.filter((b) => b.kind !== 'red');
      if (hud.isFreeBall) {
        ballsIconsHtml = legalBalls.slice(0, 6).map((b) => this.renderMiniBall(b, 'snooker')).join('');
        actionHint = isZh
          ? '自由球 (Free Ball)：可指定任意彩球当作红球击打'
          : 'Free Ball: Hit any color as a Red';
      } else if (reds.length > 0 && colors.length === 0) {
        ballsIconsHtml = `${this.renderMiniBall(reds[0], 'snooker', true)}<span class="red-count">×${reds.length}</span>`;
        actionHint = isZh
          ? `先打红球 (1分，剩${reds.length}颗)，打进后下一杆打任意彩球`
          : `Hit Red (1pt, ${reds.length} left), then any Color`;
      } else if (hud.needsColorNomination) {
        ballsIconsHtml = colors.map((b) => this.renderMiniBall(b, 'snooker', b.number === hud.nominatedColorNumber)).join('');
        actionHint = isZh
          ? '红球已进！任选彩球得分（2-7分），打进后彩球复位再打红球'
          : 'Color On! Pot any color (2-7 pts); it re-spots while reds remain';
      } else if (colors.length > 0) {
        const nextColor = colors[0];
        ballsIconsHtml = this.renderMiniBall(nextColor, 'snooker', true);
        actionHint = isZh
          ? `顺序清彩：必须先碰 ${this.formatBallName(nextColor, 'snooker', true)}（黄→绿→棕→蓝→粉→黑）`
          : `Clear Colors in order: Hit ${this.formatBallName(nextColor, 'snooker', false)}`;
      }
    }

    // Live aim lock / foul warning pill
    let statusPillHtml = '';
    if (guide.isAITurn || guide.phase === 'AI_THINKING') {
      statusPillHtml = `<span class="aim-pill info">${isZh ? '对手击球中…' : 'AI Turn…'}</span>`;
    } else if (guide.phase === 'BALL_IN_HAND') {
      const areaZh =
        hud.ballInHand === 'd_zone'
          ? 'D区内'
          : hud.ballInHand === 'behind_head_string'
            ? '开球线后'
            : '台面任意绿色区';
      const areaEn =
        hud.ballInHand === 'd_zone'
          ? 'inside D-zone'
          : hud.ballInHand === 'behind_head_string'
            ? 'behind head string'
            : 'anywhere green';
      statusPillHtml = `<span class="aim-pill info">${
        isZh ? `自由球：拖动白球至${areaZh}并点击确认` : `Ball in Hand: Place ${areaEn} & click`
      }</span>`;
    } else if (guide.aimedBallId !== null) {
      const aimedBall = guide.balls.find((b) => b.id === guide.aimedBallId);
      if (aimedBall) {
        const bName = this.formatBallName(aimedBall, hud.mode, isZh);
        const isLegal = legalSet.has(aimedBall.id);
        if (isLegal) {
          const pocketNote =
            guide.predictedPocketIndex !== null
              ? isZh
                ? ` → 预计进 #${guide.predictedPocketIndex + 1} 袋`
                : ` → Pocket #${guide.predictedPocketIndex + 1}`
              : '';
          statusPillHtml = `<span class="aim-pill legal">✓ ${
            isZh ? `合法目标：${bName}${pocketNote}` : `Legal: ${bName}${pocketNote}`
          }</span>`;
        } else {
          statusPillHtml = `<span class="aim-pill illegal">⚠ ${
            isZh ? `犯规预警：先碰 ${bName} 会犯规！` : `Foul Warning: Hitting ${bName} first is a foul!`
          }</span>`;
        }
      }
    }

    // Live Double-Hit pre-strike warning & Snooker Touching Ball badge
    const extraPills: string[] = [];
    if (!guide.isAITurn && (guide.phase === 'AIMING' || guide.phase === 'STROKE')) {
      if (hud.mode === 'snooker' && guide.touchingBallIds && guide.touchingBallIds.length > 0) {
        const touchingLegal = guide.touchingBallIds.some((id) => legalSet.has(id));
        if (touchingLegal) {
          extraPills.push(
            `<span class="aim-pill info">${
              isZh
                ? '● 贴球 (Touching Ball)：请朝远离方向击打，自动计合法首碰'
                : '● Touching Ball: Play away without moving it (counts as contact)'
            }</span>`
          );
        }
      }
      if (guide.doubleHitMinElevDeg && guide.doubleHitMinElevDeg > 0) {
        extraPills.push(
          `<span class="aim-pill illegal">⚠ ${
            isZh
              ? `连击风险：按 B 抬杆至 ≥${guide.doubleHitMinElevDeg}° 或偏切出杆`
              : `Double-Hit Risk: Elevate ≥${guide.doubleHitMinElevDeg}° (B) or cut away`
          }</span>`
        );
      }
    }
    const allStatusHtml = [statusPillHtml, ...extraPills].filter(Boolean).join('');

    return `
      <div class="tg-main">
        <span class="tg-label">${isZh ? '下一步' : 'NEXT'}</span>
        <div class="tg-balls">${ballsIconsHtml}</div>
        <span class="tg-text">${actionHint}</span>
      </div>
      ${allStatusHtml ? `<div class="tg-status" style="gap:6px;flex-wrap:wrap;justify-content:center">${allStatusHtml}</div>` : ''}
    `;
  }

  private buildRulesDrawerHtml(mode: GameMode, isZh: boolean): string {
    if (mode === 'chinese8') {
      return isZh
        ? `
          <div class="rules-head"><span>中式八球规则速览</span><button id="hud-rules-close">✕</button></div>
          <ul>
            <li><b>台面光环提示</b>：桌面<span class="hl-green">绿色/金色光环</span>标出你本杆合法可击打的目标球；瞄准错球时辅助线和光环会变<span class="hl-red">红色预警</span>。</li>
            <li><b>开球与分花色</b>：开球需至少4颗球碰库或进球。开球后为开放球局，先合法打进<b>全色(1-7)</b>或<b>花色(9-15)</b>即确定己方目标组。</li>
            <li><b>获胜方式</b>：清光己方7颗球后，击打<b>黑8</b>并送入指定袋口即可赢下本局（可直接瞄准自动指袋，或点击袋口手动指定）。</li>
            <li><b>常见犯规</b>：首碰对手球/黑8、未碰任何球、白球落袋均判犯规，对手获<b>全台自由球</b>；提前误进黑8或打黑8时白球落袋直接判负。</li>
          </ul>`
        : `
          <div class="rules-head"><span>Chinese 8-Ball Quick Rules</span><button id="hud-rules-close">✕</button></div>
          <ul>
            <li><b>Table Halos</b>: <span class="hl-green">Green/gold rings</span> mark your legal target balls; aiming at an illegal ball turns the guide <span class="hl-red">red</span>.</li>
            <li><b>Break & Groups</b>: Legal break needs 4+ rails or a pot. First post-break legal pot claims <b>Solids (1-7)</b> or <b>Stripes (9-15)</b>.</li>
            <li><b>Winning</b>: Clear your 7 balls, then pocket the <b>8-Ball</b> into your called pocket (auto-called by aim or click a pocket).</li>
            <li><b>Fouls</b>: Wrong first contact, no contact, or scratch grants opponent <b>Ball-in-Hand</b>; early 8-Ball or scratch on 8 loses frame.</li>
          </ul>`;
    }
    if (mode === 'nineBall') {
      return isZh
        ? `
          <div class="rules-head"><span>美式 9 球规则速览</span><button id="hud-rules-close">✕</button></div>
          <ul>
            <li><b>唯一目标</b>：每杆都<b>必须首先碰触台面上号码最小的球</b>（桌面金色光环已为你标出当前最小号球）。</li>
            <li><b>获胜方式</b>：合法击球后将<b>9号球</b>送入袋口即直接获胜——既可以按 1→9 依次清台，也可以先碰最小号球后<b>借力传进9号球</b>提前赢局！</li>
            <li><b>Push Out 推杆</b>：合法开球未进球后，接球方可选择推杆（可打任意球做安全球，对手决定接打或退回）。</li>
            <li><b>犯规处罚</b>：未先碰最小号球、白球落袋均送对手<b>全台自由球</b>；单人<b>连续犯规 3 次</b>直接判负。</li>
          </ul>`
        : `
          <div class="rules-head"><span>American 9-Ball Quick Rules</span><button id="hud-rules-close">✕</button></div>
          <ul>
            <li><b>Target Ball</b>: You must always hit the <b>lowest-numbered ball</b> on the table first (highlighted with a gold halo).</li>
            <li><b>Winning</b>: Legally pocketing the <b>9-Ball</b> wins immediately — either after clearing 1→8 or via a legal combo/carom off the lowest ball!</li>
            <li><b>Push Out</b>: After a legal dry break, the incoming player may Push Out (hit anywhere; opponent plays or passes back).</li>
            <li><b>Fouls</b>: Wrong first contact or scratch grants <b>Ball-in-Hand</b>; <b>3 consecutive fouls</b> immediately lose the rack.</li>
          </ul>`;
    }
    return isZh
      ? `
        <div class="rules-head"><span>斯诺克 15 红规则速览</span><button id="hud-rules-close">✕</button></div>
        <ul>
          <li><b>红彩交替</b>：先击打<b>红球 (1分)</b>；打进红球后，下一杆任选一颗<b>彩球 (黄2 绿3 棕4 蓝5 粉6 黑7)</b>击打得分（按 1-6 或点顶部彩球条指定）。</li>
          <li><b>彩球复位</b>：台面还有红球时，打进的彩球会自动<b>放回原置球点</b>，然后继续打红球。</li>
          <li><b>顺序清彩</b>：15颗红球全部清完后，必须按<b>黄(2)→绿(3)→棕(4)→蓝(5)→粉(6)→黑(7)</b>顺序打进，不再复位；分数高者胜（平分则争黑加赛）。</li>
          <li><b>犯规与自由球</b>：误碰错球、漏球或白球落袋将给对手罚 <b>4~7 分</b>；若被做斯诺克无法直打目标球，对手可选择让你重打或激活<b>自由球</b>。</li>
        </ul>`
      : `
        <div class="rules-head"><span>Snooker 15-Red Quick Rules</span><button id="hud-rules-close">✕</button></div>
        <ul>
          <li><b>Red → Color</b>: Pot a <b>Red (1pt)</b> first, then nominate & pot any <b>Color (Y2 G3 Br4 Bl5 P6 Bk7)</b> using keys 1-6 or the top bar.</li>
          <li><b>Re-Spotting</b>: While reds remain, potted colors return to their spots and you switch back to Reds.</li>
          <li><b>Clearing Colors</b>: Once all 15 reds are gone, pot colors in strict order <b>Yellow → Green → Brown → Blue → Pink → Black</b>; highest score wins.</li>
          <li><b>Fouls & Snookers</b>: Wrong contact or scratch awards opponent <b>4–7 pts</b>; if snookered after a foul, opponent may force replay or play a <b>Free Ball</b>.</li>
        </ul>`;
  }

  private formatAssist(level: AimAssistLevel, isZh: boolean): string {
    if (level === 'full') return isZh ? '全轨迹' : 'Full Track';
    if (level === 'ghost') return isZh ? '假想球' : 'Ghost Ball';
    return isZh ? '无辅助' : 'Assist Off';
  }

  private drawSpinBall(tipX: number, tipY: number, safeTipR: number = 0.78): void {
    const ctx = this.spinCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.spinCanvas.width;
    const h = this.spinCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const R = w * 0.42;

    ctx.clearRect(0, 0, w, h);

    // Shaded ivory cue ball
    const grad = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
    grad.addColorStop(0, '#fffdf7');
    grad.addColorStop(0.75, '#ece4d0');
    grad.addColorStop(1, '#b8ad94');
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(201, 156, 74, 0.7)';
    ctx.stroke();

    // Crosshairs
    ctx.strokeStyle = 'rgba(30, 30, 35, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - R, cy);
    ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R);
    ctx.lineTo(cx, cy + R);
    ctx.stroke();

    // Dynamic miscue boundary ring (visibly shrinks as Chalk wears below 45% or on Break/Jump cues!)
    const effSafe = Math.max(0.38, Math.min(0.78, safeTipR));
    const tipNorm = Math.hypot(tipX, tipY);
    const miscueRisk = tipNorm > effSafe;
    const isShrunk = effSafe < 0.72;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, R * effSafe, 0, Math.PI * 2);
    ctx.lineWidth = isShrunk ? 1.6 : 1.1;
    ctx.strokeStyle = miscueRisk
      ? 'rgba(232, 92, 62, 0.95)'
      : isShrunk
        ? 'rgba(232, 154, 42, 0.85)'
        : 'rgba(50, 90, 70, 0.35)';
    ctx.stroke();
    ctx.restore();

    // Tip strike point dot
    const px = cx + tipX * R;
    const py = cy - tipY * R;
    ctx.beginPath();
    ctx.arc(px, py, 6.2, 0, Math.PI * 2);
    ctx.fillStyle = miscueRisk ? '#e64938' : '#1f68a8';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    if (miscueRisk) {
      ctx.fillStyle = '#e64938';
      ctx.font = '700 10px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.lastLang === 'zh' ? '易滑杆' : 'MISCUE', cx, h - 5);
    }
  }
}
