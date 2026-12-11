import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CueController,
  computeAimKeyYawRate,
  computeAimMouseDeltaRad,
  computeVP4StrokeSpeed,
  estimateForwardStrokeVelocity,
  type CueControllerCallbacks,
} from '../src/input/CueController';

describe('Aiming Precision Curves (Mouse & Keyboard)', () => {
  it('delivers sub-millimeter precision on slow mouse nudges while ramping smoothly on fast sweeps', () => {
    // 1 px nudge at 2m distance should move < 0.15 mm (< 0.000075 rad)
    const micro = computeAimMouseDeltaRad(1, 1.0, 'normal');
    expect(micro).toBeGreaterThan(0);
    expect(micro).toBeLessThan(0.000075);

    // 8 px gentle adjustment should stay fine (< 0.035 deg = 0.00061 rad -> ~1.2mm at 2m)
    const gentle = computeAimMouseDeltaRad(8, 1.0, 'normal');
    expect(gentle).toBeLessThan(0.00061);

    // Shift fine modifier cuts mouse speed to microscopic 12%
    const shiftMicro = computeAimMouseDeltaRad(10, 1.0, 'fine');
    expect(shiftMicro).toBeCloseTo(computeAimMouseDeltaRad(10, 1.0, 'normal') * 0.12, 8);

    // Fast wrist sweep (40 px) ramps well above linear base so turning across table stays responsive
    const fastSweep = computeAimMouseDeltaRad(40, 1.0, 'normal');
    expect(fastSweep).toBeGreaterThan(micro * 40 * 3);
  });

  it('starts keyboard A/D/Arrow taps finely and ramps smoothly only on sustained hold', () => {
    const tapRate = computeAimKeyYawRate(0.05, 1.0, 'normal');
    // 100ms tap moves < 0.005 rad (< 0.29 deg, ~10mm max vs previous 36mm!)
    expect(tapRate * 0.1).toBeLessThan(0.005);

    const midHoldRate = computeAimKeyYawRate(0.7, 1.0, 'normal');
    const fullHoldRate = computeAimKeyYawRate(1.5, 1.0, 'normal');
    expect(midHoldRate).toBeGreaterThan(tapRate);
    expect(fullHoldRate).toBeGreaterThan(midHoldRate);

    // Shift sniper precision: < 0.0005 rad per 100ms (~1mm at 2m)
    const fineRate = computeAimKeyYawRate(1.0, 1.0, 'fine');
    expect(fineRate * 0.1).toBeLessThan(0.0005);
  });

  it('estimates VP4 forward stroke velocity accurately regardless of top-of-backswing pause and caps short flicks', () => {
    // Clean forward delivery across 80ms: 0.16m -> -0.02m => ~2.25 m/s
    const steadyVel = estimateForwardStrokeVelocity([
      { t: 500, pos: 0.16 },
      { t: 520, pos: 0.12 },
      { t: 540, pos: 0.08 },
      { t: 560, pos: 0.03 },
      { t: 580, pos: -0.02 },
    ]);
    expect(steadyVel).toBeGreaterThan(2.0);
    expect(steadyVel).toBeLessThan(2.6);

    // Single brisk frame after a long pause (t0 anchored 14ms before contact, rawNextPos = -0.09m clamped at -0.055m)
    const flickVel = estimateForwardStrokeVelocity([
      { t: 986, pos: 0.135 },
      { t: 1000, pos: -0.09 },
    ]);
    expect(flickVel).toBeGreaterThan(8.0);

    // Short backswing (0.12m) even on a fast flick cannot hit full 8.6 m/s break power
    const shortFlickSpeed = computeVP4StrokeSpeed(0.12, flickVel, 1.0);
    expect(shortFlickSpeed).toBeGreaterThan(4.0);
    expect(shortFlickSpeed).toBeLessThan(6.0);

    // Gentle slow return (< 0.24 m/s) cancels cleanly without firing an accidental tap
    expect(computeVP4StrokeSpeed(0.15, 0.2, 1.0)).toBe(0);
  });
});

function createMockCallbacks(overrides: Partial<CueControllerCallbacks> = {}): CueControllerCallbacks {
  const noop = () => {};
  return {
    canInteract: () => true,
    canLookAround: () => true,
    canZoom: () => true,
    isBallInHand: () => false,
    isLayoutEditing: () => false,
    isAimCameraActive: () => true,
    isReplaying: () => false,
    getStrokeMode: () => 'charge_bar',
    getStrokeStraightnessMode: () => 'off',
    getSensitivity: () => 1.0,
    onUnlockAudio: noop,
    onAimPitchDelta: noop,
    onWalkOrbitDelta: noop,
    onFreeLookDelta: noop,
    onZoomDelta: noop,
    onCameraShortcut: noop,
    onSightingDown: noop,
    onSightingUp: noop,
    onSightingCyclePocket: noop,
    onSightingCycleBall: noop,
    onToggleReplay: noop,
    onReplayPauseToggle: noop,
    onReplayRateStep: noop,
    onReplayCameraSelect: noop,
    onCycleCueKit: noop,
    onChalkCue: noop,
    onToggleAimAssist: noop,
    onToggleStrokeMode: noop,
    onUseShotClockExtension: noop,
    onToggleMenu: noop,
    onToggleRulesHelp: noop,
    onNominateSnookerColor: noop,
    onStrike: noop,
    onBallInHandMove: noop,
    onBallInHandConfirm: noop,
    onLayoutMouseDown: noop,
    onLayoutMouseMove: noop,
    onLayoutMouseUp: noop,
    onToggleLayoutEdit: noop,
    onUndoShot: noop,
    onCanvasClick: noop,
    ...overrides,
  };
}

describe('Tauri Windows Desktop Host Input Parity', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  function mountTauriDom(requestPointerLockImpl: (options?: { unadjustedMovement?: boolean }) => Promise<void> | void) {
    const winTarget = new EventTarget();
    const docTarget = new EventTarget();
    const canvasTarget = new EventTarget();
    const invoke = vi.fn(async () => true);

    const mockWindow = Object.assign(winTarget, {
      __TAURI_INTERNALS__: { invoke },
    }) as unknown as Window & typeof globalThis;

    const mockDocument = Object.assign(docTarget, {
      pointerLockElement: null as Element | null,
      exitPointerLock: vi.fn(),
    }) as unknown as Document;

    const requestPointerLock = vi.fn(requestPointerLockImpl);
    const mockCanvas = Object.assign(canvasTarget, {
      requestPointerLock,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 600 }),
    }) as unknown as HTMLCanvasElement;

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: mockDocument, configurable: true, writable: true });

    return { mockWindow, mockDocument, mockCanvas, requestPointerLock, invoke };
  }

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true, writable: true });
  });

  it('acquires raw unadjustedMovement pointer lock on first unlocked click without starting a charge shot', () => {
    const { mockCanvas, requestPointerLock } = mountTauriDom(() => Promise.resolve());
    const controller = new CueController(mockCanvas, createMockCallbacks());

    expect(controller.isTauriHost()).toBe(true);
    expect(controller.isNativeDesktopHost()).toBe(true);

    const mousedown = Object.assign(new Event('mousedown'), { button: 0, clientX: 500, clientY: 300 });
    mockCanvas.dispatchEvent(mousedown);

    expect(requestPointerLock).toHaveBeenCalledTimes(1);
    expect(requestPointerLock).toHaveBeenCalledWith({ unadjustedMovement: true });
    expect(controller.state.isCharging).toBe(false);
    expect(controller.state.isStroking).toBe(false);
  });

  it('falls back to standard requestPointerLock when unadjustedMovement rejects', async () => {
    let callCount = 0;
    const { mockCanvas, requestPointerLock } = mountTauriDom((options) => {
      callCount += 1;
      if (options?.unadjustedMovement) {
        return Promise.reject(new Error('NotSupportedError'));
      }
      return Promise.resolve();
    });
    const controller = new CueController(mockCanvas, createMockCallbacks());

    controller.requestLock();
    await Promise.resolve();
    await Promise.resolve();

    expect(callCount).toBe(2);
    expect(requestPointerLock).toHaveBeenNthCalledWith(1, { unadjustedMovement: true });
    expect(requestPointerLock).toHaveBeenNthCalledWith(2);
  });

  it('toggles fullscreen on F11 / Alt+Enter and suppresses F5 / Ctrl+R browser reload in Tauri host', () => {
    const { mockWindow, mockCanvas, invoke } = mountTauriDom(() => Promise.resolve());
    new CueController(mockCanvas, createMockCallbacks());

    const f11 = Object.assign(new Event('keydown', { cancelable: true }), { code: 'F11', altKey: false, ctrlKey: false, metaKey: false, repeat: false });
    mockWindow.dispatchEvent(f11);
    expect(f11.defaultPrevented).toBe(true);
    expect(invoke).toHaveBeenCalledWith('toggle_fullscreen');

    const altEnter = Object.assign(new Event('keydown', { cancelable: true }), { code: 'Enter', altKey: true, ctrlKey: false, metaKey: false, repeat: false });
    mockWindow.dispatchEvent(altEnter);
    expect(altEnter.defaultPrevented).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(2);

    const f5 = Object.assign(new Event('keydown', { cancelable: true }), { code: 'F5', altKey: false, ctrlKey: false, metaKey: false, repeat: false });
    mockWindow.dispatchEvent(f5);
    expect(f5.defaultPrevented).toBe(true);

    const ctrlR = Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyR', altKey: false, ctrlKey: true, metaKey: false, repeat: false });
    mockWindow.dispatchEvent(ctrlR);
    expect(ctrlR.defaultPrevented).toBe(true);
  });
});
