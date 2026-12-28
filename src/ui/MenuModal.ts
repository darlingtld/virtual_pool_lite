import type {
  AIDifficulty,
  AIPace,
  AimAssistLevel,
  ChalkWearMode,
  ClothSpeedSetting,
  CueModelId,
  CueSlot,
  CueTimbreFamily,
  FeltTheme,
  GameMode,
  GameSettings,
  Language,
  OpponentType,
  PendingDecision,
  PlayerStats,
  PocketTightnessSetting,
  RaceTarget,
  RealismPreset,
  SnookerNapMode,
  StrokeMode,
  StrokeStraightnessMode,
  TableConditionPreset,
  VenueId,
} from '../types/game';
import { AI_PERSONAS } from '../ai/aiPersonas';
import { CAREER_TOUR_STOPS } from '../match/careerTour';
import { CAREER_MILESTONES, getPotAccuracyPct } from '../match/MatchStats';
import {
  clampAimAssistForPreset,
  getCueModelsForSlot,
  REALISM_PRESETS,
} from '../physics/cueKit';
import { CORE_DRILLS, type DrillDefinition } from '../practice/drills';
import type { SavedTableSetup } from '../practice/PracticeManager';
import { VENUE_LIST, VENUES } from '../render/venueCatalog';
import { CuePreviewStage, type CuePreviewFocus } from './CuePreviewStage';
import { buildLobbySummary } from './lobbyModel';

export type MenuTab = 'match' | 'career' | 'practice' | 'drills';

export interface MenuCallbacks {
  onApplySettings: (next: GameSettings, restartFrame: boolean) => void;
  onStartQuickMatch: (next: GameSettings) => void;
  onPreviewLobbyMode: (mode: GameMode, language: Language) => void;
  onSelectVenue: (venueId: VenueId) => void;
  onEquipCueModel: (slot: CueSlot, modelId: CueModelId) => void;
  onOpenCueRack: (origin: 'lobby' | 'menu', draft?: GameSettings) => void;
  onCloseCueRack: (origin: 'lobby' | 'menu') => void;
  onPreviewCueStrike: (timbre: CueTimbreFamily) => void;
  onOpenLobby: () => void;
  onOpenMenuTab: (tab: MenuTab, draft: GameSettings) => void;
  onResumeLobby: () => void;
  onStartCareerStop: (stopId: string, next: GameSettings) => void;
  onStartPractice: (next: GameSettings) => void;
  onStartDrill: (drillId: string, next: GameSettings) => void;
  onSaveSetup: (name: string) => void;
  onLoadSetup: (setupId: string) => void;
  onDeleteSetup: (setupId: string) => void;
  onImportSetupJson: (json: string) => boolean;
  onExportSetupJson: (setupId: string) => string;
  onResume: () => void;
  onSelectDecision: (choiceId: string) => void;
  onNextFrame: () => void;
  onRestartDrill: () => void;
}
export class MenuModal {
  private readonly root: HTMLElement;
  private readonly cb: MenuCallbacks;
  private cuePreviewStage: CuePreviewStage | null = null;

  constructor(root: HTMLElement, callbacks: MenuCallbacks) {
    this.root = root;
    this.cb = callbacks;
  }

  private disposeCuePreview(): void {
    if (this.cuePreviewStage) {
      this.cuePreviewStage.dispose();
      this.cuePreviewStage = null;
    }
  }

  public hide(): void {
    this.disposeCuePreview();
    this.root.innerHTML = '';
    this.root.classList.remove('visible');
  }

  public isOpen(): boolean {
    return this.root.classList.contains('visible');
  }

  public showLobby(
    settings: GameSettings,
    stats: PlayerStats,
    canResume: boolean,
    opts?: {
      drillStars?: Record<string, number>;
      clearedCareerStops?: string[];
    }
  ): void {
    this.disposeCuePreview();
    const draft: GameSettings = { ...settings, equippedCues: { ...settings.equippedCues } };
    const drillStars = opts?.drillStars ?? {};
    const clearedStops = opts?.clearedCareerStops ?? [];
    const render = (): void => {
      const zh = draft.language === 'zh';
      const summary = buildLobbySummary(draft.mode, clearedStops, drillStars);
      const modeLabel =
        draft.mode === 'chinese8'
          ? zh
            ? '中式八球'
            : 'Chinese 8-Ball'
          : draft.mode === 'nineBall'
            ? zh
              ? '美式 9 球'
              : 'American 9-Ball'
            : zh
              ? '斯诺克 12ft'
              : 'Snooker 12ft';
      const raceText =
        draft.raceTo === 1 ? (zh ? '单局' : '1 Frame') : zh ? `抢 ${draft.raceTo} 局` : `Race to ${draft.raceTo}`;

      this.root.classList.add('visible');
      this.root.innerHTML = `
        <div class="modal-backdrop lobby-backdrop">
          <div class="modal-card lobby-card">
            <div class="modal-header lobby-header">
              <div>
                <h1 class="brand-title">LeaffishPool</h1>
                <p class="brand-sub">${
                  zh
                    ? '经典胡桃木私人球房 · 选择球台制式与玩法进入游戏'
                    : 'Classic Walnut Lounge · Choose Table & Mode to Play'
                }</p>
              </div>
              <div class="lobby-top-actions">
                ${
                  canResume
                    ? `<button class="btn-secondary lobby-top-btn" id="lobby-resume">${zh ? '继续当前对局 (Esc)' : 'Resume (Esc)'}</button>`
                    : ''
                }
                <button class="lang-toggle lobby-cuerack-btn" id="lobby-cue-rack">${zh ? '球杆房' : 'Cue Rack'}</button>
                <button class="lang-toggle" id="lobby-settings">${zh ? '⚙ 高级设置' : '⚙ Settings'}</button>
                <button class="lang-toggle" id="lobby-lang">${zh ? 'EN / 中文' : '中文 / EN'}</button>
              </div>
            </div>

            <div class="lobby-section-head">
              <span class="sec-label">${zh ? '1. 选择球台与规则制式' : '1. Choose Table & Ruleset'}</span>
              <span class="lobby-hint">${
                canResume
                  ? zh
                    ? '新开局将应用所选制式，继续当前对局则保留原桌面'
                    : 'New match uses selected table; Resume keeps active frame'
                  : zh
                    ? '点击制式可实时预览后方 3D 球桌'
                    : 'Select a ruleset to preview the live 3D table'
              }</span>
            </div>
            <div class="lobby-ruleset-bar">
              <button class="lobby-ruleset-btn ${draft.mode === 'chinese8' ? 'active' : ''}" data-lobby-mode="chinese8">
                <span class="lobby-ruleset-title">${zh ? '中式八球' : 'Chinese 8-Ball'}</span>
                <span class="lobby-ruleset-sub">${zh ? '9 尺圆角窄袋 · 全色/花色 · 黑 8 指袋' : '9ft Tight Round · Solids/Stripes · Call 8'}</span>
              </button>
              <button class="lobby-ruleset-btn ${draft.mode === 'nineBall' ? 'active' : ''}" data-lobby-mode="nineBall">
                <span class="lobby-ruleset-title">${zh ? '美式 9 球' : 'American 9-Ball'}</span>
                <span class="lobby-ruleset-sub">${zh ? '9 尺斜角宽袋 · 最小号首碰 · Push Out' : '9ft Wide Cut · Lowest Ball · Push Out'}</span>
              </button>
              <button class="lobby-ruleset-btn ${draft.mode === 'snooker' ? 'active' : ''}" data-lobby-mode="snooker">
                <span class="lobby-ruleset-title">${zh ? '斯诺克 15 红' : 'Snooker 12ft'}</span>
                <span class="lobby-ruleset-sub">${zh ? '12 尺标准赛台 · 红彩交替 · 清彩争黑' : '12ft Match Table · 15 Reds · Colors'}</span>
              </button>
            </div>
            <div class="lobby-section-head" style="margin-top:12px">
              <span class="sec-label">${zh ? '2. 选择球室场馆（点击实时切换 3D 球房）' : '2. Choose Venue (Live 3D Room Switch)'}</span>
              <span class="lobby-hint">${zh ? VENUES[draft.venueId].nameZh : VENUES[draft.venueId].nameEn}</span>
            </div>
            <div class="lobby-venue-strip">
              ${VENUE_LIST.map(
                (vn) => `
                <button class="lobby-venue-pill ${draft.venueId === vn.id ? 'active' : ''}" data-lobby-venue="${vn.id}" title="${zh ? vn.taglineZh : vn.taglineEn}">
                  <span class="venue-swatch" style="background:${vn.swatchCss}"></span>
                  <span class="venue-pill-text">
                    <span class="venue-pill-name">${zh ? vn.shortZh : vn.shortEn}</span>
                  </span>
                </button>`
              ).join('')}
            </div>

            <div class="lobby-section-head" style="margin-top:12px">
              <span class="sec-label">${zh ? '3. 选择进入模式' : '3. Choose How to Enter'}</span>
              <span class="lobby-hint">${modeLabel} · ${raceText}</span>
            </div>
            <div class="lobby-mode-grid">
              <div class="lobby-mode-card lobby-span-3" id="lobby-card-ai">
                <div class="lobby-card-head">
                  <span class="lobby-badge">${zh ? '单人竞技' : 'Single Player'}</span>
                  <span class="lobby-meta-tag">${zh ? AI_PERSONAS[draft.aiDifficulty].nameZh : AI_PERSONAS[draft.aiDifficulty].nameEn}</span>
                </div>
                <h2 class="lobby-card-title">${zh ? '单人 AI 对战' : 'vs AI Match'}</h2>
                <p class="lobby-card-desc">${
                  zh
                    ? '挑战 4 位具名 AI 球手，可在此直接选定对手档位与抢局赛制。'
                    : 'Face 4 named AI personas with quick opponent and race selection.'
                }</p>
                <div class="lobby-chip-row">
                  <button class="lobby-chip ${draft.aiDifficulty === 'novice' ? 'active' : ''}" data-lobby-ai="novice">${zh ? '阿哲' : 'Leo'}</button>
                  <button class="lobby-chip ${draft.aiDifficulty === 'club' ? 'active' : ''}" data-lobby-ai="club">${zh ? '老陈' : 'Chen'}</button>
                  <button class="lobby-chip ${draft.aiDifficulty === 'pro' ? 'active' : ''}" data-lobby-ai="pro">${zh ? '林飒' : 'Lin'}</button>
                  <button class="lobby-chip ${draft.aiDifficulty === 'master' ? 'active' : ''}" data-lobby-ai="master">${zh ? '顾衡' : 'Gu'}</button>
                </div>
                <div class="lobby-chip-row">
                  <button class="lobby-chip ${draft.raceTo === 1 ? 'active' : ''}" data-lobby-race="1">${zh ? '单局' : '1F'}</button>
                  <button class="lobby-chip ${draft.raceTo === 3 ? 'active' : ''}" data-lobby-race="3">${zh ? '抢3' : 'R3'}</button>
                  <button class="lobby-chip ${draft.raceTo === 5 ? 'active' : ''}" data-lobby-race="5">${zh ? '抢5' : 'R5'}</button>
                </div>
                <div class="lobby-card-actions">
                  <button class="btn-primary lobby-action-btn" id="lobby-start-ai">${zh ? '进入 AI 对战' : 'Start vs AI'}</button>
                </div>
              </div>

              <div class="lobby-mode-card lobby-span-3" id="lobby-card-2p">
                <div class="lobby-card-head">
                  <span class="lobby-badge">${zh ? '双人同屏' : 'Pass & Play'}</span>
                  <span class="lobby-meta-tag">${modeLabel} · ${raceText}</span>
                </div>
                <h2 class="lobby-card-title">${zh ? '本地双人同屏' : 'Local 2-Player'}</h2>
                <p class="lobby-card-desc">${
                  zh
                    ? '两位玩家同机轮流出杆，完整遵循当前所选球台规则、指袋与自由球判罚。'
                    : 'Two players share the table turn by turn with full selected ruleset enforcement.'
                }</p>
                <div class="lobby-chip-row">
                  <button class="lobby-chip ${draft.raceTo === 1 ? 'active' : ''}" data-lobby-race="1">${zh ? '单局' : '1F'}</button>
                  <button class="lobby-chip ${draft.raceTo === 3 ? 'active' : ''}" data-lobby-race="3">${zh ? '抢3' : 'R3'}</button>
                  <button class="lobby-chip ${draft.raceTo === 5 ? 'active' : ''}" data-lobby-race="5">${zh ? '抢5' : 'R5'}</button>
                </div>
                <div class="lobby-card-actions">
                  <button class="btn-primary lobby-action-btn" id="lobby-start-2p">${zh ? '进入双人对战' : 'Start Local 2P'}</button>
                </div>
              </div>

              <div class="lobby-mode-card lobby-span-2" id="lobby-card-career">
                <div class="lobby-card-head">
                  <span class="lobby-badge">${zh ? '生涯巡回' : 'Career Tour'}</span>
                  <span class="lobby-meta-tag">${summary.careerClearedCount}/${summary.careerTotalCount} ${zh ? '站通关' : 'Cleared'}</span>
                </div>
                <h2 class="lobby-card-title">${zh ? '离线生涯巡回赛' : '4-Stop Career Tour'}</h2>
                <p class="lobby-card-desc">${
                  zh
                    ? `${summary.nextCareerStop.venueZh} · ${summary.nextCareerStop.subtitleZh}`
                    : `${summary.nextCareerStop.venueEn} · ${summary.nextCareerStop.subtitleEn}`
                }</p>
                <div class="lobby-card-actions">
                  <button class="btn-primary lobby-action-btn" id="lobby-start-career">${
                    summary.allCareerCleared
                      ? zh
                        ? '重战终极站'
                        : 'Replay Final'
                      : zh
                        ? '挑战当前站'
                        : 'Play Current Stop'
                  }</button>
                  <button class="btn-secondary lobby-action-btn" id="lobby-open-career">${zh ? '全部巡回站' : 'All Stops'}</button>
                </div>
              </div>

              <div class="lobby-mode-card lobby-span-2" id="lobby-card-practice">
                <div class="lobby-card-head">
                  <span class="lobby-badge green">${zh ? '自由沙盒' : 'Sandbox'}</span>
                  <span class="lobby-meta-tag">${modeLabel}</span>
                </div>
                <h2 class="lobby-card-title">${zh ? '自由练习沙盒' : 'Practice Sandbox'}</h2>
                <p class="lobby-card-desc">${
                  zh
                    ? '无回合限制。支持 L 键俯视任意摆球、U 键 10 步撤回重打与 20 槽 JSON 球型存档。'
                    : 'Free shooting with L ball editor, 10-step U undo, and 20 JSON table setups.'
                }</p>
                <div class="lobby-card-actions">
                  <button class="btn-primary lobby-action-btn" id="lobby-start-practice">${zh ? '进入练习沙盒' : 'Enter Sandbox'}</button>
                </div>
              </div>

              <div class="lobby-mode-card lobby-span-2" id="lobby-card-drills">
                <div class="lobby-card-head">
                  <span class="lobby-badge green">${zh ? '专题训练' : 'Skill Drills'}</span>
                  <span class="lobby-meta-tag">★ ${summary.totalDrillStars}/${summary.maxDrillStars}</span>
                </div>
                <h2 class="lobby-card-title">${zh ? '9 关专题训练' : '9 Curated Drills'}</h2>
                <p class="lobby-card-desc">${
                  zh
                    ? `推荐：${summary.recommendedDrill.titleZh}（${summary.recommendedDrill.goalZh}）`
                    : `Suggested: ${summary.recommendedDrill.titleEn} (${summary.recommendedDrill.goalEn})`
                }</p>
                <div class="lobby-card-actions">
                  <button class="btn-primary lobby-action-btn" id="lobby-open-drills">${zh ? '选关列表' : 'Select Drill'}</button>
                  <button class="btn-secondary lobby-action-btn" id="lobby-start-drill">${zh ? '直进推荐关' : 'Quick Drill'}</button>
                </div>
              </div>
            </div>

            <div class="lobby-footer-bar">
              <div class="lobby-quick-prefs">
                <div class="lobby-pref-group">
                  <span class="sec-label">${zh ? '出杆方式' : 'Stroke'}</span>
                  <button class="lobby-chip ${draft.strokeMode === 'vp4_stroke' ? 'active' : ''}" data-lobby-stroke="vp4_stroke">${zh ? 'VP4 推拉' : 'VP4 Push-Pull'}</button>
                  <button class="lobby-chip ${draft.strokeMode === 'charge_bar' ? 'active' : ''}" data-lobby-stroke="charge_bar">${zh ? '蓄力条 (触控板)' : 'Charge Bar'}</button>
                </div>
                <div class="lobby-pref-group">
                  <span class="sec-label">${zh ? '拟真度' : 'Realism'}</span>
                  <button class="lobby-chip ${draft.realismPreset === 'club' ? 'active' : ''}" data-lobby-realism="club">${zh ? '俱乐部' : 'Club'}</button>
                  <button class="lobby-chip ${draft.realismPreset === 'pro_sim' ? 'active' : ''}" data-lobby-realism="pro_sim">${zh ? '职业模拟' : 'Pro Sim'}</button>
                  <button class="lobby-chip ${draft.realismPreset === 'vp4_hardcore' ? 'active' : ''}" data-lobby-realism="vp4_hardcore">${zh ? 'VP4 硬核' : 'Hardcore'}</button>
                </div>
              </div>
              <div class="lobby-mini-stats">
                <span>${zh ? '胜局' : 'Wins'} <b>${stats.framesWon}/${stats.framesPlayed}</b></span>
                <span>${zh ? '累计进球' : 'Pots'} <b>${stats.potsTotal}</b></span>
              </div>
            </div>
          </div>
        </div>
      `;

      this.root.querySelector('#lobby-resume')?.addEventListener('click', () => {
        this.cb.onResumeLobby();
      });
      this.root.querySelector('#lobby-settings')?.addEventListener('click', () => {
        this.cb.onOpenMenuTab('match', draft);
      });
      this.root.querySelector('#lobby-cue-rack')?.addEventListener('click', () => {
        this.cb.onOpenCueRack('lobby', draft);
      });
      this.root.querySelector('#lobby-lang')?.addEventListener('click', () => {
        draft.language = draft.language === 'zh' ? 'en' : 'zh';
        this.cb.onPreviewLobbyMode(draft.mode, draft.language);
        render();
      });

      this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.mode = btn.dataset.lobbyMode as GameMode;
          this.cb.onPreviewLobbyMode(draft.mode, draft.language);
          render();
        });
      });
      this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-venue]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.venueId = btn.dataset.lobbyVenue as VenueId;
          this.cb.onSelectVenue(draft.venueId);
          render();
        });
      });

      this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-ai]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          draft.aiDifficulty = btn.dataset.lobbyAi as AIDifficulty;
          render();
        });
      });

      this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-race]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          draft.raceTo = Number(btn.dataset.lobbyRace) as RaceTarget;
          render();
        });
      });

      this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-stroke]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.strokeMode = btn.dataset.lobbyStroke as StrokeMode;
          render();
        });
      });

      this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-realism]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const preset = btn.dataset.lobbyRealism as Exclude<RealismPreset, 'custom'>;
          const bundle = REALISM_PRESETS[preset];
          draft.realismPreset = preset;
          draft.strokeStraightness = bundle.strokeStraightness;
          draft.chalkWearMode = bundle.chalkWearMode;
          draft.snookerNapMode = bundle.snookerNapMode;
          draft.enforceDoubleHit = bundle.enforceDoubleHit;
          draft.showTargetHalos = bundle.showTargetHalos;
          draft.aimAssist = clampAimAssistForPreset(draft.aimAssist, preset);
          if (preset === 'vp4_hardcore') draft.aimAssist = 'off';
          else if (preset === 'pro_sim' && draft.aimAssist === 'full') draft.aimAssist = 'ghost';
          render();
        });
      });

      this.root.querySelector('#lobby-start-ai')?.addEventListener('click', () => {
        this.hide();
        this.cb.onStartQuickMatch({ ...draft, opponentType: 'ai' });
      });
      this.root.querySelector('#lobby-start-2p')?.addEventListener('click', () => {
        this.hide();
        this.cb.onStartQuickMatch({ ...draft, opponentType: 'local_2p' });
      });
      this.root.querySelector('#lobby-start-career')?.addEventListener('click', () => {
        this.hide();
        this.cb.onStartCareerStop(summary.nextCareerStop.id, draft);
      });
      this.root.querySelector('#lobby-open-career')?.addEventListener('click', () => {
        this.cb.onOpenMenuTab('career', draft);
      });
      this.root.querySelector('#lobby-start-practice')?.addEventListener('click', () => {
        this.hide();
        this.cb.onStartPractice(draft);
      });
      this.root.querySelector('#lobby-open-drills')?.addEventListener('click', () => {
        this.cb.onOpenMenuTab('drills', draft);
      });
      this.root.querySelector('#lobby-start-drill')?.addEventListener('click', () => {
        this.hide();
        this.cb.onStartDrill(summary.recommendedDrill.id, draft);
      });
    };

    render();
  }

  public showCueRack(
    settings: GameSettings,
    origin: 'lobby' | 'menu',
    initialSlot?: CueSlot
  ): void {
    this.disposeCuePreview();
    const draft: GameSettings = { ...settings, equippedCues: { ...settings.equippedCues } };
    let activeSlot: CueSlot = initialSlot ?? (draft.mode === 'snooker' ? 'snookerPlay' : 'poolPlay');
    let inspectedCueId: CueModelId = draft.equippedCues[activeSlot];
    let focus: CuePreviewFocus = 'full';

    const slotLabel = (slot: CueSlot, zh: boolean): string => {
      if (slot === 'poolPlay') return zh ? '美式/中八打杆 (4)' : 'Pool Play (4)';
      if (slot === 'snookerPlay') return zh ? '斯诺克专杆 (2)' : 'Snooker (2)';
      if (slot === 'breakCue') return zh ? '冲球杆 (1)' : 'Break Cue (1)';
      return zh ? '跳球杆 (1)' : 'Jump Cue (1)';
    };

    const render = (): void => {
      this.disposeCuePreview();
      const zh = draft.language === 'zh';
      const slotModels = getCueModelsForSlot(activeSlot);
      const cue = slotModels.find((m) => m.id === inspectedCueId) ?? slotModels[0];
      inspectedCueId = cue.id;
      const isEquipped = draft.equippedCues[activeSlot] === cue.id;
      const activeVenue = VENUES[draft.venueId];

      const ldPct = Math.round(Math.max(15, Math.min(100, ((3.0 - cue.squirtDeg) / 1.75) * 100)));
      const spinPct = Math.round(Math.max(20, Math.min(100, (cue.maxSafeTipR / 0.82) * 100)));
      const chalkHoldPct =
        cue.tipKind === 'phenolic'
          ? Math.round(cue.maxSafeTipR * 82)
          : Math.round(Math.max(55, Math.min(96, (1.68 - cue.chalkWearMult) * 100)));
      const powerPct = Math.round(Math.max(60, Math.min(100, ((cue.speedScale - 0.9) / 0.25) * 100)));

      this.root.classList.add('visible');
      this.root.innerHTML = `
        <div class="modal-backdrop lobby-backdrop">
          <div class="modal-card cuerack-card">
            <div class="modal-header lobby-header">
              <div>
                <h1 class="brand-title">${zh ? '球杆房与球室展柜' : 'Cue Rack & Venues'}</h1>
                <p class="brand-sub">${
                  zh
                    ? '360° 赏析 8 款工艺球杆 · 切换 5 座球室即时换景 · 随时装备立即生效'
                    : 'Inspect 8 crafted cues in 3D · Live-switch 5 Venues · Instant equip'
                }</p>
              </div>
              <div class="lobby-top-actions">
                <span class="lobby-badge">${zh ? activeVenue.shortZh : activeVenue.shortEn}</span>
                <button class="btn-secondary lobby-top-btn" id="cuerack-back">${
                  origin === 'lobby'
                    ? zh
                      ? '← 返回开局大厅 (Esc)'
                      : '← Lobby (Esc)'
                    : zh
                      ? '← 返回对局 (Esc)'
                      : '← Back (Esc)'
                }</button>
                <button class="lang-toggle" id="cuerack-lang">${zh ? 'EN / 中文' : '中文 / EN'}</button>
              </div>
            </div>

            <div class="lobby-venue-strip" style="margin-bottom:12px">
              ${VENUE_LIST.map(
                (vn) => `
                <button class="lobby-venue-pill ${draft.venueId === vn.id ? 'active' : ''}" data-cr-venue="${vn.id}" title="${zh ? vn.taglineZh : vn.taglineEn}">
                  <span class="venue-swatch" style="background:${vn.swatchCss}"></span>
                  <span class="venue-pill-text">
                    <span class="venue-pill-name">${zh ? vn.shortZh : vn.shortEn}</span>
                  </span>
                </button>`
              ).join('')}
            </div>

            <div class="menu-tabs" style="margin-bottom:10px">
              ${(['poolPlay', 'snookerPlay', 'breakCue', 'jumpCue'] as CueSlot[])
                .map(
                  (s) =>
                    `<button class="menu-tab ${activeSlot === s ? 'active' : ''}" data-cr-slot="${s}">${slotLabel(s, zh)}</button>`
                )
                .join('')}
            </div>

            <div class="cuerack-split">
              <div class="cue-stage-wrap">
                <div id="cuerack-3d-host" style="width:100%;height:100%"></div>
                <div class="cue-cam-bar">
                  <button class="cue-cam-chip ${focus === 'full' ? 'active' : ''}" data-cr-focus="full">${zh ? '全杆视角' : 'Full'}</button>
                  <button class="cue-cam-chip ${focus === 'tip' ? 'active' : ''}" data-cr-focus="tip">${zh ? '皮头与先角' : 'Tip & Ferrule'}</button>
                  <button class="cue-cam-chip ${focus === 'butt' ? 'active' : ''}" data-cr-focus="butt">${zh ? '后把镶嵌' : 'Butt & Inlays'}</button>
                </div>
                <span class="cue-stage-hint">${zh ? '左右拖动 360° 赏析' : 'Drag to spin 360°'}</span>
              </div>

              <div class="cuerack-spec-panel">
                <div class="cuerack-spec-head">
                  <div>
                    <div class="cuerack-cue-title">${zh ? cue.nameZh : cue.nameEn}</div>
                    <div class="cuerack-cue-sub">${zh ? cue.nameEn : cue.nameZh} · ${zh ? cue.tipLabelZh : cue.tipLabelEn}</div>
                  </div>
                  <span class="lobby-badge ${isEquipped ? 'green' : ''}">${
                    isEquipped ? (zh ? '✓ 已装备' : '✓ Equipped') : zh ? '可装备' : 'Available'
                  }</span>
                </div>
                <p class="cuerack-craft-desc">${zh ? cue.craftZh : cue.craftEn}</p>
                <div class="cuerack-bars">
                  <div class="stat-bar-row"><span>${zh ? '低偏转控线' : 'Low Squirt'}</span><div class="stat-track"><div class="stat-fill" style="width:${ldPct}%"></div></div><span class="stat-val">${cue.squirtDeg.toFixed(2)}°</span></div>
                  <div class="stat-bar-row"><span>${zh ? '加塞容错' : 'Safe Spin'}</span><div class="stat-track"><div class="stat-fill" style="width:${spinPct}%"></div></div><span class="stat-val">${cue.maxSafeTipR.toFixed(2)}R</span></div>
                  <div class="stat-bar-row"><span>${zh ? '巧粉保持' : 'Chalk Hold'}</span><div class="stat-track"><div class="stat-fill" style="width:${chalkHoldPct}%"></div></div><span class="stat-val">${chalkHoldPct}%</span></div>
                  <div class="stat-bar-row"><span>${zh ? '击球传导' : 'Power'}</span><div class="stat-track"><div class="stat-fill" style="width:${powerPct}%"></div></div><span class="stat-val">${cue.speedScale.toFixed(2)}×</span></div>
                </div>
                <div class="cuerack-spec-foot">
                  <button class="lobby-chip" id="cuerack-audition" title="${zh ? '试听击球材质音色' : 'Audition strike timbre'}">🔊 ${zh ? cue.timbreLabelZh : cue.timbreLabelEn}</button>
                  <button class="${isEquipped ? 'btn-secondary' : 'btn-primary'} cuerack-equip-btn" id="cuerack-equip">${
                    isEquipped ? (zh ? '当前已装备' : 'Equipped') : zh ? '装备到此槽位' : 'Equip Cue'
                  }</button>
                </div>
              </div>
            </div>

            <div class="cuerack-grid">
              ${slotModels
                .map((m) => {
                  const eq = draft.equippedCues[m.slot] === m.id;
                  const sel = m.id === cue.id;
                  return `
                  <button class="cuerack-item ${sel ? 'selected' : ''} ${eq ? 'equipped' : ''}" data-cr-cue="${m.id}">
                    <div class="cuerack-item-top">
                      <span class="cuerack-item-name">${zh ? m.nameZh : m.nameEn}</span>
                      ${eq ? `<span class="eq-pill">${zh ? '● 装备中' : '● On'}</span>` : ''}
                    </div>
                    <div class="cuerack-item-meta">${zh ? m.tipLabelZh : m.tipLabelEn} · ${m.squirtDeg.toFixed(2)}°</div>
                  </button>`;
                })
                .join('')}
            </div>
          </div>
        </div>
      `;

      const host3d = this.root.querySelector<HTMLElement>('#cuerack-3d-host');
      if (host3d) {
        this.cuePreviewStage = new CuePreviewStage(host3d);
        this.cuePreviewStage.setCueModel(cue.id);
        this.cuePreviewStage.setFocus(focus);
      }

      this.root.querySelector('#cuerack-back')?.addEventListener('click', () => {
        this.disposeCuePreview();
        this.cb.onCloseCueRack(origin);
      });
      this.root.querySelector('#cuerack-lang')?.addEventListener('click', () => {
        draft.language = draft.language === 'zh' ? 'en' : 'zh';
        this.cb.onPreviewLobbyMode(draft.mode, draft.language);
        render();
      });
      this.root.querySelectorAll<HTMLButtonElement>('[data-cr-venue]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.venueId = btn.dataset.crVenue as VenueId;
          this.cb.onSelectVenue(draft.venueId);
          render();
        });
      });
      this.root.querySelectorAll<HTMLButtonElement>('[data-cr-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeSlot = btn.dataset.crSlot as CueSlot;
          inspectedCueId = draft.equippedCues[activeSlot];
          render();
        });
      });
      this.root.querySelectorAll<HTMLButtonElement>('[data-cr-cue]').forEach((btn) => {
        btn.addEventListener('click', () => {
          inspectedCueId = btn.dataset.crCue as CueModelId;
          render();
        });
      });
      this.root.querySelectorAll<HTMLButtonElement>('[data-cr-focus]').forEach((btn) => {
        btn.addEventListener('click', () => {
          focus = btn.dataset.crFocus as CuePreviewFocus;
          this.cuePreviewStage?.setFocus(focus);
          this.root.querySelectorAll<HTMLButtonElement>('[data-cr-focus]').forEach((b) => {
            b.classList.toggle('active', b.dataset.crFocus === focus);
          });
        });
      });
      this.root.querySelector('#cuerack-audition')?.addEventListener('click', () => {
        this.cb.onPreviewCueStrike(cue.timbre);
      });
      this.root.querySelector('#cuerack-equip')?.addEventListener('click', () => {
        draft.equippedCues[cue.slot] = cue.id;
        this.cb.onEquipCueModel(cue.slot, cue.id);
        render();
      });
    };

    render();
  }

  public showMenu(
    settings: GameSettings,
    stats: PlayerStats,
    canResume: boolean,
    opts?: {
      initialTab?: MenuTab;
      drillStars?: Record<string, number>;
      savedSetups?: SavedTableSetup[];
      clearedCareerStops?: string[];
    }
  ): void {
    this.disposeCuePreview();
    const draft: GameSettings = { ...settings, equippedCues: { ...settings.equippedCues } };
    let activeTab: MenuTab = opts?.initialTab ?? 'match';
    const drillStars = opts?.drillStars ?? {};
    const clearedStops = new Set(opts?.clearedCareerStops ?? []);
    const isZh = draft.language === 'zh';

    const render = (): void => {
      const zh = draft.language === 'zh';
      this.root.classList.add('visible');

      const tierLabel = (tier: DrillDefinition['tier']): string => {
        if (tier === 'fundamentals') return zh ? '基础' : 'Fundamentals';
        if (tier === 'position') return zh ? '走位与旋转' : 'Position & Spin';
        return zh ? '实战技巧' : 'Match Craft';
      };
      const starsText = (n: number): string => '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
      const unlockedMilestones = new Set(stats.milestonesUnlocked ?? []);
      const careerAcc = getPotAccuracyPct(stats.potsTotal, stats.shotsTaken);

      const bodyHtml =
        activeTab === 'career'
          ? `
            <p class="brand-sub" style="margin-bottom:8px">${
              zh
                ? '4 站离线生涯巡回赛 · 逐站挑战具名大师解锁下一站并赢取大满贯'
                : '4-Stop Offline Career Tour · Beat each venue champion to unlock the next stop'
            }</p>
            <div class="career-list">
              ${CAREER_TOUR_STOPS.map((stop, idx) => {
                const cleared = clearedStops.has(stop.id);
                const unlocked = idx === 0 || clearedStops.has(CAREER_TOUR_STOPS[idx - 1].id);
                return `
                  <button class="career-card ${cleared ? 'cleared' : ''}" data-career="${stop.id}" ${!unlocked ? 'disabled' : ''}>
                    <div class="drill-card-top">
                      <span class="drill-title">${zh ? stop.venueZh : stop.venueEn}</span>
                      <span class="drill-stars">${cleared ? '🏆' : unlocked ? '▶' : '🔒'}</span>
                    </div>
                    <div class="drill-goal">${zh ? stop.subtitleZh : stop.subtitleEn}</div>
                  </button>`;
              }).join('')}
            </div>
            <div class="stats-strip" style="margin-bottom:8px">
              <span>${zh ? '总局/胜局' : 'Frames'}: <b>${stats.framesWon}/${stats.framesPlayed}</b></span>
              <span>${zh ? '总进球率' : 'Accuracy'}: <b>${careerAcc}%</b></span>
              <span>${zh ? '最长连清' : 'Best Run'}: <b>${stats.longestRunOut}</b></span>
              <span>${zh ? '清台/单杆最高' : 'B&R / High'}: <b>${stats.breakAndRuns} / ${stats.highestSnookerBreak}</b></span>
            </div>
            <label class="sec-label">${zh ? `生涯成就 (${unlockedMilestones.size}/${CAREER_MILESTONES.length})` : `Milestones (${unlockedMilestones.size}/${CAREER_MILESTONES.length})`}</label>
            <div class="milestone-grid">
              ${CAREER_MILESTONES.map((m) => {
                const done = unlockedMilestones.has(m.id);
                return `
                  <div class="milestone-chip ${done ? 'unlocked' : ''}">
                    <div class="milestone-chip-title">${m.icon} ${zh ? m.titleZh : m.titleEn}</div>
                    <div class="milestone-chip-desc">${zh ? m.descZh : m.descEn}</div>
                  </div>`;
              }).join('')}
            </div>
          `
          : activeTab === 'drills'
            ? `
            <p class="brand-sub" style="margin-bottom:6px">${
              zh
                ? '9 关专题训练 · 关完整辅助线或在「职业模拟/VP4 硬核」下通关可获 ★★★ 大师星'
                : '9 Curated Drills · Pass without Full Assist or on Pro Sim / VP4 Hardcore for ★★★ Mastery'
            }</p>
            <div class="drill-grid">
              ${CORE_DRILLS.map((d) => {
                const stars = drillStars[d.id] ?? 0;
                return `
                  <button class="drill-card" data-drill="${d.id}">
                    <div class="drill-card-top">
                      <span class="drill-title">${zh ? d.titleZh : d.titleEn}</span>
                      <span class="drill-stars">${starsText(stars)}</span>
                    </div>
                    <div class="drill-tag">${tierLabel(d.tier)} · ${d.mode === 'snooker' ? (zh ? '斯诺克' : 'Snooker') : d.mode === 'nineBall' ? (zh ? '9 球' : '9-Ball') : zh ? '中式八球' : 'C8'}</div>
                    <div class="drill-goal">${zh ? d.goalZh : d.goalEn}</div>
                  </button>`;
              }).join('')}
            </div>
          `
          : activeTab === 'practice'
            ? `
              <div class="menu-grid">
                <div class="menu-section">
                  <label class="sec-label">${zh ? '练习球桌制式' : 'Practice Table'}</label>
                  <div class="seg-row" data-field="mode">
                    <button class="seg-btn ${draft.mode === 'chinese8' ? 'active' : ''}" data-val="chinese8">${zh ? '中式八球' : 'Chinese 8-Ball'}</button>
                    <button class="seg-btn ${draft.mode === 'nineBall' ? 'active' : ''}" data-val="nineBall">${zh ? '美式 9 球' : '9-Ball'}</button>
                    <button class="seg-btn ${draft.mode === 'snooker' ? 'active' : ''}" data-val="snooker">${zh ? '斯诺克 12ft' : 'Snooker 12ft'}</button>
                  </div>
                </div>
                <div class="menu-section">
                  <label class="sec-label">${zh ? '球室场馆 (Venue)' : 'Venue'}</label>
                  <div class="seg-row" data-field="venueId">
                    ${VENUE_LIST.map(
                      (vn) =>
                        `<button class="seg-btn ${draft.venueId === vn.id ? 'active' : ''}" data-val="${vn.id}">${zh ? vn.shortZh : vn.shortEn}</button>`
                    ).join('')}
                  </div>
                </div>
                <div class="menu-section">
                  <label class="sec-label">${zh ? '球桌工况 (Table Condition)' : 'Table Condition'}</label>
                  <div class="seg-row" data-field="tableCondition">
                    <button class="seg-btn ${draft.tableCondition === 'club' ? 'active' : ''}" data-val="club">${zh ? '俱乐部慢台' : 'Club Slow'}</button>
                    <button class="seg-btn ${draft.tableCondition === 'tournament' ? 'active' : ''}" data-val="tournament">${zh ? '赛级标准' : 'Tournament'}</button>
                    <button class="seg-btn ${draft.tableCondition === 'pro_tight' ? 'active' : ''}" data-val="pro_tight">${zh ? '职业紧袋' : 'Pro Tight'}</button>
                  </div>
                </div>
                <div class="menu-section">
                  <label class="sec-label">${zh ? '拟真度预设' : 'Realism Preset'}</label>
                  <div class="seg-row" data-field="realismPreset">
                    <button class="seg-btn ${draft.realismPreset === 'club' ? 'active' : ''}" data-val="club">${zh ? '俱乐部' : 'Club'}</button>
                    <button class="seg-btn ${draft.realismPreset === 'pro_sim' ? 'active' : ''}" data-val="pro_sim">${zh ? '职业模拟' : 'Pro Sim'}</button>
                    <button class="seg-btn ${draft.realismPreset === 'vp4_hardcore' ? 'active' : ''}" data-val="vp4_hardcore">${zh ? 'VP4 硬核' : 'VP4 Hardcore'}</button>
                  </div>
                </div>
                <div class="menu-section">
                  <label class="sec-label">${zh ? '自由沙盒能力' : 'Sandbox Tools'}</label>
                  <p class="drill-goal">${
                    zh
                      ? '• 按 L 进入俯视摆球编辑器（拖曳任意球、右键隐藏/恢复）<br>• 按 U 随时 10 步撤回并复原上一杆球位与塞点重打<br>• 支持 20 个本地自定义球型存档与 JSON 导出/导入'
                      : '• Press L for Overhead Ball Editor (drag any ball, RMB toggle)<br>• Press U for 10-step Undo & Retry restoring exact balls & spin<br>• 20 local Saved Setups + compact JSON Export / Import'
                  }</p>
                </div>
              </div>
              <div class="modal-footer" style="margin-top:12px">
                ${canResume ? `<button class="btn-secondary" id="m-resume">${zh ? '继续当前' : 'Resume'}</button>` : ''}
                <button class="btn-primary" id="m-start-practice">${zh ? '进入自由练习沙盒' : 'Launch Practice Sandbox'}</button>
              </div>
            `
            : `
            <div class="menu-grid">
              <div class="menu-section">
                <label class="sec-label">${zh ? '玩法模式' : 'Game Mode'}</label>
                <div class="seg-row" data-field="mode">
                  <button class="seg-btn ${draft.mode === 'chinese8' ? 'active' : ''}" data-val="chinese8">${zh ? '中式八球' : 'Chinese 8-Ball'}</button>
                  <button class="seg-btn ${draft.mode === 'nineBall' ? 'active' : ''}" data-val="nineBall">${zh ? '美式 9 球' : '9-Ball'}</button>
                  <button class="seg-btn ${draft.mode === 'snooker' ? 'active' : ''}" data-val="snooker">${zh ? '斯诺克' : 'Snooker'}</button>
                </div>
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '对战方式' : 'Match Type'}</label>
                <div class="seg-row" data-field="opponentType">
                  <button class="seg-btn ${draft.opponentType === 'ai' ? 'active' : ''}" data-val="ai">${zh ? '单人 AI 对战' : 'vs AI'}</button>
                  <button class="seg-btn ${draft.opponentType === 'local_2p' ? 'active' : ''}" data-val="local_2p">${zh ? '本地双人同屏' : 'Local 2P'}</button>
                </div>
              </div>

              <div class="menu-section ${draft.opponentType !== 'ai' ? 'dimmed' : ''}">
                <label class="sec-label">${zh ? 'AI 对手角色与节奏' : 'AI Persona & Pace'}</label>
                <div class="seg-row" data-field="aiDifficulty" style="margin-bottom:6px">
                  <button class="seg-btn ${draft.aiDifficulty === 'novice' ? 'active' : ''}" data-val="novice">${zh ? AI_PERSONAS.novice.nameZh : 'Leo'}</button>
                  <button class="seg-btn ${draft.aiDifficulty === 'club' ? 'active' : ''}" data-val="club">${zh ? AI_PERSONAS.club.nameZh : 'Chen'}</button>
                  <button class="seg-btn ${draft.aiDifficulty === 'pro' ? 'active' : ''}" data-val="pro">${zh ? AI_PERSONAS.pro.nameZh : 'Lin'}</button>
                  <button class="seg-btn ${draft.aiDifficulty === 'master' ? 'active' : ''}" data-val="master">${zh ? AI_PERSONAS.master.nameZh : 'Gu'}</button>
                </div>
                <div class="seg-row" data-field="aiPace">
                  <button class="seg-btn ${draft.aiPace === 'normal' ? 'active' : ''}" data-val="normal">${zh ? '自然思考节奏' : 'Normal Pace'}</button>
                  <button class="seg-btn ${draft.aiPace === 'fast' ? 'active' : ''}" data-val="fast">${zh ? '快速出杆' : 'Fast AI'}</button>
                </div>
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '赛制（抢局 / 开球 / 45秒限时）' : 'Match Format (Race / Break / Clock)'}</label>
                <div class="seg-row" data-field="raceTo" style="margin-bottom:6px">
                  <button class="seg-btn ${draft.raceTo === 1 ? 'active' : ''}" data-val="1">${zh ? '单局' : '1F'}</button>
                  <button class="seg-btn ${draft.raceTo === 3 ? 'active' : ''}" data-val="3">${zh ? '抢3' : 'R3'}</button>
                  <button class="seg-btn ${draft.raceTo === 5 ? 'active' : ''}" data-val="5">${zh ? '抢5' : 'R5'}</button>
                  <button class="seg-btn ${draft.raceTo === 7 ? 'active' : ''}" data-val="7">${zh ? '抢7' : 'R7'}</button>
                  <button class="seg-btn ${draft.raceTo === 9 ? 'active' : ''}" data-val="9">${zh ? '抢9' : 'R9'}</button>
                </div>
                <div class="seg-row">
                  <button class="seg-btn ${draft.breakFormat === 'alternate' ? 'active' : ''}" id="m-brk-alt">${zh ? '轮流开球' : 'Alt Break'}</button>
                  <button class="seg-btn ${draft.breakFormat === 'winner' ? 'active' : ''}" id="m-brk-win">${zh ? '胜者开球' : 'Win Break'}</button>
                  <button class="seg-btn ${draft.shotClockEnabled ? 'active' : ''}" id="m-clock">${zh ? '45秒计时:' : '45s:'}${draft.shotClockEnabled ? (zh ? '开' : 'On') : (zh ? '关' : 'Off')}</button>
                </div>
              </div>
              <div class="menu-section">
                <label class="sec-label">${zh ? '击球操控方式 (M 键随时切换)' : 'Stroke Mode (Key M)'}</label>
                <div class="seg-row" data-field="strokeMode">
                  <button class="seg-btn ${draft.strokeMode === 'vp4_stroke' ? 'active' : ''}" data-val="vp4_stroke">${zh ? 'VP4 推拉出杆' : 'VP4 Push-Pull'}</button>
                  <button class="seg-btn ${draft.strokeMode === 'charge_bar' ? 'active' : ''}" data-val="charge_bar">${zh ? '蓄力条击球 (触控板友好)' : 'Power Charge Bar'}</button>
                </div>
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '台尼配色' : 'Cloth Theme'}</label>
                <div class="swatch-row" data-field="feltTheme">
                  <button class="swatch-btn ${draft.feltTheme === 'tournament_green' ? 'active' : ''}" data-val="tournament_green" style="background:#195f3c" title="${zh ? '赛级绿' : 'Tournament Green'}"></button>
                  <button class="swatch-btn ${draft.feltTheme === 'championship_blue' ? 'active' : ''}" data-val="championship_blue" style="background:#185485" title="${zh ? '锦标蓝' : 'Championship Blue'}"></button>
                  <button class="swatch-btn ${draft.feltTheme === 'snooker_emerald' ? 'active' : ''}" data-val="snooker_emerald" style="background:#136b38" title="${zh ? '斯诺克祖母绿' : 'Snooker Emerald'}"></button>
                  <button class="swatch-btn ${draft.feltTheme === 'burgundy' ? 'active' : ''}" data-val="burgundy" style="background:#6f1d2a" title="${zh ? '典雅酒红' : 'Burgundy'}"></button>
                </div>
              </div>
              <div class="menu-section">
                <label class="sec-label">${zh ? '球室场馆 (Venue)' : 'Venue'}</label>
                <div class="seg-row" data-field="venueId">
                  ${VENUE_LIST.map(
                    (vn) =>
                      `<button class="seg-btn ${draft.venueId === vn.id ? 'active' : ''}" data-val="${vn.id}">${zh ? vn.shortZh : vn.shortEn}</button>`
                  ).join('')}
                </div>
              </div>
              <div class="menu-section">
                <label class="sec-label">${zh ? '球桌工况 (Table Condition)' : 'Table Condition'}</label>
                <div class="seg-row" data-field="tableCondition">
                  <button class="seg-btn ${draft.tableCondition === 'club' ? 'active' : ''}" data-val="club">${zh ? '俱乐部慢台' : 'Club Slow'}</button>
                  <button class="seg-btn ${draft.tableCondition === 'tournament' ? 'active' : ''}" data-val="tournament">${zh ? '赛级标准' : 'Tournament'}</button>
                  <button class="seg-btn ${draft.tableCondition === 'pro_tight' ? 'active' : ''}" data-val="pro_tight">${zh ? '职业紧袋' : 'Pro Tight'}</button>
                </div>
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '工况微调（台呢快慢 / 袋口松紧）' : 'Condition Overrides (Cloth / Pockets)'}</label>
                <div class="seg-row" data-field="clothSpeedOverride" style="margin-bottom:6px">
                  <button class="seg-btn ${draft.clothSpeedOverride === null ? 'active' : ''}" data-val="preset">${zh ? '台呢:随预设' : 'Cloth:Auto'}</button>
                  <button class="seg-btn ${draft.clothSpeedOverride === 'slow' ? 'active' : ''}" data-val="slow">${zh ? '慢' : 'Slow'}</button>
                  <button class="seg-btn ${draft.clothSpeedOverride === 'standard' ? 'active' : ''}" data-val="standard">${zh ? '标准' : 'Std'}</button>
                  <button class="seg-btn ${draft.clothSpeedOverride === 'fast' ? 'active' : ''}" data-val="fast">${zh ? '快' : 'Fast'}</button>
                </div>
                <div class="seg-row" data-field="pocketTightnessOverride">
                  <button class="seg-btn ${draft.pocketTightnessOverride === null ? 'active' : ''}" data-val="preset">${zh ? '袋口:随预设' : 'Pockets:Auto'}</button>
                  <button class="seg-btn ${draft.pocketTightnessOverride === 'club' ? 'active' : ''}" data-val="club">${zh ? '宽袋' : 'Club'}</button>
                  <button class="seg-btn ${draft.pocketTightnessOverride === 'standard' ? 'active' : ''}" data-val="standard">${zh ? '标准' : 'Std'}</button>
                  <button class="seg-btn ${draft.pocketTightnessOverride === 'pro_tight' ? 'active' : ''}" data-val="pro_tight">${zh ? '紧袋' : 'Tight'}</button>
                </div>
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '拟真度预设 (Realism Preset)' : 'Realism Preset'}${draft.realismPreset === 'custom' ? (zh ? ' · 自定义' : ' · Custom') : ''}</label>
                <div class="seg-row" data-field="realismPreset">
                  <button class="seg-btn ${draft.realismPreset === 'club' ? 'active' : ''}" data-val="club">${zh ? '俱乐部' : 'Club'}</button>
                  <button class="seg-btn ${draft.realismPreset === 'pro_sim' ? 'active' : ''}" data-val="pro_sim">${zh ? '职业模拟' : 'Pro Sim'}</button>
                  <button class="seg-btn ${draft.realismPreset === 'vp4_hardcore' ? 'active' : ''}" data-val="vp4_hardcore">${zh ? 'VP4 硬核' : 'VP4 Hardcore'}</button>
                </div>
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '拟真单项微调（直度 / 巧粉 / 顺逆毛 / 连击 / 光环）' : 'Realism Overrides'}</label>
                <div class="seg-row" data-field="strokeStraightness" style="margin-bottom:6px">
                  <button class="seg-btn ${draft.strokeStraightness === 'off' ? 'active' : ''}" data-val="off">${zh ? '直度:关' : 'Str:Off'}</button>
                  <button class="seg-btn ${draft.strokeStraightness === 'mild' ? 'active' : ''}" data-val="mild">${zh ? '温和' : 'Mild'}</button>
                  <button class="seg-btn ${draft.strokeStraightness === 'strict' ? 'active' : ''}" data-val="strict">${zh ? '严格' : 'Strict'}</button>
                </div>
                <div class="seg-row" data-field="chalkWearMode" style="margin-bottom:6px">
                  <button class="seg-btn ${draft.chalkWearMode === 'auto' ? 'active' : ''}" data-val="auto">${zh ? '巧粉:自动' : 'Chalk:Auto'}</button>
                  <button class="seg-btn ${draft.chalkWearMode === 'manual' ? 'active' : ''}" data-val="manual">${zh ? '手动(K)' : 'Manual(K)'}</button>
                  <button class="seg-btn ${draft.chalkWearMode === 'manual_steep' ? 'active' : ''}" data-val="manual_steep">${zh ? '严苛磨损' : 'Steep'}</button>
                </div>
                <div class="seg-row" data-field="snookerNapMode" style="margin-bottom:6px">
                  <button class="seg-btn ${draft.snookerNapMode === 'off' ? 'active' : ''}" data-val="off">${zh ? '顺逆毛:关' : 'Nap:Off'}</button>
                  <button class="seg-btn ${draft.snookerNapMode === 'standard' ? 'active' : ''}" data-val="standard">${zh ? '标准' : 'Std'}</button>
                  <button class="seg-btn ${draft.snookerNapMode === 'tournament' ? 'active' : ''}" data-val="tournament">${zh ? '赛级' : 'Pro'}</button>
                </div>
                <div class="seg-row">
                  <button class="seg-btn ${draft.enforceDoubleHit ? 'active' : ''}" id="m-doublehit">${zh ? '连击:' : 'DblHit:'}${draft.enforceDoubleHit ? (zh ? '判罚' : 'Foul') : (zh ? '仅预警' : 'Warn')}</button>
                  <button class="seg-btn ${draft.showTargetHalos ? 'active' : ''}" id="m-halos">${zh ? '光环:' : 'Halos:'}${draft.showTargetHalos ? (zh ? '开' : 'On') : (zh ? '关' : 'Off')}</button>
                </div>
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '瞄准辅助 (T 键切换)' : 'Aim Tracking (Key T)'}</label>
                <div class="seg-row" data-field="aimAssist">
                  <button class="seg-btn ${draft.aimAssist === 'full' ? 'active' : ''}" data-val="full">${zh ? '完整轨迹' : 'Full'}</button>
                  <button class="seg-btn ${draft.aimAssist === 'ghost' ? 'active' : ''}" data-val="ghost">${zh ? '假想球' : 'Ghost'}</button>
                  <button class="seg-btn ${draft.aimAssist === 'off' ? 'active' : ''}" data-val="off">${zh ? '关闭' : 'Off'}</button>
                </div>
              </div>

              <div class="menu-section inline-row">
                <label class="sec-label">${zh ? '灵敏度' : 'Sensitivity'}: <span id="m-sens-v">${draft.sensitivity.toFixed(2)}x</span></label>
                <input type="range" id="m-sens" min="0.10" max="2.4" step="0.05" value="${draft.sensitivity}" />
              </div>

              <div class="menu-section">
                <label class="sec-label">${zh ? '物理音效与空间临场' : 'Audio & Presence'}</label>
                <div class="seg-row">
                  <button class="seg-btn ${draft.soundEnabled ? 'active' : ''}" id="m-sound">${draft.soundEnabled ? (zh ? '音效:开' : 'SFX:On') : (zh ? '静音' : 'Muted')}</button>
                  <button class="seg-btn ${draft.ambienceEnabled ? 'active' : ''}" id="m-ambience">${draft.ambienceEnabled ? (zh ? '环境音:开' : 'Amb:On') : (zh ? '环境音:关' : 'Amb:Off')}</button>
                  <button class="seg-btn ${draft.roomPresenceEnabled ? 'active' : ''}" id="m-presence">${draft.roomPresenceEnabled ? (zh ? '空间氛围:开' : 'Atmo:On') : (zh ? '空间氛围:关' : 'Atmo:Off')}</button>
                  <button class="seg-btn ${draft.cameraPresenceEnabled ? 'active' : ''}" id="m-campresence">${draft.cameraPresenceEnabled ? (zh ? '镜头动感:开' : 'CamMotion:On') : (zh ? '镜头动感:关' : 'CamMotion:Off')}</button>
                </div>
              </div>
            </div>

            <div class="stats-strip">
              <span>${zh ? '总局数' : 'Frames'}: <b>${stats.framesPlayed}</b></span>
              <span>${zh ? '胜局' : 'Wins'}: <b>${stats.framesWon}</b></span>
              <span>${zh ? '斯诺克单杆最高' : 'High Break'}: <b>${stats.highestSnookerBreak}</b></span>
              <span>${zh ? '累计进球' : 'Pots'}: <b>${stats.potsTotal}</b></span>
            </div>
            <div class="modal-footer">
              ${canResume ? `<button class="btn-secondary" id="m-resume">${zh ? '继续当前对局' : 'Resume Match'}</button>` : ''}
              <button class="btn-primary" id="m-start">${zh ? '开始新对局' : 'Start New Frame'}</button>
            </div>`;

      this.root.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card menu-card">
            <div class="modal-header">
              <div>
                <h1 class="brand-title">LeaffishPool</h1>
                <p class="brand-sub">${zh ? '经典胡桃木私人球房 · 6-DOF 仿真台球' : 'Classic Walnut Lounge · 6-DOF Billiards'}</p>
              </div>
              <div class="lobby-top-actions">
                <button class="lang-toggle lobby-cuerack-btn" id="m-open-cuerack">${zh ? '球杆房' : 'Cue Rack'}</button>
                <button class="lang-toggle" id="m-open-lobby">${zh ? '← 模式大厅' : '← Mode Lobby'}</button>
                <button class="lang-toggle" id="m-lang">${zh ? 'EN / 中文' : '中文 / EN'}</button>
              </div>
            </div>

            <div class="menu-tabs">
              <button class="menu-tab ${activeTab === 'match' ? 'active' : ''}" data-tab="match">${zh ? '快速对战' : 'Quick Match'}</button>
              <button class="menu-tab ${activeTab === 'career' ? 'active' : ''}" data-tab="career">${zh ? '生涯巡回与成就' : 'Career & Stats'}</button>
              <button class="menu-tab ${activeTab === 'practice' ? 'active' : ''}" data-tab="practice">${zh ? '自由练习沙盒' : 'Practice'}</button>
              <button class="menu-tab ${activeTab === 'drills' ? 'active' : ''}" data-tab="drills">${zh ? '9 关专题训练' : '9 Drills'}</button>
            </div>
            ${bodyHtml}
          </div>
        </div>
      `;

      this.root.querySelectorAll<HTMLButtonElement>('.menu-tab').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => {
          activeTab = tabBtn.dataset.tab as MenuTab;
          render();
        });
      });

      this.root.querySelectorAll<HTMLButtonElement>('.career-card').forEach((card) => {
        card.addEventListener('click', () => {
          const stopId = card.dataset.career!;
          this.hide();
          this.cb.onStartCareerStop(stopId, draft);
        });
      });

      this.root.querySelectorAll<HTMLButtonElement>('.drill-card').forEach((card) => {
        card.addEventListener('click', () => {
          const drillId = card.dataset.drill!;
          this.hide();
          this.cb.onStartDrill(drillId, draft);
        });
      });

      this.root.querySelector('#m-start-practice')?.addEventListener('click', () => {
        this.hide();
        this.cb.onStartPractice(draft);
      });
      this.root.querySelector('#m-open-lobby')?.addEventListener('click', () => {
        this.cb.onOpenLobby();
      });
      this.root.querySelector('#m-open-cuerack')?.addEventListener('click', () => {
        this.cb.onOpenCueRack('menu', draft);
      });
      this.root.querySelector('#m-lang')?.addEventListener('click', () => {
        draft.language = draft.language === 'zh' ? 'en' : 'zh';
        render();
      });
      this.root.querySelectorAll<HTMLElement>('[data-field]').forEach((group) => {
        const field = group.dataset.field as keyof GameSettings;
        group.querySelectorAll<HTMLButtonElement>('button[data-val]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const val = btn.dataset.val!;
            if (field === 'mode') draft.mode = val as GameMode;
            else if (field === 'opponentType') draft.opponentType = val as OpponentType;
            else if (field === 'aiDifficulty') draft.aiDifficulty = val as AIDifficulty;
            else if (field === 'aiPace') draft.aiPace = val as AIPace;
            else if (field === 'raceTo') draft.raceTo = Number(val) as RaceTarget;
            else if (field === 'strokeMode') draft.strokeMode = val as StrokeMode;
            else if (field === 'feltTheme') draft.feltTheme = val as FeltTheme;
            else if (field === 'venueId') {
              draft.venueId = val as VenueId;
              this.cb.onSelectVenue(draft.venueId);
            }
            else if (field === 'aimAssist') {
              draft.aimAssist = val as AimAssistLevel;
              draft.realismPreset = 'custom';
            } else if (field === 'realismPreset') {
              const preset = val as Exclude<RealismPreset, 'custom'>;
              const bundle = REALISM_PRESETS[preset];
              draft.realismPreset = preset;
              draft.strokeStraightness = bundle.strokeStraightness;
              draft.chalkWearMode = bundle.chalkWearMode;
              draft.snookerNapMode = bundle.snookerNapMode;
              draft.enforceDoubleHit = bundle.enforceDoubleHit;
              draft.showTargetHalos = bundle.showTargetHalos;
              draft.aimAssist = clampAimAssistForPreset(draft.aimAssist, preset);
              if (preset === 'vp4_hardcore') draft.aimAssist = 'off';
              else if (preset === 'pro_sim' && draft.aimAssist === 'full') draft.aimAssist = 'ghost';
            } else if (field === 'strokeStraightness') {
              draft.strokeStraightness = val as StrokeStraightnessMode;
              draft.realismPreset = 'custom';
            } else if (field === 'chalkWearMode') {
              draft.chalkWearMode = val as ChalkWearMode;
              draft.realismPreset = 'custom';
            } else if (field === 'snookerNapMode') {
              draft.snookerNapMode = val as SnookerNapMode;
              draft.realismPreset = 'custom';
            } else if (field === 'tableCondition') {
              draft.tableCondition = val as TableConditionPreset;
              draft.clothSpeedOverride = null;
              draft.pocketTightnessOverride = null;
            } else if (field === 'clothSpeedOverride') {
              draft.clothSpeedOverride = val === 'preset' ? null : (val as ClothSpeedSetting);
            } else if (field === 'pocketTightnessOverride') {
              draft.pocketTightnessOverride = val === 'preset' ? null : (val as PocketTightnessSetting);
            }
            render();
          });
        });
      });

      const sensInput = this.root.querySelector<HTMLInputElement>('#m-sens');
      const sensVal = this.root.querySelector<HTMLElement>('#m-sens-v');
      sensInput?.addEventListener('input', () => {
        draft.sensitivity = Number(sensInput.value);
        if (sensVal) sensVal.textContent = `${draft.sensitivity.toFixed(2)}x`;
      });

      this.root.querySelector('#m-sound')?.addEventListener('click', () => {
        draft.soundEnabled = !draft.soundEnabled;
        render();
      });
      this.root.querySelector('#m-ambience')?.addEventListener('click', () => {
        draft.ambienceEnabled = !draft.ambienceEnabled;
        render();
      });
      this.root.querySelector('#m-presence')?.addEventListener('click', () => {
        draft.roomPresenceEnabled = !draft.roomPresenceEnabled;
        render();
      });
      this.root.querySelector('#m-campresence')?.addEventListener('click', () => {
        draft.cameraPresenceEnabled = !draft.cameraPresenceEnabled;
        render();
      });
      this.root.querySelector('#m-brk-alt')?.addEventListener('click', () => {
        draft.breakFormat = 'alternate';
        render();
      });
      this.root.querySelector('#m-brk-win')?.addEventListener('click', () => {
        draft.breakFormat = 'winner';
        render();
      });
      this.root.querySelector('#m-clock')?.addEventListener('click', () => {
        draft.shotClockEnabled = !draft.shotClockEnabled;
        render();
      });
      this.root.querySelector('#m-doublehit')?.addEventListener('click', () => {
        draft.enforceDoubleHit = !draft.enforceDoubleHit;
        draft.realismPreset = 'custom';
        render();
      });
      this.root.querySelector('#m-halos')?.addEventListener('click', () => {
        draft.showTargetHalos = !draft.showTargetHalos;
        draft.realismPreset = 'custom';
        render();
      });
      this.root.querySelector('#m-resume')?.addEventListener('click', () => {
        const modeChanged = draft.mode !== settings.mode || draft.opponentType !== settings.opponentType;
        this.hide();
        this.cb.onApplySettings(draft, modeChanged);
        if (!modeChanged) this.cb.onResume();
      });

      this.root.querySelector('#m-start')?.addEventListener('click', () => {
        this.hide();
        this.cb.onApplySettings(draft, true);
      });
    };

    void isZh;
    render();
  }

  public showDecision(decision: PendingDecision, language: Language): void {
    this.disposeCuePreview();
    const zh = language === 'zh';
    this.root.classList.add('visible');
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card decision-card">
          <h2 class="dec-title">${zh ? decision.titleZh : decision.titleEn}</h2>
          <p class="dec-detail">${zh ? decision.detailZh : decision.detailEn}</p>
          <div class="dec-choices">
            ${decision.choices
              .map(
                (c) => `
              <button class="dec-btn" data-choice="${c.id}">
                <span class="dec-btn-title">${zh ? c.labelZh : c.labelEn}</span>
                ${
                  (zh ? c.descriptionZh : c.descriptionEn)
                    ? `<span class="dec-btn-sub">${zh ? c.descriptionZh : c.descriptionEn}</span>`
                    : ''
                }
              </button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('.dec-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.choice!;
        this.hide();
        this.cb.onSelectDecision(id);
      });
    });
  }

  public showFrameOver(params: {
    winnerLabel: string;
    reason: string;
    scoreLine: string;
    language: Language;
    isMatchOver?: boolean;
    nextLabelZh?: string;
    nextLabelEn?: string;
    summaryStats?: Array<{ labelZh: string; labelEn: string; value: string }>;
  }): void {
    this.disposeCuePreview();
    const zh = params.language === 'zh';
    const statsHtml =
      params.summaryStats && params.summaryStats.length > 0
        ? `<div class="summary-stats-grid">
            ${params.summaryStats
              .map(
                (s) => `
              <div class="summary-stat-box">
                <div class="summary-stat-val">${s.value}</div>
                <div class="summary-stat-lbl">${zh ? s.labelZh : s.labelEn}</div>
              </div>`
              )
              .join('')}
          </div>`
        : '';
    const btnText = params.isMatchOver
      ? zh
        ? params.nextLabelZh ?? '开始新赛局'
        : params.nextLabelEn ?? 'New Match'
      : zh
        ? params.nextLabelZh ?? '下一局'
        : params.nextLabelEn ?? 'Next Frame';
    this.root.classList.add('visible');
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card decision-card" style="max-width:460px">
          <div class="win-crown">${params.isMatchOver ? '🏆' : '★'}</div>
          <h2 class="dec-title">${params.winnerLabel}</h2>
          <p class="dec-detail">${params.reason}</p>
          <div class="win-score">${params.scoreLine}</div>
          ${statsHtml}
          <div class="modal-footer">
            <button class="btn-secondary" id="f-lobby">${zh ? '模式大厅' : 'Mode Lobby'}</button>
            <button class="btn-primary" id="f-next">${btnText}</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#f-lobby')?.addEventListener('click', () => {
      this.hide();
      this.cb.onOpenLobby();
    });
    this.root.querySelector('#f-next')?.addEventListener('click', () => {
      this.hide();
      this.cb.onNextFrame();
    });
  }
  public showSetupsModal(setups: SavedTableSetup[], language: Language): void {
    this.disposeCuePreview();
    const zh = language === 'zh';
    this.root.classList.add('visible');
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card decision-card" style="max-width:520px;text-align:left">
          <h2 class="dec-title" style="text-align:left">${zh ? '自定义球型存档与 JSON 分享 (最多 20 槽)' : 'Saved Table Setups & JSON (20 Slots)'}</h2>
          <div style="display:flex;gap:8px;margin-bottom:10px">
            <input class="setup-input" id="setup-name-input" placeholder="${zh ? '输入当前球型名称（如：中袋低杆练习）' : 'Name current table setup...'}" />
            <button class="btn-primary" id="setup-save-btn" style="white-space:nowrap">${zh ? '保存当前' : 'Save Current'}</button>
          </div>
          <div class="setup-list" id="setup-list-box">
            ${
              setups.length === 0
                ? `<p class="drill-goal">${zh ? '暂无保存球型。先按 L 拖拽摆球或击出想练的球型，再点「保存当前」。' : 'No saved setups yet. Arrange balls with L and click Save Current.'}</p>`
                : setups
                    .map(
                      (s) => `
                <div class="setup-row">
                  <div>
                    <div class="setup-name">${s.name}</div>
                    <div class="setup-meta">${s.mode} · ${s.balls.length} ${zh ? '颗球' : 'balls'}</div>
                  </div>
                  <div style="display:flex;gap:5px">
                    <button class="practice-btn" data-load="${s.id}">${zh ? '载入' : 'Load'}</button>
                    <button class="practice-btn" data-export="${s.id}">JSON</button>
                    <button class="practice-btn" data-del="${s.id}">✕</button>
                  </div>
                </div>`
                    )
                    .join('')
            }
          </div>
          <div style="margin-top:8px">
            <label class="sec-label">${zh ? '导入 / 导出紧凑 JSON' : 'Import / Export Compact JSON'}</label>
            <textarea class="setup-input" id="setup-json-box" rows="3" placeholder="${zh ? '粘贴球型 JSON 到此处后点击「导入并载入」...' : 'Paste setup JSON here and click Import...'}"></textarea>
            <div id="setup-json-msg" class="drill-goal" style="margin-top:4px"></div>
          </div>
          <div class="modal-footer" style="margin-top:10px">
            <button class="btn-secondary" id="setup-import-btn">${zh ? '导入 JSON 并载入' : 'Import JSON'}</button>
            <button class="btn-primary" id="setup-close-btn">${zh ? '返回球桌' : 'Back to Table'}</button>
          </div>
        </div>
      </div>
    `;

    const nameInput = this.root.querySelector<HTMLInputElement>('#setup-name-input')!;
    const jsonBox = this.root.querySelector<HTMLTextAreaElement>('#setup-json-box')!;
    const msgEl = this.root.querySelector<HTMLElement>('#setup-json-msg')!;

    this.root.querySelector('#setup-save-btn')?.addEventListener('click', () => {
      this.cb.onSaveSetup(nameInput.value);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-load]').forEach((b) => {
      b.addEventListener('click', () => {
        this.hide();
        this.cb.onLoadSetup(b.dataset.load!);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((b) => {
      b.addEventListener('click', () => {
        const txt = this.cb.onExportSetupJson(b.dataset.export!);
        jsonBox.value = txt;
        jsonBox.select();
        if (navigator.clipboard) {
          void navigator.clipboard.writeText(txt).catch(() => {});
        }
        msgEl.textContent = zh ? '✓ 已生成 JSON（并尝试复制到剪贴板）' : '✓ JSON exported (copied to clipboard if allowed)';
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onDeleteSetup(b.dataset.del!);
      });
    });
    this.root.querySelector('#setup-import-btn')?.addEventListener('click', () => {
      const ok = this.cb.onImportSetupJson(jsonBox.value);
      if (ok) {
        this.hide();
      } else {
        msgEl.textContent = zh ? '✕ JSON 格式无效或缺少白球' : '✕ Invalid setup JSON or missing cue ball';
      }
    });
    this.root.querySelector('#setup-close-btn')?.addEventListener('click', () => {
      this.hide();
      this.cb.onResume();
    });
  }

  public showDrillResult(params: {
    title: string;
    passed: boolean;
    starsEarned: number;
    detail: string;
    nextDrillId: string | null;
    language: Language;
  }): void {
    this.disposeCuePreview();
    const zh = params.language === 'zh';
    const starsStr = '★'.repeat(params.starsEarned) + '☆'.repeat(Math.max(0, 3 - params.starsEarned));
    this.root.classList.add('visible');
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card decision-card">
          <div class="win-crown">${params.passed ? starsStr : '○'}</div>
          <h2 class="dec-title">${params.title} · ${params.passed ? (zh ? '通关！' : 'Passed!') : zh ? '继续加油' : 'Try Again'}</h2>
          <p class="dec-detail">${params.detail}</p>
          <div class="modal-footer">
            <button class="btn-secondary" id="dr-lobby">${zh ? '模式大厅' : 'Mode Lobby'}</button>
            <button class="btn-secondary" id="dr-retry">${zh ? '再练一次' : 'Retry Drill'}</button>
            ${params.nextDrillId ? `<button class="btn-primary" id="dr-next">${zh ? '下一训练关' : 'Next Drill'}</button>` : ''}
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#dr-lobby')?.addEventListener('click', () => {
      this.hide();
      this.cb.onOpenLobby();
    });
    this.root.querySelector('#dr-retry')?.addEventListener('click', () => {
      this.hide();
      this.cb.onRestartDrill();
    });
    if (params.nextDrillId) {
      this.root.querySelector('#dr-next')?.addEventListener('click', () => {
        this.hide();
        this.cb.onStartDrill(params.nextDrillId!, {
          // GameApp uses its current settings when launching next drill
        } as GameSettings);
      });
    }
  }
}
