import type { BallState, CueTimbreFamily, ImpactEvent, VenueId } from '../types/game';

export interface VenueAudioProfile {
  hpHz: number;
  lpHz: number;
  notchGainDb: number;
  ambienceGain: number;
  lfoDepth: number;
  irDur: number;
  irDecay: number;
  irWarmth: number;
  wetGain: number;
  /** Early-reflection tap delays (s) scaled from room dimensions at 343 m/s */
  tapsL: readonly number[];
  tapsR: readonly number[];
  /** Poisson rate (Hz) of subtle procedural venue micro-events */
  microEventHz: number;
}

export interface TableMotionMetrics {
  rollEnergy: number;
  maxRollV: number;
  slipEnergy: number;
  maxSlipV: number;
  weightedXSum: number;
}

/**
 * Splits on-bed ball motion into pure rolling energy vs cloth contact-point slip
 * (v_c = |(vx + wz R, vz - wx R)| > 0.08 m/s) for the dual Roll / Cloth Skid buses.
 */
export function computeTableMotionMetrics(balls: readonly BallState[]): TableMotionMetrics {
  let rollEnergy = 0;
  let maxRollV = 0;
  let slipEnergy = 0;
  let maxSlipV = 0;
  let weightedXSum = 0;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active || b.pocketed || b.y > 0.04 || b.y < 0) continue;
    const v = Math.hypot(b.vx, b.vz);
    // Ball radius is not on BallState; resting y equals R on the bed
    const R = b.y;
    const slip = Math.hypot(b.vx + b.wz * R, b.vz - b.wx * R);
    let w = 0;
    if (slip > 0.08) {
      const s = Math.min(3.5, slip);
      slipEnergy += s;
      w += s;
      if (slip > maxSlipV) maxSlipV = slip;
    } else if (v > 0.08) {
      const r = Math.min(3.5, v);
      rollEnergy += r;
      w += r;
      if (v > maxRollV) maxRollV = v;
    }
    weightedXSum += b.x * w;
  }
  return { rollEnergy, maxRollV, slipEnergy, maxSlipV, weightedXSum };
}

export interface ImpactVoicePlan {
  render: ImpactEvent[];
  clusterCount: number;
  clusterEnergy: number;
  clusterCentroidX: number;
}

/**
 * Deduplicates < 5 ms pair re-triggers, renders all cue/pocket/rail events plus the top-N strongest
 * ball-ball clacks, and folds weaker overflow rack impacts into a composite Cluster Crack.
 */
export function planImpactVoices(
  impacts: readonly ImpactEvent[],
  lastPairTime: Map<string, number>,
  nowMs: number,
  maxFullBallVoices: number
): ImpactVoicePlan {
  const render: ImpactEvent[] = [];
  const ballHits: ImpactEvent[] = [];
  for (const imp of impacts) {
    const pairKey =
      imp.type === 'ball_ball'
        ? `bb:${Math.min(imp.ballA, imp.ballB ?? 0)}-${Math.max(imp.ballA, imp.ballB ?? 0)}`
        : `${imp.type}:${imp.ballA}`;
    const prev = lastPairTime.get(pairKey);
    if (prev !== undefined && nowMs - prev < 5) continue;
    lastPairTime.set(pairKey, nowMs);
    if (imp.type === 'ball_ball') ballHits.push(imp);
    else render.push(imp);
  }
  ballHits.sort((a, b) => b.speed - a.speed);
  let clusterCount = 0;
  let clusterEnergy = 0;
  let clusterX = 0;
  for (let i = 0; i < ballHits.length; i++) {
    if (i < maxFullBallVoices) {
      render.push(ballHits[i]);
    } else {
      clusterCount++;
      clusterEnergy += ballHits[i].speed;
      clusterX += ballHits[i].x * ballHits[i].speed;
    }
  }
  return {
    render,
    clusterCount,
    clusterEnergy,
    clusterCentroidX: clusterEnergy > 1e-6 ? clusterX / clusterEnergy : 0,
  };
}
/**
 * Physically modeled procedural Web Audio acoustics for billiards:
 * - Multi-mode Hertzian phenolic resin ball-ball clack (Aramith-like sharp crack + spherical shell modes)
 * - Chalked leather tip + solid maple cue shaft strike (with velocity-dependent brightness)
 * - K66 rubber + walnut frame cushion thud & tight jaw rattle
 * - Multi-bounce leather pocket drop cup rattle
 * - Continuous subtle worsted-cloth rolling rumble/whisper while balls move
 * - Stereo spatial panning across the table + procedural walnut lounge early-reflection reverb
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private readonly venueIRCache = new Map<VenueId, AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  private impulseClickBuffer: AudioBuffer | null = null;

  private roomBedBuffer: AudioBuffer | null = null;

  // Dual-bus continuous table motion: pure-roll slate rumble + sliding cloth skid hiss (shared stereo panner)
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private motionPanner: StereoPannerNode | null = null;
  private rollStarted = false;
  private rollActive = false;
  private lastRollUpdateMs = 0;
  private enabled = true;
  private ambienceEnabled = true;
  private roomPresenceEnabled = true;
  private currentVenueId: VenueId = 'walnut_parlor';
  private ambienceGain: GainNode | null = null;
  private ambienceLP: BiquadFilterNode | null = null;
  private ambienceHP: BiquadFilterNode | null = null;
  private ambienceNotch: BiquadFilterNode | null = null;
  private ambienceLfoGain: GainNode | null = null;
  private ambienceStarted = false;
  private microEventCooldownSec = 4;
  private applauseGain: GainNode | null = null;

  // Deterministic zero-timer voice accounting (ctx.currentTime expiry + onended release)
  private readonly voiceExpiries: number[] = [];
  private readonly maxVoices = 32;
  private readonly maxFullBallVoices = 10;
  private readonly lastPairTime = new Map<string, number>();
  private pocketCounts: number[] = [0, 0, 0, 0, 0, 0];
  /** Replay-rate pitch scale (0.65..1.0) applied to transient oscillators and buffer playback */
  private pitchScale = 1.0;

  public resetPocketCounts(): void {
    this.pocketCounts = [0, 0, 0, 0, 0, 0];
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.78 : 0, this.ctx.currentTime, 0.025);
    }
    if (!enabled) {
      this.stopRollingSound();
      this.updateAmbienceGain();
    } else {
      this.updateAmbienceGain();
    }
  }

  public setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
    this.updateAmbienceGain();
  }

  public setRoomPresenceEnabled(enabled: boolean): void {
    this.roomPresenceEnabled = enabled;
    if (!enabled) this.hushApplause(0.12);
  }

  public getActiveVoiceCount(): number {
    if (!this.ctx) return this.voiceExpiries.length;
    this.pruneVoices(this.ctx.currentTime);
    return this.voiceExpiries.length;
  }

  public setVenue(venueId: VenueId): void {
    if (venueId === this.currentVenueId) return;
    this.currentVenueId = venueId;
    this.applyVenueAcoustics(true);
  }

  public static getVenueAudioProfile(venueId: VenueId): VenueAudioProfile {
    switch (venueId) {
      case 'skyline_loft':
        return { hpHz: 140, lpHz: 620, notchGainDb: 0, ambienceGain: 0.014, lfoDepth: 0.0028, irDur: 0.34, irDecay: 12.5, irWarmth: 0.56, wetGain: 0.2, tapsL: [0.013, 0.025, 0.039], tapsR: [0.015, 0.027, 0.042], microEventHz: 0.06 };
      case 'crucible_arena':
        return { hpHz: 80, lpHz: 420, notchGainDb: 0, ambienceGain: 0.009, lfoDepth: 0.0005, irDur: 0.92, irDecay: 4.8, irWarmth: 0.65, wetGain: 0.24, tapsL: [0.021, 0.039, 0.064], tapsR: [0.024, 0.043, 0.068], microEventHz: 0.05 };
      case 'brick_pool_hall':
        return { hpHz: 160, lpHz: 1100, notchGainDb: 0, ambienceGain: 0.02, lfoDepth: 0.0034, irDur: 0.62, irDecay: 7.4, irWarmth: 0.62, wetGain: 0.25, tapsL: [0.015, 0.029, 0.046], tapsR: [0.017, 0.032, 0.049], microEventHz: 0.12 };
      case 'timber_studio':
        return { hpHz: 90, lpHz: 380, notchGainDb: -6, ambienceGain: 0.012, lfoDepth: 0.0006, irDur: 0.26, irDecay: 15.0, irWarmth: 0.78, wetGain: 0.16, tapsL: [0.01, 0.019, 0.029], tapsR: [0.012, 0.021, 0.031], microEventHz: 0.07 };
      default:
        return { hpHz: 55, lpHz: 260, notchGainDb: 0, ambienceGain: 0.018, lfoDepth: 0.0008, irDur: 0.36, irDecay: 11.5, irWarmth: 0.72, wetGain: 0.22, tapsL: [0.011, 0.022, 0.034], tapsR: [0.013, 0.024, 0.037], microEventHz: 0.04 };
    }
  }

  private getOrCreateVenueIR(ctx: AudioContext, venueId: VenueId): AudioBuffer {
    let ir = this.venueIRCache.get(venueId);
    if (!ir) {
      const p = SoundEngine.getVenueAudioProfile(venueId);
      ir = this.createVenueRoomIR(ctx, p.irDur, p.irDecay, p.irWarmth, p.tapsL, p.tapsR);
      this.venueIRCache.set(venueId, ir);
    }
    return ir;
  }

  private applyVenueAcoustics(smooth: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tau = smooth ? 0.45 : 0.02;
    const p = SoundEngine.getVenueAudioProfile(this.currentVenueId);
    if (this.convolver) {
      this.convolver.buffer = this.getOrCreateVenueIR(this.ctx, this.currentVenueId);
    }
    if (this.reverbBus) {
      this.reverbBus.gain.setTargetAtTime(p.wetGain, now, tau);
    }
    if (this.ambienceHP) this.ambienceHP.frequency.setTargetAtTime(p.hpHz, now, tau);
    if (this.ambienceLP) this.ambienceLP.frequency.setTargetAtTime(p.lpHz, now, tau);
    if (this.ambienceNotch) this.ambienceNotch.gain.setTargetAtTime(p.notchGainDb, now, tau);
    if (this.ambienceLfoGain) this.ambienceLfoGain.gain.setTargetAtTime(p.lfoDepth, now, tau);
    this.updateAmbienceGain(tau);
  }

  private updateAmbienceGain(tau: number = 0.35): void {
    if (!this.ctx || !this.masterGain) return;
    const p = SoundEngine.getVenueAudioProfile(this.currentVenueId);
    if (this.ambienceEnabled && this.enabled) {
      if (!this.ambienceStarted && this.roomBedBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.roomBedBuffer;
        src.loop = true;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = p.hpHz;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = p.lpHz;
        const notch = this.ctx.createBiquadFilter();
        notch.type = 'peaking';
        notch.frequency.value = 1000;
        notch.Q.value = 1.4;
        notch.gain.value = p.notchGainDb;
        const g = this.ctx.createGain();
        g.gain.value = 0;

        // Slow subtle LFO for loft wind / hall murmur breathing
        const lfo = this.ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.11;
        const lfoGain = this.ctx.createGain();
        lfoGain.gain.value = p.lfoDepth;
        lfo.connect(lfoGain);
        lfoGain.connect(g.gain);

        src.connect(hp);
        hp.connect(lp);
        lp.connect(notch);
        notch.connect(g);
        g.connect(this.masterGain);
        src.start();
        lfo.start();

        this.ambienceHP = hp;
        this.ambienceLP = lp;
        this.ambienceNotch = notch;
        this.ambienceGain = g;
        this.ambienceLfoGain = lfoGain;
        this.ambienceStarted = true;
      }
      if (this.ambienceGain) {
        this.ambienceGain.gain.setTargetAtTime(p.ambienceGain, this.ctx.currentTime, tau);
      }
    } else if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
    }
  }
  public playClockTick(urgent: boolean): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.dryBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(urgent ? 1280 : 940, now);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 620 : 480, now + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(urgent ? 0.14 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.06);
  }
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      let AudioCtx: typeof AudioContext | undefined = window.AudioContext;
      if (!AudioCtx && 'webkitAudioContext' in window) {
        const webkitCtor = Reflect.get(window, 'webkitAudioContext');
        if (typeof webkitCtor === 'function') {
          AudioCtx = webkitCtor as typeof AudioContext;
        }
      }
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Soft dynamics limiter/shaper so 15-ball break clusters sound punchy without digital clipping
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.001;
      compressor.release.value = 0.08;

      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.78 : 0;

      const dry = ctx.createGain();
      dry.gain.value = 1.0;

      // Cached procedural room impulse response tuned per active Venue
      const convolver = ctx.createConvolver();
      const initProfile = SoundEngine.getVenueAudioProfile(this.currentVenueId);
      convolver.buffer = this.getOrCreateVenueIR(ctx, this.currentVenueId);
      const wet = ctx.createGain();
      wet.gain.value = initProfile.wetGain;

      dry.connect(compressor);
      wet.connect(convolver);
      convolver.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);

      this.masterGain = master;
      this.dryBus = dry;
      this.reverbBus = wet;
      this.convolver = convolver;
      this.noiseBuffer = this.createNoiseBuffer(ctx, 1.5);
      this.roomBedBuffer = this.createStereoRoomBed(ctx, 4.5);
      this.impulseClickBuffer = this.createHertzianImpulseBuffer(ctx);
      this.initRollingSound(ctx);
      this.updateAmbienceGain(0.25);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createVenueRoomIR(
    ctx: AudioContext,
    dur: number,
    decayRate: number,
    warmth: number,
    tapsL: readonly number[],
    tapsR: readonly number[]
  ): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * dur);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);

    let seed = 918273;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 4294967296) * 2 - 1;
    };

    const dryMix = 1 - warmth;
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const env = Math.exp(-t * decayRate);
        lp = lp * warmth + rand() * dryMix;
        data[i] = lp * env * 0.55;
      }
      // Room-dimension-scaled early-reflection taps (343 m/s) per Venue architecture
      const taps = ch === 0 ? tapsL : tapsR;
      for (let k = 0; k < taps.length; k++) {
        const idx = Math.min(len - 1, Math.floor(taps[k] * ctx.sampleRate));
        data[idx] += (0.34 / (k + 1)) * (k % 2 === 0 ? 1 : -1);
      }
    }
    return ir;
  }

  /**
   * 4.5 s stereo pink/brown-shaped room bed decorrelated via paired random-phase
   * first-order all-pass cascades (Kendall 1995) so L/R correlation r ~ 0.
   */
  private createStereoRoomBed(ctx: AudioContext, seconds: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buffer = ctx.createBuffer(2, len, sr);
    const base = new Float32Array(len);

    let seed = 556677;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 4294967296) * 2 - 1;
    };

    // Paul Kellet pink noise + gentle brown-weighted low end
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let brown = 0;
    for (let i = 0; i < len; i++) {
      const w = rand();
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      const pink = b0 + b1 + b2 + w * 0.1848;
      brown = (brown + w * 0.02) * 0.996;
      base[i] = pink * 0.11 + brown * 0.9;
    }

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      data.set(base);
      // 8 cascaded first-order all-pass sections with channel-unique random coefficients
      for (let s = 0; s < 8; s++) {
        const a = rand() * 0.82;
        let xPrev = 0;
        let yPrev = 0;
        for (let i = 0; i < len; i++) {
          const x = data[i];
          const y = -a * x + xPrev + a * yPrev;
          xPrev = x;
          yPrev = y;
          data[i] = y;
        }
      }
      // Seamless loop crossfade (60 ms)
      const fade = Math.floor(sr * 0.06);
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        data[i] = data[i] * t + data[len - fade + i] * (1 - t);
      }
    }
    return buffer;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Generates a 1.8ms Hertzian contact transient (half-sine compression pulse + high-frequency micro-crack)
   * matching real phenolic resin ball collision physics.
   */
  private createHertzianImpulseBuffer(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.max(64, Math.floor(sr * 0.0045));
    const buffer = ctx.createBuffer(1, len, sr);
    const data = buffer.getChannelData(0);
    const pulseSamples = Math.max(4, Math.floor(sr * 0.00022)); // ~0.22ms primary Hertzian contact

    for (let i = 0; i < len; i++) {
      let s = 0;
      if (i < pulseSamples) {
        s += Math.sin((Math.PI * i) / pulseSamples) * 1.15;
      }
      const t = i / sr;
      // Fast micro-crack tail
      s += (Math.random() * 2 - 1) * Math.exp(-t * 1900) * 0.55;
      data[i] = s;
    }
    return buffer;
  }

  private initRollingSound(ctx: AudioContext): void {
    if (!this.noiseBuffer || !this.dryBus || !this.reverbBus || this.rollStarted) return;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const motionOut: AudioNode = panner ?? ctx.createGain();
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.14;
    motionOut.connect(this.dryBus);
    motionOut.connect(reverbSend);
    reverbSend.connect(this.reverbBus);

    // 1. Pure rolling slate rumble bus (160–750 Hz)
    const rollSrc = ctx.createBufferSource();
    rollSrc.buffer = this.noiseBuffer;
    rollSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340;
    bp.Q.value = 0.85;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 920;
    const rollGain = ctx.createGain();
    rollGain.gain.value = 0;
    rollSrc.connect(bp);
    bp.connect(lp);
    lp.connect(rollGain);
    rollGain.connect(motionOut);
    rollSrc.start();

    // 2. Sliding cloth skid hiss bus (1.4–5.5 kHz) driven by contact-point slip
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = this.noiseBuffer;
    skidSrc.loop = true;
    const skidBp = ctx.createBiquadFilter();
    skidBp.type = 'bandpass';
    skidBp.frequency.value = 2450;
    skidBp.Q.value = 1.15;
    const skidHp = ctx.createBiquadFilter();
    skidHp.type = 'highpass';
    skidHp.frequency.value = 1350;
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(skidBp);
    skidBp.connect(skidHp);
    skidHp.connect(skidGain);
    skidGain.connect(motionOut);
    skidSrc.start(0, 0.37);

    this.rollFilter = bp;
    this.rollGain = rollGain;
    this.skidFilter = skidBp;
    this.skidGain = skidGain;
    this.motionPanner = panner;
    this.rollStarted = true;
  }

  public updateRollingSound(balls: BallState[], tableHalfL: number = 1.27, rateScale: number = 1.0): void {
    if (!this.enabled || !this.ctx || !this.rollGain || !this.rollFilter) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastRollUpdateMs < 33) return;
    this.lastRollUpdateMs = nowMs;

    const metrics = computeTableMotionMetrics(balls);
    if (metrics.rollEnergy <= 0.05 && metrics.slipEnergy <= 0.05) {
      this.stopRollingSound();
      return;
    }

    this.rollActive = true;
    const now = this.ctx.currentTime;
    const busScale = 0.45 + 0.55 * Math.max(0, Math.min(1, rateScale));
    const rollTarget =
      Math.min(0.055, Math.pow(Math.min(1, metrics.rollEnergy / 9.5), 0.9) * 0.048) * busScale;
    const rollFreq = (220 + Math.min(480, metrics.maxRollV * 80)) * this.pitchScale;
    this.rollGain.gain.cancelScheduledValues(now);
    this.rollGain.gain.setTargetAtTime(rollTarget, now, 0.045);
    this.rollFilter.frequency.cancelScheduledValues(now);
    this.rollFilter.frequency.setTargetAtTime(rollFreq, now, 0.055);

    if (this.skidGain && this.skidFilter) {
      const skidTarget = Math.min(1, metrics.slipEnergy / 4.2) * 0.028 * busScale;
      const skidFreq = (2450 + Math.min(2400, metrics.maxSlipV * 420)) * this.pitchScale;
      this.skidGain.gain.cancelScheduledValues(now);
      this.skidGain.gain.setTargetAtTime(skidTarget, now, metrics.slipEnergy > 0 ? 0.025 : 0.06);
      this.skidFilter.frequency.cancelScheduledValues(now);
      this.skidFilter.frequency.setTargetAtTime(skidFreq, now, 0.04);
    }

    if (this.motionPanner) {
      const total = metrics.rollEnergy + metrics.slipEnergy;
      const weightedX = total > 1e-6 ? metrics.weightedXSum / total : 0;
      const pan = Math.max(-0.6, Math.min(0.6, (weightedX / Math.max(0.5, tableHalfL)) * 0.55));
      this.motionPanner.pan.setTargetAtTime(pan, now, 0.06);
    }
  }

  public stopRollingSound(): void {
    if (!this.rollActive || !this.ctx || !this.rollGain) return;
    this.rollActive = false;
    const now = this.ctx.currentTime;
    this.rollGain.gain.cancelScheduledValues(now);
    this.rollGain.gain.setTargetAtTime(0, now, 0.03);
    if (this.skidGain) {
      this.skidGain.gain.cancelScheduledValues(now);
      this.skidGain.gain.setTargetAtTime(0, now, 0.025);
    }
  }

  private pruneVoices(now: number): void {
    let w = 0;
    for (let i = 0; i < this.voiceExpiries.length; i++) {
      if (this.voiceExpiries[i] > now) this.voiceExpiries[w++] = this.voiceExpiries[i];
    }
    this.voiceExpiries.length = w;
  }

  /**
   * Acquire a voice slot (zero setTimeout). High-priority voices steal the soonest-expiring slot.
   */
  private acquireVoice(durationSec: number, priority: boolean = false): boolean {
    const ctx = this.ctx;
    if (!ctx) return false;
    const now = ctx.currentTime;
    this.pruneVoices(now);
    if (this.voiceExpiries.length >= this.maxVoices) {
      if (!priority) return false;
      let soonestIdx = 0;
      for (let i = 1; i < this.voiceExpiries.length; i++) {
        if (this.voiceExpiries[i] < this.voiceExpiries[soonestIdx]) soonestIdx = i;
      }
      this.voiceExpiries.splice(soonestIdx, 1);
    }
    this.voiceExpiries.push(now + durationSec + 0.02);
    return true;
  }

  /** Releases the voice slot as soon as the primary source node ends (falls back to currentTime expiry). */
  private bindVoiceRelease(node: AudioScheduledSourceNode, expiry: number): void {
    node.onended = () => {
      const idx = this.voiceExpiries.indexOf(expiry);
      if (idx >= 0) this.voiceExpiries.splice(idx, 1);
    };
  }

  public playImpacts(impacts: ImpactEvent[], tableHalfL: number = 1.27, replayRate: number = 1.0): void {
    if (!this.enabled || !this.ctx || !this.dryBus || !this.reverbBus || impacts.length === 0) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    this.pitchScale = Math.max(0.65, Math.min(1.0, 0.65 + 0.35 * replayRate));
    const plan = planImpactVoices(impacts, this.lastPairTime, performance.now(), this.maxFullBallVoices);
    const halfL = Math.max(0.5, tableHalfL);
    const panOf = (x: number) => Math.max(-0.65, Math.min(0.65, (x / halfL) * 0.6));

    for (const imp of plan.render) {
      const pan = panOf(imp.x);
      switch (imp.type) {
        case 'cue_hit':
          this.playCueHit(imp.speed, pan, imp.cueTimbre ?? 'maple_crisp');
          break;
        case 'cue_hit_phenolic':
          this.playCueHit(imp.speed, pan, imp.cueTimbre ?? 'phenolic_crack');
          break;
        case 'miscue':
          this.playMiscue(imp.speed, pan);
          break;
        case 'ball_ball':
          this.playBallClack(imp.speed, pan, imp.spinSlip ?? 0);
          break;
        case 'cushion':
          this.playCushionThud(imp.speed, false, pan);
          break;
        case 'jaw':
          this.playCushionThud(imp.speed, true, pan);
          break;
        case 'liner':
          this.playLinerThud(imp.speed, pan);
          break;
        case 'pocket':
          this.playPocketDrop(imp.speed, pan, imp.pocketIndex ?? -1, Boolean(imp.jawRattled));
          break;
        case 'slate_bounce':
          this.playSlateBounce(imp.speed, pan);
          break;
      }
    }

    if (plan.clusterCount > 0) {
      this.playClusterCrack(plan.clusterEnergy, panOf(plan.clusterCentroidX), plan.clusterCount);
    }
    this.pitchScale = 1.0;
  }

  /**
   * Composite multi-tap broadband phenolic Cluster Crack folding overflow rack impacts
   * into 1–2 staggered transients routed through the master compressor.
   */
  private playClusterCrack(energy: number, pan: number, count: number): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer || !this.impulseClickBuffer) return;
    if (!this.acquireVoice(0.06, true)) return;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const norm = Math.min(1, energy / 22);
    const amp = Math.pow(norm, 0.7) * 0.85;
    const taps = count >= 4 ? 2 : 1;
    for (let k = 0; k < taps; k++) {
      const t = now + 0.006 + k * (0.004 + Math.random() * 0.004);
      const imp = ctx.createBufferSource();
      imp.buffer = this.impulseClickBuffer;
      imp.playbackRate.value = (0.92 + Math.random() * 0.14) * this.pitchScale;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = (1800 + Math.random() * 7700) * this.pitchScale;
      bp.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.value = amp * (k === 0 ? 0.62 : 0.4);
      imp.connect(bp);
      bp.connect(g);
      g.connect(out);
      imp.start(t);

      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400 * this.pitchScale;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(amp * 0.32, t);
      ng.gain.exponentialRampToValueAtTime(0.0008, t + 0.014);
      n.connect(hp);
      hp.connect(ng);
      ng.connect(out);
      n.start(t, Math.random() * 0.8, 0.02);
    }
  }

  /**
   * Airborne ball landing on the slate bed: tight damped slate thump + worsted cloth slap.
   */
  private playSlateBounce(impactVy: number, pan: number): void {
    const ctx = this.ctx!;
    const norm = Math.min(1, impactVy / 2.4);
    const amp = Math.pow(norm, 0.8);
    if (amp < 0.03) return;
    if (!this.acquireVoice(0.045)) return;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const ps = this.pitchScale;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155 * ps, now);
    osc.frequency.exponentialRampToValueAtTime(68 * ps, now + 0.038);
    const og = ctx.createGain();
    og.gain.setValueAtTime(amp * 0.46, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(og);
    og.connect(out);
    osc.start(now);
    osc.stop(now + 0.042);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100 * ps;
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(amp * 0.3, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      n.start(now, Math.random() * 0.8, 0.02);
    }
  }

  /**
   * Per-frame venue Room Presence tick: sparse Poisson micro-events (0.04–0.12 Hz, -38..-48 dBFS).
   */
  public updateAmbience(dtSec: number): void {
    if (!this.enabled || !this.ambienceEnabled || !this.roomPresenceEnabled) return;
    if (!this.ctx || this.ctx.state !== 'running' || !this.masterGain) return;
    this.microEventCooldownSec -= dtSec;
    if (this.microEventCooldownSec > 0) return;
    const p = SoundEngine.getVenueAudioProfile(this.currentVenueId);
    if (Math.random() < p.microEventHz * dtSec) {
      this.playVenueMicroEvent(this.currentVenueId);
      this.microEventCooldownSec = 3.5;
    }
  }

  private playVenueMicroEvent(venueId: VenueId): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.72;
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    out.gain.value = 1;
    if (panner) {
      panner.pan.value = pan;
      out.connect(panner);
      panner.connect(this.masterGain);
      if (this.reverbBus) panner.connect(this.reverbBus);
    } else {
      out.connect(this.masterGain);
    }

    const noiseBurst = (freq: number, q: number, gain: number, attack: number, dur: number, type: BiquadFilterType = 'bandpass'): void => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = dur > 1.4;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gain, now + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(now, Math.random() * 0.6);
      src.stop(now + dur + 0.05);
    };

    switch (venueId) {
      case 'walnut_parlor': {
        // Grandfather-clock escapement tick-tock pair
        for (let k = 0; k < 2; k++) {
          const t = now + k * 0.52;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(k === 0 ? 2350 : 2050, t);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.006, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
          osc.connect(g);
          g.connect(out);
          osc.start(t);
          osc.stop(t + 0.03);
        }
        noiseBurst(320, 3.2, 0.0035, 0.18, 0.62);
        break;
      }
      case 'skyline_loft':
        noiseBurst(480, 0.6, 0.009, 1.2, 3.6, 'lowpass');
        break;
      case 'brick_pool_hall': {
        if (Math.random() < 0.55) {
          // Vintage neon ballast 60/120 Hz hum swell
          for (const hz of [60, 120]) {
            const osc = ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.value = hz;
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 340;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, now);
            g.gain.linearRampToValueAtTime(hz === 60 ? 0.0045 : 0.0025, now + 0.6);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
            osc.connect(lp);
            lp.connect(g);
            g.connect(out);
            osc.start(now);
            osc.stop(now + 2.7);
          }
        } else if (this.impulseClickBuffer) {
          // Distant muffled glass / ice clink
          for (let k = 0; k < 2; k++) {
            const t = now + k * (0.11 + Math.random() * 0.06);
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(3100 + Math.random() * 900, t);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0048, t);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
            osc.connect(g);
            g.connect(out);
            osc.start(t);
            osc.stop(t + 0.13);
          }
        }
        break;
      }
      case 'timber_studio':
        noiseBurst(5200, 0.9, 0.0042, 0.8, 2.4);
        break;
      case 'crucible_arena':
        noiseBurst(900, 0.5, 0.0045, 1.0, 3.0);
        break;
    }
  }

  /**
   * Strict-etiquette polite Crucible applause (1.4–2.2 s stereo decorrelated filtered bursts).
   */
  public playApplause(intensity: number = 1.0): void {
    if (!this.enabled || !this.roomPresenceEnabled) return;
    if (!this.ctx || this.ctx.state !== 'running' || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.hushApplause(0.05);

    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(this.masterGain);
    if (this.reverbBus) bus.connect(this.reverbBus);
    this.applauseGain = bus;

    const dur = 1.4 + Math.min(0.8, intensity * 0.8);
    const claps = Math.floor(70 + intensity * 90);
    for (let i = 0; i < claps; i++) {
      const t = now + Math.pow(Math.random(), 1.4) * dur * 0.9;
      const env = Math.sin(Math.PI * Math.min(1, (t - now) / dur));
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100 + Math.random() * 1700;
      bp.Q.value = 1.2 + Math.random() * 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((0.0045 + Math.random() * 0.004) * (0.35 + 0.65 * env) * intensity, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035 + Math.random() * 0.02);
      const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      src.connect(bp);
      bp.connect(g);
      if (pan) {
        pan.pan.value = (Math.random() * 2 - 1) * 0.85;
        g.connect(pan);
        pan.connect(bus);
      } else {
        g.connect(bus);
      }
      src.start(t, Math.random() * 1.2, 0.07);
    }
  }

  /** "Quiet, please": fades active applause the instant the player begins the next stroke. */
  public hushApplause(fadeSec: number = 0.25): void {
    if (!this.ctx || !this.applauseGain) return;
    const now = this.ctx.currentTime;
    const g = this.applauseGain;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, now + fadeSec);
    this.applauseGain = null;
  }

  private createPannedOutput(pan: number): AudioNode {
    const ctx = this.ctx!;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(this.dryBus!);
      panner.connect(this.reverbBus!);
      return panner;
    }
    return this.dryBus!;
  }

  /**
   * Audition a cue model's strike timbre inside the 3D Cue Rack showcase.
   */
  public previewCueStrike(timbre: CueTimbreFamily): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.dryBus || !this.reverbBus) return;
    this.playCueHit(3.4, 0, timbre);
  }

  /**
   * Physically differentiated procedural cue strike across 5 material timbre families.
   */
  private playCueHit(speed: number, pan: number, timbre: CueTimbreFamily = 'maple_crisp'): void {
    const ctx = this.ctx!;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const norm = Math.min(1.0, Math.max(0.06, speed / 7.5));
    const amp = Math.pow(norm, 0.78);
    const isPhenolic = timbre === 'phenolic_crack';
    const isSoft = timbre === 'soft_thud';
    const isCarbon = timbre === 'carbon_thock';
    const isAshBrass = timbre === 'ash_brass';
    this.acquireVoice(0.075, true);

    // 1. Tip compression pop
    if (this.noiseBuffer) {
      const pop = ctx.createBufferSource();
      pop.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isSoft ? 480 : isCarbon ? 540 : 620) + norm * (isSoft ? 360 : 520), now);
      bp.Q.value = isSoft ? 1.5 : 1.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp * (isSoft ? 0.85 : 0.75), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isSoft ? 0.024 : 0.018) + norm * 0.012);
      pop.connect(bp);
      bp.connect(g);
      g.connect(out);
      pop.start(now, Math.random() * 0.8, 0.05);
    }

    // 2. Shaft resonance modes tuned per material family
    const woodModes: Array<[number, number, number]> = isCarbon
      ? [
          [980 + Math.random() * 65, 0.25, 0.011],
          [1820 + Math.random() * 90, 0.13 * norm, 0.007],
          [168 + norm * 32, 0.3, 0.018],
        ]
      : isSoft
        ? [
            [1180 + Math.random() * 70, 0.19, 0.018],
            [2100 + Math.random() * 100, 0.09 * norm, 0.011],
            [175 + norm * 30, 0.32, 0.026],
          ]
        : [
            [1480 + Math.random() * 90, 0.22, 0.014],
            [2720 + Math.random() * 140, 0.14 * norm, 0.009],
            [195 + norm * 40, 0.28, 0.022],
          ];
    for (const [freq, gainScale, decay] of woodModes) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp * gainScale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + decay);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + decay + 0.005);
    }

    // 3. Contact transient click
    if (this.impulseClickBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.impulseClickBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = isPhenolic
        ? 5800 + norm * 4200
        : isSoft
          ? 1800 + norm * 1600
          : isCarbon
            ? 2300 + norm * 2400
            : 2600 + norm * 3200;
      const cg = ctx.createGain();
      cg.gain.value = amp * (isPhenolic ? 0.68 : isSoft ? 0.24 : 0.34);
      click.connect(lp);
      lp.connect(cg);
      cg.connect(out);
      click.start(now);
    }

    // 4. Material signature upper partial (phenolic crack or Snooker brass ferrule ring)
    if (isPhenolic) {
      const snap = ctx.createOscillator();
      snap.type = 'sine';
      snap.frequency.setValueAtTime(3400 + Math.random() * 240, now);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(amp * 0.24, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.011);
      snap.connect(sg);
      sg.connect(out);
      snap.start(now);
      snap.stop(now + 0.015);
    } else if (isAshBrass) {
      const ring = ctx.createOscillator();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(3950 + Math.random() * 180, now);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(amp * 0.14, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.009);
      ring.connect(rg);
      rg.connect(out);
      ring.start(now);
      ring.stop(now + 0.012);
    }
  }

  /**
   * Grainy chalk-on-leather scrape triggered exclusively when player presses K / clicks chalk icon (~0.38s)
   */
  public playChalkScrape(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer || !this.dryBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = this.createPannedOutput(0.25);
    this.acquireVoice(0.42, true);

    const strokes: Array<[number, number, number]> = [
      [0.0, 0.095, 3100],
      [0.125, 0.105, 3650],
      [0.255, 0.095, 3350],
    ];
    for (const [offset, dur, freq] of strokes) {
      const t = now + offset;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, t);
      bp.frequency.linearRampToValueAtTime(freq + 900, t + dur);
      bp.Q.value = 3.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(t, Math.random() * 0.8, dur + 0.02);
    }
  }

  private playMiscue(speed: number, pan: number): void {
    const ctx = this.ctx!;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const amp = Math.min(0.9, Math.max(0.22, speed / 5.5));
    this.acquireVoice(0.11, true);

    // Dry high-pitched ferrule slip + chalk scrape
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2950, now);
    osc.frequency.exponentialRampToValueAtTime(1850, now + 0.032);
    const og = ctx.createGain();
    og.gain.setValueAtTime(amp * 0.32, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(og);
    og.connect(out);
    osc.start(now);
    osc.stop(now + 0.04);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3800, now);
      bp.frequency.exponentialRampToValueAtTime(1400, now + 0.075);
      bp.Q.value = 3.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(amp * 0.55, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      n.start(now, Math.random() * 0.8, 0.095);
    }
  }

  /**
   * Authentic Aramith phenolic resin ball-ball clack:
   * - Ultra-crisp Hertzian contact impulse (< 2ms)
   * - 4 inharmonic spherical shell modes (ultra-short decay, zero musical ringing)
   * - Velocity-controlled spectral brightness + subtle slate body thump on hard breaks
   */
  private playBallClack(speed: number, pan: number, spinSlip: number = 0): void {
    const ctx = this.ctx!;
    const norm = Math.min(1.0, speed / 6.5);
    const amp = Math.pow(norm, 0.72);
    if (amp < 0.025) return;
    if (!this.acquireVoice(0.05, false)) return;
    const expiry = this.voiceExpiries[this.voiceExpiries.length - 1];
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;

    const jitter = (0.975 + Math.random() * 0.05) * this.pitchScale;

    // 1. Primary Hertzian phenolic CRACK impulse
    if (this.impulseClickBuffer) {
      const impSrc = ctx.createBufferSource();
      impSrc.buffer = this.impulseClickBuffer;
      impSrc.playbackRate.value = jitter;
      this.bindVoiceRelease(impSrc, expiry);

      // Brightness opens up strongly with collision velocity (soft = warm ~3kHz, break = brilliant ~11kHz)
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2800 + Math.pow(norm, 0.85) * 8500;

      const peak = ctx.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 4150 * jitter;
      peak.Q.value = 2.4;
      peak.gain.value = 6.5;

      const ig = ctx.createGain();
      ig.gain.value = amp * 0.92;

      impSrc.connect(lp);
      lp.connect(peak);
      peak.connect(ig);
      ig.connect(out);
      impSrc.start(now);
    }

    // 2. Phenolic sphere acoustic modes (tight 6-14ms exponential decay -> glassy crisp clack!)
    const modes: Array<[number, number, number]> = [
      [2940 * jitter, 0.24, 0.015],
      [5180 * jitter, 0.20 * (0.4 + 0.6 * norm), 0.011],
      [7620 * jitter, 0.14 * norm, 0.008],
      [10450 * jitter, 0.08 * norm * norm, 0.005],
    ];
    for (const [freq, gainScale, decay] of modes) {
      if (gainScale < 0.01) continue;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp * gainScale, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + decay);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + decay + 0.004);
    }

    // 3. Subtle slate-bed acoustic coupling on firm/break hits
    if (norm > 0.35) {
      const body = ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(195, now);
      body.frequency.exponentialRampToValueAtTime(92, now + 0.025);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime((norm - 0.35) * 0.24, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      body.connect(bg);
      bg.connect(out);
      body.start(now);
      body.stop(now + 0.032);
    }

    // 4. Tangential spin/cut shear coloration (4–9 ms, 3.2–8.6 kHz bandpass noise)
    if (spinSlip > 0.35 && this.noiseBuffer) {
      const shearDur = 0.004 + Math.min(0.005, spinSlip * 0.0011);
      const shear = ctx.createBufferSource();
      shear.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = (3200 + Math.min(5400, spinSlip * 1150)) * this.pitchScale;
      bp.Q.value = 2.1;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(amp * Math.min(0.38, spinSlip / 7.5), now);
      sg.gain.exponentialRampToValueAtTime(0.0008, now + shearDur);
      shear.connect(bp);
      bp.connect(sg);
      sg.connect(out);
      shear.start(now, Math.random() * 0.8, shearDur + 0.004);
    }
  }

  /**
   * Realistic K66 rubber cushion + solid walnut rail frame damped thud
   */
  private playCushionThud(speed: number, isJaw: boolean, pan: number): void {
    const ctx = this.ctx!;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const norm = Math.min(1.0, speed / 5.4);
    const amp = Math.pow(norm, 0.78);
    if (amp < 0.025) return;
    if (!this.acquireVoice(0.09)) return;

    // 1. Tight damped low-end rubber/slate compression thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(isJaw ? 185 : 108, now);
    thump.frequency.exponentialRampToValueAtTime(isJaw ? 88 : 52, now + 0.048);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(amp * (isJaw ? 0.34 : 0.48), now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + (isJaw ? 0.052 : 0.068));
    thump.connect(tg);
    tg.connect(out);
    thump.start(now);
    thump.stop(now + 0.075);

    // 2. Walnut rail cabinet knock (or crisp mid-high rigid hard-rubber jaw facing rattle: 1.1–2.4 kHz!)
    if (this.noiseBuffer) {
      const knock = ctx.createBufferSource();
      knock.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isJaw ? 1280 + norm * 1050 : 260 + norm * 160;
      bp.Q.value = isJaw ? 2.8 : 1.4;
      const kg = ctx.createGain();
      kg.gain.setValueAtTime(amp * (isJaw ? 0.62 : 0.56), now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + (isJaw ? 0.024 : 0.048));
      knock.connect(bp);
      bp.connect(kg);
      kg.connect(out);
      knock.start(now, Math.random() * 0.8, 0.065);
    }

    // 3. Subtle crisp facing click on fast jaw impacts (makes rattle/spit-out unmistakable)
    if (isJaw && norm > 0.28 && this.impulseClickBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.impulseClickBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850 + norm * 550;
      bp.Q.value = 1.8;
      const cg = ctx.createGain();
      cg.gain.value = amp * 0.42;
      click.connect(bp);
      bp.connect(cg);
      cg.connect(out);
      click.start(now);
    }
  }

  /**
   * Damped broadband leather/rubber pocket back-liner thud (120–380 Hz)
   */
  private playLinerThud(speed: number, pan: number): void {
    const ctx = this.ctx!;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const norm = Math.min(1.0, speed / 4.8);
    const amp = Math.pow(norm, 0.75);
    if (amp < 0.03) return;
    if (!this.acquireVoice(0.085)) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + norm * 45, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.055);
    const og = ctx.createGain();
    og.gain.setValueAtTime(amp * 0.48, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(og);
    og.connect(out);
    osc.start(now);
    osc.stop(now + 0.072);

    if (this.noiseBuffer) {
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 210 + norm * 165;
      bp.Q.value = 1.1;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(amp * 0.58, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
      slap.connect(bp);
      bp.connect(sg);
      sg.connect(out);
      slap.start(now, Math.random() * 0.8, 0.07);
    }
  }

  /**
   * Realistic multi-bounce leather drop pocket rattle + pocket-chute multi-ball clacks
   */
  private playPocketDrop(speed: number, pan: number, pocketIndex: number, jawRattled: boolean = true): void {
    const ctx = this.ctx!;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const amp = Math.min(0.85, Math.max(0.28, speed / 3.8));
    this.acquireVoice(0.36, true);
    const ps = this.pitchScale;

    const existingBalls =
      pocketIndex >= 0 && pocketIndex < this.pocketCounts.length
        ? this.pocketCounts[pocketIndex]
        : 0;
    if (pocketIndex >= 0 && pocketIndex < this.pocketCounts.length) {
      this.pocketCounts[pocketIndex] += 1;
    }

    if (!jawRattled) {
      // Clean dead-center "swish-thump": 2 deep velvety leather cup thuds, zero rim rattle
      for (const [delay, weight] of [
        [0.0, 0.56],
        [0.078, 0.32],
      ] as Array<[number, number]>) {
        const t = now + delay;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(185 * ps, t);
        osc.frequency.exponentialRampToValueAtTime(56 * ps, t + 0.06);
        const og = ctx.createGain();
        og.gain.setValueAtTime(amp * weight * 0.6, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(og);
        og.connect(out);
        osc.start(t);
        osc.stop(t + 0.075);

        if (this.noiseBuffer) {
          const n = ctx.createBufferSource();
          n.buffer = this.noiseBuffer;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 680 * ps;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(amp * weight * 0.48, t);
          ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
          n.connect(lp);
          lp.connect(ng);
          ng.connect(out);
          n.start(t, Math.random() * 0.8, 0.06);
        }
      }
      if (existingBalls > 0 && this.impulseClickBuffer) {
        const t = now + 0.094 + Math.random() * 0.012;
        const imp = ctx.createBufferSource();
        imp.buffer = this.impulseClickBuffer;
        imp.playbackRate.value = (0.92 + Math.random() * 0.06) * ps;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3100;
        const g = ctx.createGain();
        g.gain.value = amp * 0.28;
        imp.connect(lp);
        lp.connect(g);
        g.connect(out);
        imp.start(t);
      }
      return;
    }

    // Jaw-rattled drop: 3 brighter staggered leather-and-throat bounces + upper rim scrape
    if (this.noiseBuffer) {
      const scrape = ctx.createBufferSource();
      scrape.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1650 * ps;
      bp.Q.value = 2.2;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(amp * 0.22, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      scrape.connect(bp);
      bp.connect(sg);
      sg.connect(out);
      scrape.start(now, Math.random() * 0.8, 0.04);
    }

    const bounces: Array<[number, number, number]> = [
      [0.0, 295, 0.48],
      [0.058 + Math.random() * 0.012, 215, 0.34],
      [0.132 + Math.random() * 0.02, 175, 0.22],
    ];

    for (const [delay, freq, weight] of bounces) {
      const t = now + delay;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.65 * ps, t);
      osc.frequency.exponentialRampToValueAtTime(62 * ps, t + 0.048);
      const og = ctx.createGain();
      og.gain.setValueAtTime(amp * weight * 0.55, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.058);
      osc.connect(og);
      og.connect(out);
      osc.start(t);
      osc.stop(t + 0.065);

      if (this.noiseBuffer) {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq * 1.45 * ps;
        bp.Q.value = 1.3;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(amp * weight * 0.52, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.062);
        n.connect(bp);
        bp.connect(ng);
        ng.connect(out);
        n.start(t, Math.random() * 0.8, 0.08);
      }
    }

    // If balls are already sitting in this pocket's drop basket/chute, layer 1-2 attenuated phenolic clacks!
    if (existingBalls > 0 && this.impulseClickBuffer) {
      const chuteDelays = existingBalls >= 2 ? [0.09, 0.17] : [0.092];
      for (let ci = 0; ci < chuteDelays.length; ci++) {
        const t = now + chuteDelays[ci] + Math.random() * 0.015;
        const cAmp = amp * (ci === 0 ? 0.34 : 0.2);
        const imp = ctx.createBufferSource();
        imp.buffer = this.impulseClickBuffer;
        imp.playbackRate.value = 0.94 + Math.random() * 0.08;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3400; // slightly muffled inside recessed leather basket
        const g = ctx.createGain();
        g.gain.value = cAmp;
        imp.connect(lp);
        lp.connect(g);
        g.connect(out);
        imp.start(t);
      }
    }
  }
}
