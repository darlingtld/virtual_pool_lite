import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CueController,
  OneEuroFilter1D,
  computeAimKeyYawRate,
  computeAimMouseDeltaRad,
  computeVP4StrokeSpeed,
  estimateForwardStrokeVelocity,
  type CueControllerCallbacks,
} from '../src/input/CueController';
import { CameraRig } from '../src/render/CameraRig';
import { getShaftVibrationProfile } from '../src/render/CueStickMesh';
import {
  SoundEngine,
  computeTableMotionMetrics,
  planImpactVoices,
} from '../src/audio/SoundEngine';
import { createBallState } from '../src/physics/PhysicsWorld';
import { TABLE_SPECS } from '../src/physics/tableSpecs';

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

describe('Phase 2 (v1.3.0): 1-Euro Stroke Filter, Shaft Flex, Aim-Safe Camera Presence & Spatial Acoustics', () => {
  it('suppresses slow hand micro-jitter with OneEuroFilter1D while tracking fast forward strokes cleanly', () => {
    const filter = new OneEuroFilter1D(1.2, 18.0, 4.0);
    filter.filter(0.18, 0);
    // Slow +/-1.5 mm tremor at 120Hz stays heavily attenuated
    let maxDev = 0;
    for (let i = 1; i <= 20; i++) {
      const jitter = 0.18 + (i % 2 === 0 ? 0.0015 : -0.0015);
      const out = filter.filter(jitter, i * 8);
      maxDev = Math.max(maxDev, Math.abs(out - 0.18));
    }
    expect(maxDev).toBeLessThan(0.0006);

    // Brisk forward delivery tracks through zero rapidly
    const fast1 = filter.filter(0.09, 176);
    const fast2 = filter.filter(-0.015, 192);
    expect(fast1).toBeLessThan(0.14);
    expect(fast2).toBeLessThan(0.04);
  });

  it('scales transverse shaft vibration frequencies and stiffness across Maple, Ash, LD, and Carbon cues', () => {
    const maple = getShaftVibrationProfile('classic_maple');
    const ash = getShaftVibrationProfile('master_ebony_ash');
    const ld = getShaftVibrationProfile('pro_ld_maple');
    const carbon = getShaftVibrationProfile('carbon_revo');

    expect(maple.freqHz).toBe(45);
    expect(ash.freqHz).toBe(48);
    expect(ld.freqHz).toBe(54);
    expect(carbon.freqHz).toBe(68);
    expect(carbon.ampScale).toBeLessThan(ld.ampScale);
    expect(ld.ampScale).toBeLessThan(maple.ampScale);
  });

  it('applies +/-1.1 mm stance breathing strictly to camera.position.y, freezes on Shift, and keeps pre-contact FOV untouched', () => {
    const spec = TABLE_SPECS.chinese8;
    const cue = createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.6, z: 0, radius: spec.ballRadius });
    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.03, 40);
    const rig = new CameraRig();
    const aimYaw = 0.314159;

    rig.snapToAim(cue, aimYaw, spec);
    rig.update(0.016, cam, spec, cue, aimYaw, { enabled: true, canBreathe: false });
    const frozenY = cam.position.y;
    const frozenX = cam.position.x;
    const frozenZ = cam.position.z;
    expect(cam.fov).toBeCloseTo(42, 5);

    // Idle breathing modulates Y within +/-1.1 mm while X/Z and FOV stay 100% locked
    rig.update(1.08, cam, spec, cue, aimYaw, { enabled: true, canBreathe: true });
    expect(cam.position.x).toBeCloseTo(frozenX, 7);
    expect(cam.position.z).toBeCloseTo(frozenZ, 7);
    expect(Math.abs(cam.position.y - frozenY)).toBeGreaterThan(0.0005);
    expect(Math.abs(cam.position.y - frozenY)).toBeLessThanOrEqual(0.00115);
    expect(cam.fov).toBeCloseTo(42, 5);

    // Holding Shift freezes breathing back to exact eye height
    rig.update(0.5, cam, spec, cue, aimYaw, { enabled: true, canBreathe: false });
    expect(cam.position.y).toBeCloseTo(frozenY, 7);

    // Post-contact strike impulse triggers strictly after triggerStrikeImpulse(speed)
    rig.triggerStrikeImpulse(7.8);
    rig.update(0.016, cam, spec, cue, aimYaw, { enabled: true, canBreathe: false });
    expect(cam.fov).toBeGreaterThan(42.1);
  });

  it('separates sliding Cloth Skid from pure Roll, folds >10 break clacks into Cluster Crack, and scales Venue IR taps', () => {
    const R = TABLE_SPECS.nineBall.ballRadius;
    const slidingBall = createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: 0.4, z: 0, radius: R });
    slidingBall.vx = 3.2;
    slidingBall.wz = 18; // strong backspin -> high contact-point slip

    const rollingBall = createBallState({ id: 1, number: 1, kind: 'solid', colorHex: 0xf4c542, x: -0.5, z: 0, radius: R });
    rollingBall.vx = 1.6;
    rollingBall.wz = -1.6 / R; // exact pure roll: vx + wz*R === 0

    const mSlide = computeTableMotionMetrics([slidingBall]);
    expect(mSlide.slipEnergy).toBeGreaterThan(2.5);
    expect(mSlide.rollEnergy).toBe(0);

    const mRoll = computeTableMotionMetrics([rollingBall]);
    expect(mRoll.slipEnergy).toBe(0);
    expect(mRoll.rollEnergy).toBeCloseTo(1.6, 5);

    // 15 simultaneous break ball_ball impacts -> top 10 full voices + 5 folded into Cluster Crack
    const pairMap = new Map<string, number>();
    const breakImpacts = Array.from({ length: 15 }, (_, idx) => ({
      type: 'ball_ball' as const,
      time: 0.12,
      ballA: idx,
      ballB: idx + 1,
      speed: 1.0 + idx * 0.4,
      x: 0.6,
      z: 0,
    }));
    const voicePlan = planImpactVoices(breakImpacts, pairMap, 100, 10);
    expect(voicePlan.render).toHaveLength(10);
    expect(voicePlan.render[0].speed).toBeCloseTo(6.6, 5); // sorted descending
    expect(voicePlan.clusterCount).toBe(5);
    expect(voicePlan.clusterEnergy).toBeGreaterThan(8);

    // Venue room IR taps scale monotonically from Timber Studio up to Crucible Arena
    const studio = SoundEngine.getVenueAudioProfile('timber_studio');
    const crucible = SoundEngine.getVenueAudioProfile('crucible_arena');
    expect(crucible.irDur).toBeGreaterThan(studio.irDur * 3);
    expect(crucible.tapsL[0]).toBeGreaterThan(studio.tapsL[0]);
  });
});
