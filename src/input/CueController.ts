import type { ReplayCameraMode, StrokeMode, StrokeStraightnessMode } from '../types/game';
import { evaluateStrokeStraightness, type StrokeStraightnessResult } from '../physics/cueKit';
interface NativeBridgeHost {
  postMessage(message: { type: 'lockPointer' | 'unlockPointer' }): void;
}

interface TauriInternalsBridge {
  invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
}

declare global {
  interface Window {
    __vpNativeMouseDelta?: (dx: number, dy: number, buttons: number) => void;
    __vpNativePointerUnlocked?: () => void;
    __vpNativeZoomDelta?: (delta: number) => void;
    __TAURI_INTERNALS__?: TauriInternalsBridge;
    webkit?: {
      messageHandlers?: {
        vpHost?: NativeBridgeHost;
      };
    };
  }
}

export const MIN_POWER_LIMIT = 0.12;
export const DEFAULT_NORMAL_POWER = 0.52;
export const DEFAULT_BREAK_POWER = 0.88;

/**
 * Realistic non-linear billiards power curve (0..1 -> m/s):
 * 0.25 -> 0.89 m/s (soft safety), 0.50 -> 2.56 m/s (normal pot),
 * 0.70 -> 4.57 m/s (firm draw/position), 0.90 -> 7.12 m/s, 1.00 -> 8.60 m/s (full break).
 */
export function powerNormToSpeed(powerNorm: number): number {
  const p = Math.max(0.05, Math.min(1, powerNorm));
  return 0.25 + 8.35 * Math.pow(p, 1.85);
}

export function speedToPowerNorm(speed: number): number {
  const ratio = Math.max(0, Math.min(1, (speed - 0.25) / 8.35));
  return Math.pow(ratio, 1 / 1.85);
}

export const MAX_BACKSWING_METERS = 0.42;

/**
 * 1-Euro Adaptive Low-Pass Filter (Casiez et al., CHI 2012):
 * Suppresses slow hand micro-jitter while keeping < 4.5 ms phase lag on fast forward strokes.
 */
export class OneEuroFilter1D {
  private readonly minCutoffHz: number;
  private readonly beta: number;
  private readonly dCutoffHz: number;
  private xPrev = 0;
  private dxPrev = 0;
  private tPrevSec = -1;

  constructor(minCutoffHz = 1.2, beta = 18.0, dCutoffHz = 4.0) {
    this.minCutoffHz = minCutoffHz;
    this.beta = beta;
    this.dCutoffHz = dCutoffHz;
  }

  public reset(initialValue = 0): void {
    this.xPrev = initialValue;
    this.dxPrev = 0;
    this.tPrevSec = -1;
  }

  private alpha(dtSec: number, cutoffHz: number): number {
    const tau = 1 / (2 * Math.PI * cutoffHz);
    return 1 / (1 + tau / Math.max(0.0005, dtSec));
  }

  public filter(value: number, tMs: number): number {
    const tSec = tMs * 0.001;
    if (this.tPrevSec < 0) {
      this.xPrev = value;
      this.dxPrev = 0;
      this.tPrevSec = tSec;
      return value;
    }
    const dt = Math.max(0.0005, Math.min(0.08, tSec - this.tPrevSec));
    this.tPrevSec = tSec;

    const dx = (value - this.xPrev) / dt;
    const aD = this.alpha(dt, this.dCutoffHz);
    const edx = aD * dx + (1 - aD) * this.dxPrev;
    this.dxPrev = edx;

    const cutoff = this.minCutoffHz + this.beta * Math.abs(edx);
    const aX = this.alpha(dt, cutoff);
    const xHat = aX * value + (1 - aX) * this.xPrev;
    this.xPrev = xHat;
    return xHat;
  }
}

export interface StrokeSample {
  t: number;
  /** Un-clamped cue tip distance behind cue ball in meters (>0 = backswing, <=0 = crossed contact) */
  pos: number;
}

/**
 * Estimates true forward cue velocity (m/s) from forward-only motion samples.
 * Immune to pauses at the top of the backswing, OS event coalescing spikes, and extreme follow-through clamps.
 */
export function estimateForwardStrokeVelocity(samples: readonly StrokeSample[]): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const first = samples[0];

  // Bound post-impact overshoot past 0 so a single large follow-through frame never inflates contact speed
  const clampedLastPos = Math.max(-0.055, last.pos);
  const totalDist = Math.max(0, first.pos - clampedLastPos);
  const totalDtMs = Math.max(12, last.t - first.t);
  const vWindow = totalDist / (totalDtMs / 1000);

  let contactAnchor = first;
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t >= 20) {
      contactAnchor = samples[i];
      break;
    }
  }
  const contactDist = Math.max(0, contactAnchor.pos - clampedLastPos);
  const contactDtMs = Math.max(14, last.t - contactAnchor.t);
  const vContact = contactDist / (contactDtMs / 1000);

  return 0.6 * vWindow + 0.4 * vContact;
}

/**
 * Biomechanical VP4 push-pull stroke coupling both backswing distance (meters)
 * and measured forward contact velocity (m/s), with linear precision control up to 2.6 m/s,
 * smooth soft-shoulder compression above 2.6 m/s, and a backswing-coupled biomechanical ceiling.
 */
export function computeVP4StrokeSpeed(
  backswingMeters: number,
  forwardVelMps: number,
  powerLimit: number
): number {
  if (backswingMeters < 0.012 || forwardVelMps < 0.24) {
    return 0;
  }
  const effVel =
    forwardVelMps <= 2.6
      ? forwardVelMps
      : 2.6 + 2.8 * Math.log1p((forwardVelMps - 2.6) / 2.8);
  const velTerm = effVel * 1.95;
  const backNorm = Math.min(1, backswingMeters / 0.3);
  const distFactor = 0.34 + 0.66 * Math.pow(backNorm, 0.72);
  const rawSpeed = velTerm * distFactor;
  if (rawSpeed < 0.28) return 0;
  const backswingCeiling = 1.6 + 7.6 * Math.pow(Math.min(1, backswingMeters / 0.36), 0.78);
  const capSpeed = powerNormToSpeed(powerLimit);
  return Math.min(capSpeed, backswingCeiling, Math.min(9.2, rawSpeed));
}

export type AimSpeedModifier = 'normal' | 'fine' | 'fast';

/**
 * Precision mouse horizontal aiming curve:
 * - Slow nudges (1..6 px/frame) stay ultra-fine (~0.0031°/px normal, ~0.00038°/px with Shift)
 *   so long 2m-3m thin cuts line up to sub-millimeter precision without overshoot.
 * - Deliberate fast sweeps (>6 px/frame) accelerate smoothly so turning across the table stays effortless.
 */
export function computeAimMouseDeltaRad(
  dx: number,
  sens: number,
  modifier: AimSpeedModifier = 'normal'
): number {
  const mult = modifier === 'fine' ? 0.12 : modifier === 'fast' ? 4.2 : 1.0;
  const absDx = Math.abs(dx);
  const ramp = absDx > 6 ? Math.min(9.0, Math.pow((absDx - 6) / 18.0, 1.55)) : 0;
  const gain = 0.000055 * (1 + ramp);
  return dx * gain * sens * mult;
}

/**
 * Progressive keyboard aiming rate (rad/s) for A/D and Left/Right arrows:
 * - Short taps (<0.28s) run at ultra-fine 0.038 rad/s (~2.2°/s) for effortless micro-nudging.
 * - Holding >0.28s ramps smoothly up to 0.24 rad/s for wide table sweeps.
 * - Shift locks to sniper 0.0045 rad/s (~0.26°/s); Alt runs fast 0.45 rad/s.
 */
export function computeAimKeyYawRate(
  holdSec: number,
  sens: number,
  modifier: AimSpeedModifier = 'normal'
): number {
  if (modifier === 'fine') return 0.0045 * sens;
  if (modifier === 'fast') return 0.45 * sens;
  const t = Math.max(0, Math.min(1, (holdSec - 0.28) / 0.85));
  const smooth = t * t * (3 - 2 * t);
  return (0.038 + 0.202 * smooth) * sens;
}

export interface CueControlState {
  yaw: number;
  elevationDeg: number;
  /** Actual physical elevation after enforcing table rail & obstructing ball clearance */
  effectiveElevationDeg: number;
  elevationBlockedBy: 'none' | 'bed' | 'rail' | 'ball';
  tipX: number;
  tipY: number;
  pullbackMeters: number;
  /** Adjustable target / maximum power level (0.12..1.0) */
  powerLimit: number;
  chargeRatio: number; // 0..1 when charging or stroking
  /** Last delivered stroke power norm (0..1) so HUD reflects actual mouse-stroke force */
  lastStrikePowerNorm: number;
  isStroking: boolean;
  isCharging: boolean;
  shiftHeld: boolean;
  pointerLocked: boolean;
}

export interface CueControllerCallbacks {
  canInteract: () => boolean;
  canLookAround: () => boolean;
  canZoom: () => boolean;
  isBallInHand: () => boolean;
  isLayoutEditing: () => boolean;
  isAimCameraActive: () => boolean;
  isReplaying: () => boolean;
  getStrokeMode: () => StrokeMode;
  getStrokeStraightnessMode: () => StrokeStraightnessMode;
  getSensitivity: () => number;
  onUnlockAudio: () => void;
  onAimPitchDelta: (deltaDeg: number) => void;
  onWalkOrbitDelta: (deltaYaw: number, deltaPitchDeg: number) => void;
  onFreeLookDelta: (deltaYaw: number, deltaPitchDeg: number) => void;
  onZoomDelta: (delta: number) => void;
  onCameraShortcut: (key: 'v' | 'o' | 'c', toggle?: boolean) => void;
  onSightingDown: () => void;
  onSightingUp: (wasHold: boolean) => void;
  onSightingCyclePocket: () => void;
  onSightingCycleBall: () => void;
  onToggleReplay: () => void;
  onReplayPauseToggle: () => void;
  onReplayRateStep: (delta: -1 | 1) => void;
  onReplayCameraSelect: (cam: ReplayCameraMode) => void;
  onCycleCueKit: () => void;
  onChalkCue: () => void;
  onToggleAimAssist: () => void;
  onToggleStrokeMode: () => void;
  onUseShotClockExtension: () => void;
  onToggleMenu: () => void;
  onToggleRulesHelp: () => void;
  onNominateSnookerColor: (colorNumber: number) => void;
  onStrike: (
    speed: number,
    yaw: number,
    elevationDeg: number,
    tipX: number,
    tipY: number,
    straightness?: StrokeStraightnessResult
  ) => void;
  onBallInHandMove: (ndcX: number, ndcY: number) => void;
  onBallInHandConfirm: () => void;
  onLayoutMouseDown: (ndcX: number, ndcY: number, button: number) => void;
  onLayoutMouseMove: (ndcX: number, ndcY: number) => void;
  onLayoutMouseUp: () => void;
  onToggleLayoutEdit: () => void;
  onUndoShot: () => void;
  onCanvasClick: (ndcX: number, ndcY: number) => void;
  onSkipSettle?: () => boolean;
}

export class CueController {
  public readonly state: CueControlState = {
    yaw: 0,
    elevationDeg: 3.5,
    effectiveElevationDeg: 3.5,
    elevationBlockedBy: 'none',
    tipX: 0,
    tipY: 0,
    pullbackMeters: 0,
    powerLimit: DEFAULT_NORMAL_POWER,
    chargeRatio: 0,
    lastStrikePowerNorm: DEFAULT_NORMAL_POWER,
    isStroking: false,
    isCharging: false,
    shiftHeld: false,
    pointerLocked: false,
  };
  private readonly canvas: HTMLCanvasElement;
  private readonly cb: CueControllerCallbacks;

  private keys = new Set<string>();
  private rightMouseDown = false;
  private leftMouseDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private hasPointerPos = false;
  private aimKeyHoldSec = 0;
  // VP4 push-pull stroke tracking (1-Euro filtered raw stroke + lambda=42 wrist-damped contact alignment)
  private readonly strokeFilter = new OneEuroFilter1D(1.2, 18.0, 4.0);
  private rawStrokePosMeters = 0;
  private strokePosMeters = 0;
  private dampedStrokePosMeters = 0;
  private swingPeakBackMeters = 0;
  private strokeWasMovingForward = false;
  private strokeForwardPx = 0;
  private strokeLateralPx = 0;
  private forwardSamples: StrokeSample[] = [];
  private lastStrokeEventMs = 0;
  private pendingStrikeReady = false;
  // Suppresses residual follow-through mouse movement from jerking the camera right after a strike
  private postStrikeLookLockUntilMs = 0;
  private strokeFollowThroughHeld = false;
  private sightingDownAtMs = 0;
  private sightingPressed = false;
  // Charge bar sweep
  private chargeDir = 1;

  constructor(canvas: HTMLCanvasElement, callbacks: CueControllerCallbacks) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.bindEvents();
  }

  public isNativeMacHost(): boolean {
    return typeof window !== 'undefined' && Boolean(window.webkit?.messageHandlers?.vpHost);
  }

  public isTauriHost(): boolean {
    return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
  }

  public isNativeDesktopHost(): boolean {
    return this.isNativeMacHost() || this.isTauriHost();
  }

  public requestLock(): void {
    if (!this.cb.canInteract() || this.cb.isBallInHand()) return;
    if (this.isNativeMacHost()) {
      window.webkit?.messageHandlers?.vpHost?.postMessage({ type: 'lockPointer' });
      this.state.pointerLocked = true;
    } else if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      const requestPointerLock = this.canvas.requestPointerLock.bind(this.canvas) as (
        options?: { unadjustedMovement?: boolean }
      ) => Promise<void> | void;
      const fallbackLock = () => {
        try {
          const fallback = requestPointerLock();
          if (fallback && typeof fallback.catch === 'function') {
            void fallback.catch(() => {});
          }
        } catch {
          // Fallback drag mode stays active if browser denies pointer lock
        }
      };
      try {
        const result = requestPointerLock({ unadjustedMovement: true });
        if (result && typeof result.catch === 'function') {
          void result.catch(fallbackLock);
        }
      } catch {
        fallbackLock();
      }
    }
  }

  public releaseLock(): void {
    this.cancelStroke();
    if (this.isNativeMacHost()) {
      if (this.state.pointerLocked) {
        window.webkit?.messageHandlers?.vpHost?.postMessage({ type: 'unlockPointer' });
      }
      this.state.pointerLocked = false;
    } else if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    this.state.pointerLocked = false;
  }

  public resetSpinAndElevation(): void {
    this.state.tipX = 0;
    this.state.tipY = 0;
    this.state.elevationDeg = 3.5;
  }

  public setSpin(tipX: number, tipY: number): void {
    const mag = Math.hypot(tipX, tipY);
    if (mag > 0.85) {
      const s = 0.85 / mag;
      this.state.tipX = tipX * s;
      this.state.tipY = tipY * s;
    } else {
      this.state.tipX = tipX;
      this.state.tipY = tipY;
    }
  }

  public setElevation(deg: number): void {
    this.state.elevationDeg = Math.max(2, Math.min(78, deg));
  }

  public setPowerLimit(power: number): void {
    this.state.powerLimit = Math.max(MIN_POWER_LIMIT, Math.min(1, power));
  }

  public adjustPowerLimit(delta: number): void {
    this.setPowerLimit(Math.round((this.state.powerLimit + delta) * 100) / 100);
  }

  public cancelStroke(): void {
    this.state.isStroking = false;
    this.state.isCharging = false;
    this.state.pullbackMeters = 0;
    this.state.chargeRatio = 0;
    this.rawStrokePosMeters = 0;
    this.strokePosMeters = 0;
    this.dampedStrokePosMeters = 0;
    this.swingPeakBackMeters = 0;
    this.strokeWasMovingForward = false;
    this.forwardSamples.length = 0;
    this.pendingStrikeReady = false;
    this.strokeFilter.reset(0);
  }
  public triggerChargeShot(powerNorm?: number): void {
    const p = powerNorm ?? this.state.powerLimit;
    const speed = powerNormToSpeed(p);
    this.cancelStroke();
    this.state.lastStrikePowerNorm = p;
    this.postStrikeLookLockUntilMs = performance.now() + 280;
    this.cb.onStrike(
      speed,
      this.state.yaw,
      this.state.elevationDeg,
      this.state.tipX,
      this.state.tipY
    );
  }
  public updateCameraZoomKeys(dt: number): void {
    if (!this.cb.canZoom()) return;
    const zoomRate = 3.2;
    if (this.keys.has('KeyZ') || this.keys.has('PageUp')) {
      this.cb.onZoomDelta(-zoomRate * dt);
    }
    if (this.keys.has('KeyX') || this.keys.has('PageDown')) {
      this.cb.onZoomDelta(zoomRate * dt);
    }
  }

  private fireAlignedVP4Strike(nowMs: number): void {
    const strokeVelScale = 0.78;
    const forwardVelMps = estimateForwardStrokeVelocity(this.forwardSamples) * strokeVelScale;
    const strikeSpeed = computeVP4StrokeSpeed(
      this.swingPeakBackMeters,
      forwardVelMps,
      this.state.powerLimit
    );

    if (strikeSpeed > 0) {
      const straightness = evaluateStrokeStraightness(
        this.strokeLateralPx,
        this.strokeForwardPx,
        this.cb.getStrokeStraightnessMode()
      );
      const finalYaw = this.state.yaw + straightness.yawErrorRad;
      const finalTipX = Math.max(-0.84, Math.min(0.84, this.state.tipX + straightness.tipXError));
      const deliveredNorm = speedToPowerNorm(strikeSpeed);
      this.cancelStroke();
      this.state.lastStrikePowerNorm = deliveredNorm;
      this.postStrikeLookLockUntilMs = nowMs + 280;
      this.strokeFollowThroughHeld = this.leftMouseDown || this.keys.has('KeyS');
      this.cb.onStrike(
        strikeSpeed,
        finalYaw,
        this.state.elevationDeg,
        finalTipX,
        this.state.tipY,
        straightness
      );
    } else {
      // Gentle slow return cancels cleanly so player can re-address or feather again
      this.rawStrokePosMeters = 0;
      this.strokePosMeters = 0;
      this.dampedStrokePosMeters = 0;
      this.swingPeakBackMeters = 0;
      this.strokeWasMovingForward = false;
      this.strokeForwardPx = 0;
      this.strokeLateralPx = 0;
      this.forwardSamples.length = 0;
      this.pendingStrikeReady = false;
      this.strokeFilter.reset(0);
      this.state.pullbackMeters = 0;
      this.state.chargeRatio = 0;
    }
  }

  public update(dt: number): void {
    this.state.shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    if (!this.cb.canInteract() || this.cb.isLayoutEditing()) {
      this.aimKeyHoldSec = 0;
      return;
    }
    // Keyboard fine aiming with progressive tap-to-hold ramp + microscopic Shift micro-aim
    const sens = this.cb.getSensitivity();
    const isFine = this.state.shiftHeld;
    const isFast = this.keys.has('AltLeft') || this.keys.has('AltRight');
    const mod: AimSpeedModifier = isFine ? 'fine' : isFast ? 'fast' : 'normal';
    const turningLeft = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const turningRight = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    if (turningLeft !== turningRight) {
      const yawRate = computeAimKeyYawRate(this.aimKeyHoldSec, sens, mod);
      this.state.yaw += (turningRight ? 1 : -1) * yawRate * dt;
      this.aimKeyHoldSec = Math.min(2.0, this.aimKeyHoldSec + dt);
    } else {
      this.aimKeyHoldSec = 0;
    }
    if (this.keys.has('ArrowUp')) {
      this.cb.onAimPitchDelta((isFine ? 4 : 16) * dt);
    }
    if (this.keys.has('ArrowDown')) {
      this.cb.onAimPitchDelta(-(isFine ? 4 : 16) * dt);
    }
    if (this.state.isCharging) {
      const cap = this.state.powerLimit;
      const chargeSpeed = Math.max(0.45, cap * 0.88);
      this.state.chargeRatio += this.chargeDir * chargeSpeed * dt;
      if (this.state.chargeRatio >= cap) {
        this.state.chargeRatio = cap;
        this.chargeDir = -1;
      } else if (this.state.chargeRatio <= 0.04) {
        this.state.chargeRatio = 0.04;
        this.chargeDir = 1;
      }
      this.state.pullbackMeters = this.state.chargeRatio * 0.32;
    } else if (this.state.isStroking && this.cb.getStrokeMode() === 'vp4_stroke') {
      // Wrist spring inertia (lambda = 42) + exact contact-frame alignment at dampedPos <= 0
      const prevDamped = this.dampedStrokePosMeters;
      const k = 1 - Math.exp(-42 * Math.min(0.05, dt));
      const targetPos = this.pendingStrikeReady ? Math.min(-0.008, this.strokePosMeters) : this.strokePosMeters;
      const nextDamped = prevDamped + (targetPos - prevDamped) * k;
      this.dampedStrokePosMeters = nextDamped;
      this.state.pullbackMeters = Math.max(0, nextDamped);

      if ((prevDamped > 0 && nextDamped <= 0.0008) || (this.pendingStrikeReady && nextDamped <= 0.0015)) {
        this.fireAlignedVP4Strike(performance.now());
      }
    }
  }

  private handleRawDelta(dx: number, dy: number, eventTimeMs?: number): void {
    if (this.cb.isBallInHand()) return;

    const sens = this.cb.getSensitivity();

    // After striking (SIMULATING) or during AI turn: allow free first-person head look
    // AFTER the stroke follow-through button is released and grace window passes
    if (!this.cb.canInteract()) {
      if (!this.cb.canLookAround()) return;
      if (this.strokeFollowThroughHeld || performance.now() < this.postStrikeLookLockUntilMs) {
        return;
      }
      if (this.rightMouseDown) {
        this.cb.onWalkOrbitDelta(dx * 0.0045 * sens, dy * 0.16 * sens);
      } else {
        this.cb.onFreeLookDelta(dx * 0.0032 * sens, dy * 0.14 * sens);
      }
      return;
    }

    const now = eventTimeMs !== undefined && eventTimeMs > 0 ? eventTimeMs : performance.now();

    // 1. Spin adjustment (hold E + drag) — aim & camera stay locked
    if (this.keys.has('KeyE')) {
      this.setSpin(this.state.tipX + dx * 0.0042 * sens, this.state.tipY - dy * 0.0042 * sens);
      return;
    }

    // 2. Cue elevation adjustment (hold B + vertical drag) — aim & camera stay locked
    if (this.keys.has('KeyB')) {
      this.setElevation(this.state.elevationDeg - dy * 0.18 * sens);
      return;
    }

    // 3. Power Charge Mode active — lock aim & camera completely so hand tremor never shifts aim!
    if (this.state.isCharging) {
      return;
    }

    // 4. VP4 Push-Pull Stroke active: 1-Euro filtered stroke + lambda=42 wrist damping aligned at pos = 0
    if (this.state.isStroking && this.cb.getStrokeMode() === 'vp4_stroke') {
      const prevFiltered = this.strokePosMeters;
      const metersPerPx = 0.0022 * (0.72 + sens * 0.28);
      const strokeVelScale = 0.78;
      this.rawStrokePosMeters = Math.max(
        -0.06,
        Math.min(MAX_BACKSWING_METERS, this.rawStrokePosMeters + dy * metersPerPx)
      );
      const filteredNextPos = this.strokeFilter.filter(this.rawStrokePosMeters, now);
      const deltaMeters = filteredNextPos - prevFiltered;
      this.strokePosMeters = Math.max(-0.045, Math.min(MAX_BACKSWING_METERS, filteredNextPos));

      // Support natural practice feathering: pulling back resets forward delivery & straightness trackers
      if (deltaMeters > 0.00025) {
        this.pendingStrikeReady = false;
        if (this.strokeWasMovingForward) {
          this.swingPeakBackMeters = this.strokePosMeters;
          this.strokeWasMovingForward = false;
        } else if (this.strokePosMeters > this.swingPeakBackMeters) {
          this.swingPeakBackMeters = this.strokePosMeters;
        }
        this.strokeForwardPx = 0;
        this.strokeLateralPx = 0;
        this.forwardSamples.length = 0;
      } else if (deltaMeters < -0.00025) {
        if (!this.strokeWasMovingForward) {
          if (filteredNextPos <= 0 || this.swingPeakBackMeters - filteredNextPos >= 0.004) {
            this.strokeWasMovingForward = true;
            const gapMs = now - this.lastStrokeEventMs;
            const t0 = gapMs > 0 && gapMs <= 24 ? this.lastStrokeEventMs : now - 14;
            this.forwardSamples = [{ t: t0, pos: prevFiltered }];
          }
        }
        if (this.strokeWasMovingForward) {
          this.forwardSamples.push({ t: now, pos: filteredNextPos });
          const cutoff = now - 80;
          while (this.forwardSamples.length > 2 && this.forwardSamples[0].t < cutoff) {
            this.forwardSamples.shift();
          }
          this.strokeForwardPx += Math.max(0, -dy);
          this.strokeLateralPx += dx;
        }
      }
      this.lastStrokeEventMs = now;

      // Advance wrist damper immediately along coalesced sub-events so fast strokes cross 0 on the exact frame
      const prevDamped = this.dampedStrokePosMeters;
      const subStepK = 1 - Math.exp(-42 * 0.008);
      this.dampedStrokePosMeters =
        prevDamped + (this.strokePosMeters - prevDamped) * subStepK;
      this.state.pullbackMeters = Math.max(0, this.dampedStrokePosMeters);

      if (this.strokeWasMovingForward && this.forwardSamples.length >= 2) {
        const liveVel = estimateForwardStrokeVelocity(this.forwardSamples) * strokeVelScale;
        const liveSpeed = computeVP4StrokeSpeed(this.swingPeakBackMeters, liveVel, this.state.powerLimit);
        this.state.chargeRatio =
          liveSpeed > 0 ? Math.min(this.state.powerLimit, speedToPowerNorm(liveSpeed)) : 0;
      } else {
        const expectedVel = 0.4 + this.state.pullbackMeters * 6.8;
        const expectedSpeed = computeVP4StrokeSpeed(
          this.state.pullbackMeters,
          expectedVel,
          this.state.powerLimit
        );
        this.state.chargeRatio =
          expectedSpeed > 0 ? Math.min(this.state.powerLimit, speedToPowerNorm(expectedSpeed)) : 0;
      }

      if (prevFiltered > 0 && filteredNextPos <= 0) {
        this.pendingStrikeReady = true;
      }
      if ((prevDamped > 0 && this.dampedStrokePosMeters <= 0.0008) || (this.pendingStrikeReady && this.dampedStrokePosMeters <= 0.002)) {
        this.fireAlignedVP4Strike(now);
      }
      return;
    }

    // 5. Free walk-around / sighting / replay orbit (Right-drag OR any move when outside Aim stance!)
    if (this.rightMouseDown || !this.cb.isAimCameraActive()) {
      this.cb.onWalkOrbitDelta(dx * 0.0045 * sens, dy * 0.16 * sens);
      return;
    }

    // 6. Standard aiming: sub-millimeter slow-nudge precision with smooth fast-sweep ramp
    const isFine = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isFast = this.keys.has('AltLeft') || this.keys.has('AltRight');
    const mod: AimSpeedModifier = isFine ? 'fine' : isFast ? 'fast' : 'normal';
    this.state.yaw += computeAimMouseDeltaRad(dx, sens, mod);
    const pitchMult = isFine ? 0.15 : isFast ? 1.3 : 1.0;
    this.cb.onAimPitchDelta(dy * 0.026 * sens * pitchMult);
  }

  private beginStrokeOrCharge(): void {
    if (!this.cb.canInteract() || this.cb.isBallInHand() || this.cb.isLayoutEditing()) return;
    const mode = this.cb.getStrokeMode();
    if (mode === 'vp4_stroke') {
      this.state.isStroking = true;
      this.rawStrokePosMeters = 0;
      this.strokePosMeters = 0;
      this.dampedStrokePosMeters = 0;
      this.swingPeakBackMeters = 0;
      this.strokeWasMovingForward = false;
      this.strokeForwardPx = 0;
      this.strokeLateralPx = 0;
      this.forwardSamples = [];
      this.pendingStrikeReady = false;
      this.strokeFilter.reset(0);
      this.lastStrokeEventMs = performance.now();
    } else {
      this.state.isCharging = true;
      this.state.chargeRatio = 0.06;
      this.chargeDir = 1;
    }
  }

  private endStrokeOrCharge(): void {
    if (this.state.isCharging) {
      const power = this.state.chargeRatio;
      this.triggerChargeShot(power);
      return;
    }
    if (this.state.isStroking) {
      this.cancelStroke();
    }
  }

  private clientToNdc(clientX: number, clientY: number): { ndcX: number; ndcY: number } {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    return { ndcX, ndcY };
  }

  private bindEvents(): void {
    // Native macOS Swift bridge hook
    window.__vpNativeMouseDelta = (dx: number, dy: number, _buttons: number) => {
      this.handleRawDelta(dx, dy);
    };
    window.__vpNativePointerUnlocked = () => {
      this.state.pointerLocked = false;
      this.cancelStroke();
    };

    document.addEventListener('pointerlockchange', () => {
      if (!this.isNativeMacHost()) {
        this.state.pointerLocked = document.pointerLockElement === this.canvas;
        if (!this.state.pointerLocked) {
          this.cancelStroke();
        }
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('mousedown', (e) => {
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.hasPointerPos = true;
      this.cb.onUnlockAudio();

      // Any mouse button skips the remaining post-shot settle beat (zero-latency interrupt)
      this.cb.onSkipSettle?.();

      if (!this.cb.canInteract()) {
        // Allow clicking/dragging to look around freely after strike or during AI turn
        if (!this.cb.canLookAround()) return;
        if (e.button === 2) {
          this.rightMouseDown = true;
          this.cb.onCameraShortcut('v');
        } else if (e.button === 0) {
          this.leftMouseDown = true;
        }
        return;
      }

      const { ndcX, ndcY } = this.clientToNdc(e.clientX, e.clientY);

      if (this.cb.isLayoutEditing()) {
        this.cb.onLayoutMouseDown(ndcX, ndcY, e.button);
        return;
      }

      if (this.cb.isBallInHand()) {
        if (e.button === 0) {
          this.cb.onBallInHandMove(ndcX, ndcY);
          this.cb.onBallInHandConfirm();
        }
        return;
      }
      if (e.button === 2) {
        this.rightMouseDown = true;
        this.cb.onCameraShortcut('v');
        return;
      }

      if (e.button === 0) {
        this.cb.onCanvasClick(ndcX, ndcY);
        // First click when unlocked acquires pointer lock cleanly for aiming without triggering an accidental shot
        if (!this.state.pointerLocked && this.isNativeDesktopHost()) {
          this.requestLock();
          return;
        }
        this.leftMouseDown = true;
        if (!this.state.pointerLocked) {
          this.requestLock();
        }
        this.beginStrokeOrCharge();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (this.cb.isLayoutEditing()) {
        this.cb.onLayoutMouseUp();
        return;
      }
      if (e.button === 2) {
        this.rightMouseDown = false;
      }
      if (e.button === 0) {
        this.strokeFollowThroughHeld = false;
        if (this.leftMouseDown) {
          this.leftMouseDown = false;
          this.endStrokeOrCharge();
        }
      }
    });
    const handlePointerMoveEvent = (e: PointerEvent | MouseEvent): void => {
      const coalesced: Array<PointerEvent | MouseEvent> =
        'getCoalescedEvents' in e && typeof e.getCoalescedEvents === 'function'
          ? (e.getCoalescedEvents() as PointerEvent[])
          : [];
      const events = coalesced.length > 0 ? coalesced : [e];

      if (this.cb.isLayoutEditing()) {
        const lastEv = events[events.length - 1];
        this.lastPointerX = lastEv.clientX;
        this.lastPointerY = lastEv.clientY;
        this.hasPointerPos = true;
        const { ndcX, ndcY } = this.clientToNdc(lastEv.clientX, lastEv.clientY);
        this.cb.onLayoutMouseMove(ndcX, ndcY);
        return;
      }
      if (this.cb.isBallInHand()) {
        const lastEv = events[events.length - 1];
        this.lastPointerX = lastEv.clientX;
        this.lastPointerY = lastEv.clientY;
        this.hasPointerPos = true;
        const { ndcX, ndcY } = this.clientToNdc(lastEv.clientX, lastEv.clientY);
        this.cb.onBallInHandMove(ndcX, ndcY);
        return;
      }

      // In native macOS host when locked, deltas come via __vpNativeMouseDelta
      if (this.isNativeMacHost() && this.state.pointerLocked) {
        const lastEv = events[events.length - 1];
        this.lastPointerX = lastEv.clientX;
        this.lastPointerY = lastEv.clientY;
        this.hasPointerPos = true;
        return;
      }

      const canAct = this.cb.canInteract() || this.cb.canLookAround();
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const hadPointer = this.hasPointerPos;
        const dx = hadPointer ? ev.clientX - this.lastPointerX : 0;
        const dy = hadPointer ? ev.clientY - this.lastPointerY : 0;
        this.lastPointerX = ev.clientX;
        this.lastPointerY = ev.clientY;
        this.hasPointerPos = true;

        if (!canAct) continue;
        const tMs = typeof ev.timeStamp === 'number' && ev.timeStamp > 0 ? ev.timeStamp : performance.now();

        if (this.state.pointerLocked) {
          if (ev.movementX !== 0 || ev.movementY !== 0) {
            this.handleRawDelta(ev.movementX, ev.movementY, tMs);
          }
        } else if (
          hadPointer &&
          (this.leftMouseDown ||
            this.rightMouseDown ||
            this.keys.has('KeyS') ||
            this.keys.has('KeyE') ||
            this.keys.has('KeyB'))
        ) {
          this.handleRawDelta(dx, dy, tMs);
        }
      }
    };

    const moveEventName =
      typeof globalThis.PointerEvent !== 'undefined' ? 'pointermove' : 'mousemove';
    window.addEventListener(moveEventName, handlePointerMoveEvent as EventListener);

    // Native macOS scrollWheel & trackpad pinch-to-zoom bridge
    window.__vpNativeZoomDelta = (delta: number) => {
      if (!this.cb.canZoom()) return;
      this.cb.onZoomDelta(delta);
    };

    // Smooth mouse wheel & trackpad two-finger scroll / pinch zoom
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.cb.canZoom()) return;
        e.preventDefault();
        // Trackpad pinch sets ctrlKey=true with smaller deltaY; amplify smoothly
        const scale = e.ctrlKey ? 0.032 : e.deltaMode === 1 ? 0.42 : 0.011;
        const delta = Math.max(-2.2, Math.min(2.2, e.deltaY * scale));
        if (Math.abs(delta) > 0.001) {
          this.cb.onZoomDelta(delta);
        }
      },
      { passive: false }
    );

    const GAME_KEYS: Record<string, true> = {
      Space: true,
      KeyT: true,
      KeyM: true,
      KeyV: true,
      KeyO: true,
      KeyC: true,
      KeyR: true,
      KeyS: true,
      KeyE: true,
      KeyB: true,
      KeyQ: true,
      KeyW: true,
      KeyA: true,
      KeyD: true,
      KeyZ: true,
      KeyX: true,
      Minus: true,
      Equal: true,
      BracketLeft: true,
      BracketRight: true,
      Comma: true,
      Period: true,
      PageUp: true,
      PageDown: true,
      ArrowLeft: true,
      ArrowRight: true,
      ArrowUp: true,
      ArrowDown: true,
      Digit1: true,
      Digit2: true,
      Digit3: true,
      Digit4: true,
      Digit5: true,
      Digit6: true,
      KeyG: true,
      KeyH: true,
      Slash: true,
      KeyP: true,
      KeyF: true,
      KeyK: true,
      KeyU: true,
      KeyL: true,
      KeyN: true,
      KeyY: true,
      KeyI: true,
      Tab: true,
    };
    window.addEventListener('keydown', (e) => {
      if (this.isTauriHost()) {
        if (e.code === 'F11' || (e.code === 'Enter' && e.altKey)) {
          e.preventDefault();
          if (!e.repeat) {
            void window.__TAURI_INTERNALS__?.invoke('toggle_fullscreen')?.catch(() => {});
          }
          return;
        }
        const isBrowserShortcut =
          e.code === 'F3' ||
          e.code === 'F5' ||
          e.code === 'F7' ||
          ((e.ctrlKey || e.metaKey) &&
            (e.code === 'KeyR' ||
              e.code === 'KeyP' ||
              e.code === 'KeyF' ||
              e.code === 'KeyG' ||
              e.code === 'KeyU'));
        if (isBrowserShortcut) {
          e.preventDefault();
          return;
        }
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.code === 'Escape') {
          (e.target as HTMLElement).blur();
        }
        return;
      }
      this.cb.onUnlockAudio();
      const inGameplay =
        this.cb.canInteract() || this.cb.canLookAround() || this.cb.canZoom() || this.cb.isReplaying();
      // Prevent browser/WKWebView default handling on active game keys (eliminates macOS NSBeep without blocking modal Tab/Space)
      if (inGameplay && !e.metaKey && !e.ctrlKey && GAME_KEYS[e.code]) {
        e.preventDefault();
      }
      if (
        e.repeat &&
        e.code !== 'ArrowLeft' &&
        e.code !== 'ArrowRight' &&
        e.code !== 'ArrowUp' &&
        e.code !== 'ArrowDown' &&
        e.code !== 'Comma' &&
        e.code !== 'Period' &&
        e.code !== 'KeyZ' &&
        e.code !== 'KeyX'
      ) {
        return;
      }
      this.keys.add(e.code);
      this.state.shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

      if (
        e.code !== 'ShiftLeft' &&
        e.code !== 'ShiftRight' &&
        e.code !== 'AltLeft' &&
        e.code !== 'AltRight'
      ) {
        this.cb.onSkipSettle?.();
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        this.releaseLock();
        if (this.cb.isReplaying()) {
          this.cb.onToggleReplay();
        } else {
          this.cb.onToggleMenu();
        }
        return;
      }

      // Replay-mode dedicated controls (isolated from aiming keys — zero conflict!)
      if (this.cb.isReplaying()) {
        if (e.code === 'KeyP' || e.code === 'KeyC') {
          e.preventDefault();
          this.cb.onToggleReplay();
        } else if (e.code === 'Space') {
          e.preventDefault();
          this.cb.onReplayPauseToggle();
        } else if (e.code === 'BracketLeft' || e.code === 'Minus') {
          this.cb.onReplayRateStep(-1);
        } else if (e.code === 'BracketRight' || e.code === 'Equal') {
          this.cb.onReplayRateStep(1);
        } else if (e.code === 'Digit1') {
          this.cb.onReplayCameraSelect('replay_stance');
        } else if (e.code === 'Digit2') {
          this.cb.onReplayCameraSelect('replay_pocket');
        } else if (e.code === 'Digit3') {
          this.cb.onReplayCameraSelect('replay_overhead');
        }
        return;
      }

      // Rules drawer shortcut works in all non-modal gameplay states (including BALL_IN_HAND & LAYOUT_EDIT)
      if (this.cb.canZoom() && (e.code === 'KeyH' || e.code === 'Slash')) {
        e.preventDefault();
        this.cb.onToggleRulesHelp();
        return;
      }

      // Camera view & replay shortcuts work even while watching balls roll or AI shooting
      if (this.cb.canLookAround()) {
        if (e.code === 'KeyV') {
          this.cb.onCameraShortcut('v', true);
          return;
        } else if (e.code === 'KeyY' || e.code === 'KeyO') {
          this.cb.onCameraShortcut('o', true);
          return;
        } else if (e.code === 'KeyC') {
          this.cb.onCameraShortcut('c', false);
          return;
        } else if (e.code === 'KeyP') {
          if (!this.state.isStroking && !this.state.isCharging) {
            e.preventDefault();
            this.cb.onToggleReplay();
          }
          return;
        }
      }

      if (!this.cb.canInteract()) return;

      // Allow exiting Layout Editor (L) or undoing (U) while blocking stroke/aim/sighting keys during LAYOUT_EDIT
      if (this.cb.isLayoutEditing()) {
        if (e.code === 'KeyL') {
          this.releaseLock();
          this.cb.onToggleLayoutEdit();
        } else if (e.code === 'KeyU') {
          this.cb.onUndoShot();
        }
        return;
      }
      if (e.code === 'KeyG') {
        if (!this.state.isStroking && !this.state.isCharging && !this.cb.isBallInHand()) {
          e.preventDefault();
          this.sightingDownAtMs = performance.now();
          this.sightingPressed = true;
          this.cb.onSightingDown();
        }
        return;
      } else if (e.code === 'Tab') {
        if (!this.state.isStroking && !this.state.isCharging && !this.cb.isBallInHand()) {
          e.preventDefault();
          this.cb.onSightingCyclePocket();
        }
        return;
      } else if (e.code === 'KeyN') {
        if (!this.state.isStroking && !this.state.isCharging && !this.cb.isBallInHand()) {
          e.preventDefault();
          this.cb.onSightingCycleBall();
        }
        return;
      } else if (e.code === 'KeyF') {
        if (!this.state.isStroking && !this.state.isCharging) {
          this.cb.onCycleCueKit();
        }
        return;
      } else if (e.code === 'KeyK') {
        if (!this.state.isStroking && !this.state.isCharging) {
          this.cb.onChalkCue();
        }
        return;
      } else if (e.code === 'KeyU') {
        if (!this.state.isStroking && !this.state.isCharging) {
          this.cb.onUndoShot();
        }
        return;
      } else if (e.code === 'KeyL') {
        if (!this.state.isStroking && !this.state.isCharging) {
          this.releaseLock();
          this.cb.onToggleLayoutEdit();
        }
        return;
      }
      if (e.code === 'KeyT') {
        this.cb.onToggleAimAssist();
      } else if (e.code === 'KeyM') {
        this.cancelStroke();
        this.cb.onToggleStrokeMode();
      } else if (e.code === 'KeyR') {
        this.resetSpinAndElevation();
      } else if (e.code === 'Comma' || e.code === 'Period') {
        const step = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.00001 : 0.00005;
        this.state.yaw += e.code === 'Period' ? step : -step;
      } else if (e.code === 'BracketLeft' || e.code === 'Minus' || e.code === 'KeyQ') {
        this.adjustPowerLimit(-0.05);
      } else if (e.code === 'BracketRight' || e.code === 'Equal' || e.code === 'KeyW') {
        this.adjustPowerLimit(0.05);
      } else if (e.code === 'KeyS') {
        this.beginStrokeOrCharge();
      } else if (e.code === 'KeyI') {
        this.cb.onUseShotClockExtension();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (this.cb.isBallInHand()) {
          this.cb.onBallInHandConfirm();
        } else if (this.cb.getStrokeMode() === 'charge_bar') {
          this.beginStrokeOrCharge();
        }
      } else if (e.code >= 'Digit1' && e.code <= 'Digit6') {
        const digit = Number(e.code.replace('Digit', ''));
        this.cb.onNominateSnookerColor(digit + 1);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.state.shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      if (e.code === 'KeyG' && this.sightingPressed) {
        this.sightingPressed = false;
        const heldMs = performance.now() - this.sightingDownAtMs;
        this.cb.onSightingUp(heldMs >= 220);
      } else if (e.code === 'KeyS') {
        this.strokeFollowThroughHeld = false;
        if (this.state.isCharging) {
          this.endStrokeOrCharge();
        } else if (this.state.isStroking) {
          this.cancelStroke();
        }
      } else if (e.code === 'Space' && this.state.isCharging) {
        this.endStrokeOrCharge();
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.state.shiftHeld = false;
      this.leftMouseDown = false;
      this.rightMouseDown = false;
      this.sightingPressed = false;
      this.releaseLock();
    });
  }
}
