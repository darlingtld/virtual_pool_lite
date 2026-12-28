---
id: spin-friction-polyphonic-break-and-spatial-acoustics-spec
title: Spin-Aware Friction, Polyphonic Break & Spatial Venue Acoustics Spec
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./02-stroke-acoustics-and-living-venues-benchmarks.md (Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks)
---

## Question

Using the spectral and polyphony benchmarks from [Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks](./02-stroke-acoustics-and-living-venues-benchmarks.md), how should `SoundEngine.ts` upgrade its 100% procedural Web Audio synthesis so players can _hear_ spin, cloth skid, clean vs rattled pots, full 15-ball breaks, and spatial **Room Presence** across all five **Venues**?

Resolve and lock specifications for:
1. **Sliding Skid vs Pure Roll & Spin-Cut Impact Synthesis**: Splitting continuous table motion audio into high-frequency sheared-cloth skid hiss (`vcMag > SLIP_EPS` during sliding/swerve/draw) vs low-frequency slate roll rumble with stereo table-position panning + subtle venue reverb feed, and modulating ball-ball `playBallClack` brightness/graze layer by tangential slip velocity (`tanMag`) and spin transfer.
2. **Polyphonic Break Voice Management & Physics-Driven Pocket Drops**: Raising break-shot polyphony past the hard 16-voice drop ceiling via deterministic Web Audio `onended`/timestamp voice accounting, priority voice stealing, and a shared rack-cluster transient layer, while differentiating dead-center clean leather drops from multi-hit jaw rattles using actual shot pocket-impact history.
3. **Default-On Stereo Spatial Room Presence**: Replacing the mono `1.5 s` white-noise loop with decorrelated stereo procedural room beds, room-dimension-scaled early-reflection IR tap delays for each of the five Venues, and subtle stochastic procedural micro-events (parlor hearth/clock warmth, skyline high-floor wind, Crucible hushed hall air & polite frame/break applause option, retro pool-bar neon hum & distant clink, timber studio zen rain/breeze) mixed safely below ball-transient clarity.

## Resolution

### Locked Specification

1. **Dual-Bus Continuous Motion (`Roll` vs `Cloth Skid`), Spin-Shear Clack & Slate Bounce (`SoundEngine.ts` & `ImpactEvent`)**
   - **Split Continuous Table Motion Audio** (`updateRollingSound(balls, tableHalfL, rateScale = 1.0)`):
     - *Pure Rolling Slate Rumble Bus (`160–750 Hz`)*: bandpass (`220 + min(480, maxV * 80) Hz`, `Q = 0.85`) + lowpass (`920 Hz`) tracking pure rolling energy `sum(min(3.5, v))`.
     - *Sliding Cloth Skid Hiss Bus (`1.4–5.5 kHz`)*: independent bandpass (`2450 + min(2400, maxSlipV * 420) Hz`, `Q = 1.15`) + highpass (`1350 Hz`) driven strictly by cloth contact-point slip `v_c = hypot(vx + wz * R, vz - wx * R)` when `v_c > 0.08 m/s`, scaling smoothly by `min(1, sumSlip / 4.2)` and vanishing naturally the instant sliding transitions to pure roll.
     - Both buses route through a shared energy-weighted `StereoPannerNode` (`pan = clamp((weightedX / tableHalfL) * 0.55, -0.60, 0.60)`) feeding `dryBus` (`1.0`) and `reverbBus` (`0.14`) so fast power draws hiss across the stereo field with room tail.
   - **Tangential Spin/Cut Shear Coloration (`spinSlip`)**: extend `ImpactEvent` with optional `spinSlip?: number` (`tanMag` on `ball_ball` and `|vt|` on `cushion`). When `spinSlip > 0.35 m/s` on `playBallClack`, layer a crisp `4–9 ms` `3.2–8.6 kHz` bandpass noise shear transient (`gain = amp * min(0.38, spinSlip / 7.5)`) onto the normal Hertzian phenolic click + 4 shell modes.
   - **Airborne Slate Landing (`slate_bounce`)**: emit `type: 'slate_bounce'` (`speed: impactVy`) in `PhysicsWorld.stepSub` whenever an airborne ball (`impactVy > 0.24 m/s`) lands on the slate bed; synthesize a tight damped slate thump (`155 -> 68 Hz`, `38 ms`) + short worsted cloth slap (`1.1 kHz` BP, `14 ms`).

2. **Deterministic `onended` Voice Accounting & Priority Cluster Break Synthesis**
   - **Zero-Timer Voice Tracking**: remove `setTimeout`-based `trackVoice` and the hard `if (activeVoices >= 16) break` drop-out. Track active voice slots (`maxVoices = 32`) deterministically via primary node `onended` callbacks (with `ctx.currentTime` expiry fallback).
   - **Energy-Sorted Top-10 + Composite Rack Cluster Transient**: within each `playImpacts` batch:
     - Deduplicate rapid pair re-triggers (`< 5 ms`), then sort `ball_ball` impacts in descending `speed` order.
     - Render full 4-mode Hertzian synthesis for up to the **top `10`** strongest impacts (plus all `cue_hit` / `pocket` / `miscue` events).
     - If `overflowCount > 0` simultaneous weaker rack impacts remain, fold their summed energy and centroid stereo pan into `1–2` staggered (`6–14 ms` micro-spread) broadband multi-tap phenolic **Cluster Crack** transients (`1.8–9.5 kHz`) routed into the master `DynamicsCompressorNode` (`threshold: -10 dB, knee: 12, ratio: 6:1, attack: 0.001 s, release: 0.08 s`), preserving full 15-ball break density without voice starvation or clipping.

3. **Physics-Driven Clean Center Pot vs Jaw-Rattled Drop (`jawRattled?: boolean`)**
   - Extend `ImpactEvent` (`type: 'pocket'`) with `jawRattled: this.jawRattledBalls.has(b.id)` from `PhysicsWorld`.
   - **Clean Center Drop (`!jawRattled`)**: 2 deep, velvety, low-Q leather pocket-cup thuds (`185 -> 56 Hz` at `0 ms` and `78 ms`, `LP 680 Hz` slap, zero high-frequency rim rattle) + muted `LP 3.1 kHz` chute ball clack if `existingBalls > 0`, rewarding dead-center accuracy with an unmistakable "swish-thump".
   - **Jaw-Rattled Drop (`jawRattled === true`)**: 3 brighter staggered leather-and-throat bounces (`295 / 215 / 175 Hz` at `0 / 58 / 132 ms`) + upper leather rim scrape, seamlessly continuing the preceding `1.1–2.4 kHz` hard-rubber `jaw` clicks.

4. **Shot Replay Pitch-Scaled Audio (`0.125x–1.0x`)**
   - During `REPLAYING` (when `!replayPaused` and `soundEnabled`), pass `replayWorld.step(FIXED_DT)` impacts and rolling balls into `SoundEngine` with `replayRate` (`0.125..1.0`):
     - Scale transient oscillator/buffer playback rates by `pitchScale = clamp(0.65 + 0.35 * replayRate, 0.65, 1.0)` (preserving physical phenolic/leather character without muddy sub-bass artifacts at `0.125x`) and attenuate continuous roll/skid bus gain by `0.45 + 0.55 * replayRate`.
     - Immediately silence continuous roll/skid buses when `replayPaused === true` or exiting replay.

5. **Default-On Kendall Stereo Room Presence, Scaled Venue IRs & Crucible Etiquette**
   - **Default-On Setting**: `ambienceEnabled` defaults to `true` for new installs (while respecting explicit user toggles in Settings, to be finalized in the Settings/Persistence ticket).
   - **4.5s Stereo Decorrelated Room Bed**: replace the `1.5 s` mono white-noise loop with a `4.5 s` 2-channel procedural pink/brown-shaped buffer decorrelated via paired unity-magnitude random-phase all-pass filtering (`r ~ 0`, Kendall 1995) at `-34 to -42 dBFS` so headphones and speakers render wide, non-cyclic room air that never masks ball clicks.
   - **Room-Dimension-Scaled Early-Reflection IR Taps**: compute stereo L/R early-reflection tap delays in `createVenueRoomIR` from each Venue's actual architectural dimensions (`speed of sound = 343 m/s`):
     - `timber_studio` (`10.2 x 8.0 x 2.95 m`): `[10, 19, 29] ms` / `[12, 21, 31] ms` (`irDur 0.26 s`)
     - `walnut_parlor` (`9.8 x 7.8 x 2.75 m`): `[11, 22, 34] ms` / `[13, 24, 37] ms` (`irDur 0.36 s`)
     - `skyline_loft` (`10.8 x 8.4 x 3.15 m`): `[13, 25, 39] ms` / `[15, 27, 42] ms` (`irDur 0.34 s`)
     - `brick_pool_hall` (`11.2 x 8.6 x 3.40 m`): `[15, 29, 46] ms` / `[17, 32, 49] ms` (`irDur 0.62 s`)
     - `crucible_arena` (`14.5 x 12.0 x 4.50 m`): `[21, 39, 64] ms` / `[24, 43, 68] ms` (`irDur 0.92 s`)
   - **Sparse Poisson Venue Micro-Events (`0.04–0.12 Hz`, `-38 to -48 dBFS`, stereo panned `±0.72`)**:
     - `walnut_parlor`: subtle grandfather-clock escapement tick / warm timber creak.
     - `skyline_loft`: soft high-altitude window wind swell.
     - `brick_pool_hall`: faint `60/120 Hz` vintage neon ballast hum + occasional distant muffled glass/ice clink.
     - `timber_studio`: delicate bamboo/courtyard breeze rustle.
     - `crucible_arena`: hushed auditorium air-handling & subtle cloth/seat rustle, **plus Strict Snooker Etiquette Applause**:
       - Triggers **only** when `venueId === 'crucible_arena'`, `sessionKind === 'match'` (never in `practice` or `drill`), `!foul`, and the shot achieves either: (a) a clean non-rattled long pot (`!jawRattled` and `dist(cueStart, contact) + dist(contact, pocket) >= 2.4 m`), (b) a frame-winning / clearance pot, or (c) a `50+` / `100+` / **Break & Run** milestone.
       - Synthesizes a `1.4–2.2 s` stereo decorrelated filtered-burst polite applause envelope during the post-shot settle beat, and fades out smoothly over `0.25 s` ("Quiet, please") the instant the player starts pulling back the cue for the next stroke.
