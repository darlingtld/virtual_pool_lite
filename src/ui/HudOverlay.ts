import type {
  AimAssistLevel,
  GameSettings,
  HudSnapshot,
  Language,
} from '../types/game';
import { powerNormToSpeed, type CueControlState } from '../input/CueController';

export interface HudCallbacks {
  onOpenMenu: () => void;
  onToggleStrokeMode: () => void;
  onCycleAimAssist: () => void;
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
  private spinCanvas!: HTMLCanvasElement;
  private elevValueEl!: HTMLElement;
  private powerTrackEl!: HTMLElement;
  private powerFillEl!: HTMLElement;
  private powerCapLineEl!: HTMLElement;
  private powerReadoutEl!: HTMLElement;
  private powerPresetBtns: HTMLButtonElement[] = [];
  private strokeModeBtn!: HTMLButtonElement;
  private assistBtn!: HTMLButtonElement;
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
          <button class="hud-pill" id="hud-assist-btn" title="T">T 辅助线</button>
          <button class="hud-pill" id="hud-stroke-btn" title="M">VP4 推拉</button>
          <button class="hud-pill hud-pill-gold" id="hud-menu-btn" title="Esc">菜单 (Esc)</button>
        </div>
      </div>

      <div class="hud-banner-wrap">
        <div class="hud-banner" id="hud-banner"></div>
        <div class="snooker-color-bar hidden" id="hud-snooker-colors"></div>
        <button class="hud-concede-btn hidden" id="hud-concede-btn">超分认输</button>
      </div>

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
        <div class="cue-widget">
          <canvas id="hud-spin-canvas" width="116" height="116"></canvas>
          <div class="cue-widget-meta">
            <span id="hud-elev-val">俯角 3.5°</span>
            <button class="mini-link" id="hud-spin-reset">归中 (R)</button>
          </div>
        </div>
      </div>
    `;

    this.topBar = this.root.querySelector('#hud-scoreboard')!;
    this.bannerEl = this.root.querySelector('#hud-banner')!;
    this.snookerColorsEl = this.root.querySelector('#hud-snooker-colors')!;
    this.concedeBtn = this.root.querySelector('#hud-concede-btn')!;
    this.spinCanvas = this.root.querySelector('#hud-spin-canvas')!;
    this.elevValueEl = this.root.querySelector('#hud-elev-val')!;
    this.powerTrackEl = this.root.querySelector('#hud-power-track')!;
    this.powerFillEl = this.root.querySelector('#hud-power-fill')!;
    this.powerCapLineEl = this.root.querySelector('#hud-power-cap')!;
    this.powerReadoutEl = this.root.querySelector('#hud-power-readout')!;
    this.powerPresetBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.pwr-chip'));
    this.strokeModeBtn = this.root.querySelector('#hud-stroke-btn')!;
    this.assistBtn = this.root.querySelector('#hud-assist-btn')!;
    this.quickShotBtn = this.root.querySelector('#hud-quick-shot')!;
    this.hintBarEl = this.root.querySelector('#hud-hints')!;

    this.root.querySelector('#hud-menu-btn')!.addEventListener('click', () => this.cb.onOpenMenu());
    this.root.querySelector('#hud-zoom-in')!.addEventListener('click', () => this.cb.onZoomStep(-1.4));
    this.root.querySelector('#hud-zoom-out')!.addEventListener('click', () => this.cb.onZoomStep(1.4));
    this.strokeModeBtn.addEventListener('click', () => this.cb.onToggleStrokeMode());
    this.assistBtn.addEventListener('click', () => this.cb.onCycleAimAssist());
    this.root.querySelector('#hud-spin-reset')!.addEventListener('click', () => this.cb.onSpinReset());
    this.concedeBtn.addEventListener('click', () => this.cb.onConcede());
    this.quickShotBtn.addEventListener('click', () => this.cb.onQuickFire());
    // Interactive Power Slider (click or drag vertical track)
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

  public update(
    hud: HudSnapshot,
    settings: GameSettings,
    cueState: CueControlState,
    aiNameZh: string,
    aiNameEn: string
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
        ? `<div class="mode-sub">${isZh ? '台面余分' : 'Rem'}: ${hud.snookerRemainingPoints ?? 0}</div>`
        : `<div class="mode-sub">${isZh ? hud.targetDescriptionZh : hud.targetDescriptionEn}</div>`;

    const scoreboardHtml = `
      <div class="player-card ${hud.activePlayer === 0 ? 'active' : ''}">
        <div class="p-row"><span class="p-name">${p1Name}</span><span class="p-frames">(${hud.players[0].framesWon})</span></div>
        <div class="p-row"><span class="p-score">${hud.players[0].score}</span>${p0Sub}</div>
      </div>
      <div class="score-center">
        <div class="mode-badge">${modeTitle}</div>
        ${centerMeta}
      </div>
      <div class="player-card right ${hud.activePlayer === 1 ? 'active' : ''}">
        <div class="p-row"><span class="p-frames">(${hud.players[1].framesWon})</span><span class="p-name">${p2Name}</span></div>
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

    const quickLabel = isZh ? '出杆' : 'Shoot';
    if (quickLabel !== this.lastQuickShotText) {
      this.lastQuickShotText = quickLabel;
      this.quickShotBtn.textContent = quickLabel;
    }

    // Power / stroke meter & adjustable cap readout
    const limitPct = Math.round(Math.max(0.12, Math.min(1, cueState.powerLimit)) * 100);
    const activeRatio = cueState.isCharging || cueState.isStroking ? cueState.chargeRatio : cueState.powerLimit;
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
    if (
      Math.abs(cueState.tipX - this.lastTipX) > 0.004 ||
      Math.abs(cueState.tipY - this.lastTipY) > 0.004
    ) {
      this.lastTipX = cueState.tipX;
      this.lastTipY = cueState.tipY;
      this.drawSpinBall(cueState.tipX, cueState.tipY);
    }

    // Bottom-left compact keybinds
    const hintsText = isZh
      ? settings.strokeMode === 'vp4_stroke'
        ? '左键/S 推拉击球 · 滚轮/Z·X 缩放 · Q/W 调力度 · Shift 精瞄 · 右键/V 环视 · O 俯视 · C 回位 · E 塞球 · B 扎杆 · T 辅助'
        : '左键/Space 蓄力击球 · 滚轮/Z·X 缩放 · Q/W 调力度 · Shift 精瞄 · 右键/V 环视 · O 俯视 · C 回位 · E 塞球 · B 扎杆 · T 辅助'
      : settings.strokeMode === 'vp4_stroke'
        ? 'LMB/S Stroke · Wheel/Z·X Zoom · Q/W Power · Shift Micro · RMB/V Walk · O Top · C Aim · E Spin · B Elev · T Track'
        : 'LMB/Space Charge · Wheel/Z·X Zoom · Q/W Power · Shift Micro · RMB/V Walk · O Top · C Aim · E Spin · B Elev · T Track';
    if (hintsText !== this.lastHintsText) {
      this.lastHintsText = hintsText;
      this.hintBarEl.textContent = hintsText;
    }
  }

  private formatAssist(level: AimAssistLevel, isZh: boolean): string {
    if (level === 'full') return isZh ? '全轨迹' : 'Full Track';
    if (level === 'ghost') return isZh ? '假想球' : 'Ghost Ball';
    return isZh ? '无辅助' : 'Assist Off';
  }

  private drawSpinBall(tipX: number, tipY: number): void {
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

    // Miscue boundary ring (0.78 R)
    const tipNorm = Math.hypot(tipX, tipY);
    const miscueRisk = tipNorm > 0.78;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = miscueRisk ? 'rgba(232, 92, 62, 0.9)' : 'rgba(50, 90, 70, 0.32)';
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
