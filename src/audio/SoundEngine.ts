import type { BallState, CueTimbreFamily, ImpactEvent, VenueId } from '../types/game';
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

  // Continuous cloth rolling loop
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollStarted = false;
  private rollActive = false;
  private lastRollUpdateMs = 0;
  private enabled = true;
  private ambienceEnabled = false;
  private currentVenueId: VenueId = 'walnut_parlor';
  private ambienceGain: GainNode | null = null;
  private ambienceLP: BiquadFilterNode | null = null;
  private ambienceHP: BiquadFilterNode | null = null;
  private ambienceNotch: BiquadFilterNode | null = null;
  private ambienceLfoGain: GainNode | null = null;
  private ambienceStarted = false;
  private activeVoices = 0;
  private readonly maxVoices = 16;
  private readonly lastPairTime = new Map<string, number>();
  private pocketCounts: number[] = [0, 0, 0, 0, 0, 0];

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

  public setVenue(venueId: VenueId): void {
    if (venueId === this.currentVenueId) return;
    this.currentVenueId = venueId;
    this.applyVenueAcoustics(true);
  }

  private getVenueAudioProfile(venueId: VenueId): {
    hpHz: number;
    lpHz: number;
    notchGainDb: number;
    ambienceGain: number;
    lfoDepth: number;
    irDur: number;
    irDecay: number;
    irWarmth: number;
    wetGain: number;
  } {
    switch (venueId) {
      case 'skyline_loft':
        return { hpHz: 140, lpHz: 620, notchGainDb: 0, ambienceGain: 0.014, lfoDepth: 0.0028, irDur: 0.3, irDecay: 12.5, irWarmth: 0.56, wetGain: 0.2 };
      case 'crucible_arena':
        return { hpHz: 80, lpHz: 420, notchGainDb: 0, ambienceGain: 0.009, lfoDepth: 0.0005, irDur: 0.92, irDecay: 4.8, irWarmth: 0.65, wetGain: 0.24 };
      case 'brick_pool_hall':
        return { hpHz: 160, lpHz: 1100, notchGainDb: 0, ambienceGain: 0.024, lfoDepth: 0.0034, irDur: 0.62, irDecay: 7.4, irWarmth: 0.62, wetGain: 0.25 };
      case 'timber_studio':
        return { hpHz: 90, lpHz: 380, notchGainDb: -6, ambienceGain: 0.012, lfoDepth: 0.0006, irDur: 0.26, irDecay: 15.0, irWarmth: 0.78, wetGain: 0.16 };
      default:
        return { hpHz: 55, lpHz: 260, notchGainDb: 0, ambienceGain: 0.022, lfoDepth: 0.0008, irDur: 0.36, irDecay: 11.5, irWarmth: 0.72, wetGain: 0.22 };
    }
  }

  private getOrCreateVenueIR(ctx: AudioContext, venueId: VenueId): AudioBuffer {
    let ir = this.venueIRCache.get(venueId);
    if (!ir) {
      const p = this.getVenueAudioProfile(venueId);
      ir = this.createVenueRoomIR(ctx, p.irDur, p.irDecay, p.irWarmth);
      this.venueIRCache.set(venueId, ir);
    }
    return ir;
  }

  private applyVenueAcoustics(smooth: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tau = smooth ? 0.45 : 0.02;
    const p = this.getVenueAudioProfile(this.currentVenueId);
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
    const p = this.getVenueAudioProfile(this.currentVenueId);
    if (this.ambienceEnabled && this.enabled) {
      if (!this.ambienceStarted && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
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
      const initProfile = this.getVenueAudioProfile(this.currentVenueId);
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
    warmth: number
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
      const taps = ch === 0 ? [0.011, 0.023, 0.036] : [0.013, 0.021, 0.039];
      for (let k = 0; k < taps.length; k++) {
        const idx = Math.min(len - 1, Math.floor(taps[k] * ctx.sampleRate));
        data[idx] += (0.34 / (k + 1)) * (k % 2 === 0 ? 1 : -1);
      }
    }
    return ir;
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
    if (!this.noiseBuffer || !this.dryBus || this.rollStarted) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    // Warm slate-bed rumble + subtle wool whisper
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340;
    bp.Q.value = 0.85;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 950;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(bp);
    bp.connect(lp);
    lp.connect(gain);
    gain.connect(this.dryBus);
    src.start();

    this.rollFilter = bp;
    this.rollGain = gain;
    this.rollStarted = true;
  }

  public updateRollingSound(balls: BallState[]): void {
    if (!this.enabled || !this.ctx || !this.rollGain || !this.rollFilter) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastRollUpdateMs < 33) return;
    this.lastRollUpdateMs = nowMs;

    let energy = 0;
    let maxV = 0;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active || b.pocketed || b.y > 0.04) continue;
      const v = Math.hypot(b.vx, b.vz);
      if (v > 0.08) {
        energy += Math.min(3.5, v);
        if (v > maxV) maxV = v;
      }
    }

    if (energy <= 0.05) {
      this.stopRollingSound();
      return;
    }

    this.rollActive = true;
    const now = this.ctx.currentTime;
    const targetGain = Math.min(0.055, Math.pow(Math.min(1, energy / 9.5), 0.9) * 0.048);
    const targetFreq = 220 + Math.min(480, maxV * 80);
    this.rollGain.gain.cancelScheduledValues(now);
    this.rollGain.gain.setTargetAtTime(targetGain, now, 0.045);
    this.rollFilter.frequency.cancelScheduledValues(now);
    this.rollFilter.frequency.setTargetAtTime(targetFreq, now, 0.055);
  }

  public stopRollingSound(): void {
    if (!this.rollActive || !this.ctx || !this.rollGain) return;
    this.rollActive = false;
    const now = this.ctx.currentTime;
    this.rollGain.gain.cancelScheduledValues(now);
    this.rollGain.gain.setTargetAtTime(0, now, 0.03);
  }

  public playImpacts(impacts: ImpactEvent[], tableHalfL: number = 1.27): void {
    if (!this.enabled || !this.ctx || !this.dryBus || !this.reverbBus || impacts.length === 0) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    for (const imp of impacts) {
      if (this.activeVoices >= this.maxVoices) break;

      const pairKey =
        imp.type === 'ball_ball'
          ? `bb:${Math.min(imp.ballA, imp.ballB ?? 0)}-${Math.max(imp.ballA, imp.ballB ?? 0)}`
          : `${imp.type}:${imp.ballA}`;
      const prev = this.lastPairTime.get(pairKey) ?? 0;
      if (nowMs - prev < 5) continue;
      this.lastPairTime.set(pairKey, nowMs);

      const pan = Math.max(-0.65, Math.min(0.65, (imp.x / Math.max(0.5, tableHalfL)) * 0.6));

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
          this.playBallClack(imp.speed, pan);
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
          this.playPocketDrop(imp.speed, pan, imp.pocketIndex ?? -1);
          break;
      }
    }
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

  private trackVoice(durationSec: number): void {
    this.activeVoices++;
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.ceil(durationSec * 1000) + 18);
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
    this.trackVoice(0.075);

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
    this.trackVoice(0.42);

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
    this.trackVoice(0.11);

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
  private playBallClack(speed: number, pan: number): void {
    const ctx = this.ctx!;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const norm = Math.min(1.0, speed / 6.5);
    const amp = Math.pow(norm, 0.72);
    if (amp < 0.025) return;
    this.trackVoice(0.05);

    const jitter = 0.975 + Math.random() * 0.05;

    // 1. Primary Hertzian phenolic CRACK impulse
    if (this.impulseClickBuffer) {
      const impSrc = ctx.createBufferSource();
      impSrc.buffer = this.impulseClickBuffer;
      impSrc.playbackRate.value = jitter;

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
    this.trackVoice(0.09);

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
    this.trackVoice(0.085);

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
  private playPocketDrop(speed: number, pan: number, pocketIndex: number): void {
    const ctx = this.ctx!;
    const out = this.createPannedOutput(pan);
    const now = ctx.currentTime;
    const amp = Math.min(0.85, Math.max(0.28, speed / 3.8));
    this.trackVoice(0.36);

    const existingBalls =
      pocketIndex >= 0 && pocketIndex < this.pocketCounts.length
        ? this.pocketCounts[pocketIndex]
        : 0;
    if (pocketIndex >= 0 && pocketIndex < this.pocketCounts.length) {
      this.pocketCounts[pocketIndex] += 1;
    }

    // Sequence of damped leather-liner + pocket-cup bounces
    const bounces: Array<[number, number, number]> = [
      [0.0, 290, 0.48],
      [0.068 + Math.random() * 0.018, 210, 0.34],
      [0.145 + Math.random() * 0.028, 175, 0.22],
    ];

    for (const [delay, freq, weight] of bounces) {
      const t = now + delay;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.65, t);
      osc.frequency.exponentialRampToValueAtTime(62, t + 0.048);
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
        bp.frequency.value = freq * 1.45;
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
