---
id: stroke-acoustics-and-living-venues-benchmarks
title: Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks
parent: ../map.md
status: closed
assignee: WriteFeelVenueBenchmarks
label: wayfinder:research
blocked_by: []
---

## Question

What are the primary-source biomechanical, physical-acoustics, and real-time WebGL2 procedural rendering benchmarks needed to elevate LeaffishPool's tactile stroke feel and living billiard hall atmosphere within a zero-asset, 60–120 fps budget?

Investigate primary sources (cue-sports biomechanics literature, Hertzian sphere & friction-sound synthesis papers / Web Audio DSP references, and Three.js WebGL2 `PMREMGenerator` / `CubeCamera` / custom shader specifications) covering:
1. **Cue Stroke Kinematics & Post-Impact Follow-Through**: Measured human cue delivery velocity curves (backswing settle, forward acceleration through contact, `~1–2 ms` leather tip dwell, `10–22 cm` natural **Follow-Through** deceleration, and stance withdrawal timing), shaft transverse vibration frequencies (`~45–90 Hz`), and low-latency pointer-delta spring/filter curves that normalize high-DPI mice vs trackpads without introducing perceptual lag.
2. **Friction Acoustics & Polyphonic Break Synthesis**: Spectral profiles distinguishing sliding cloth skid (`vc > 0` sheared-fiber hiss) from pure rolling slate rumble, tangential spin/cut-shot friction coloration vs head-on phenolic Hertzian clack, clean center-pocket leather drop vs rapid jaw-rattle acoustic signatures, and Web Audio voice-priority / shared-bus techniques for 15-ball break clusters without hard 16-voice cutoffs.
3. **Zero-Post-Pass Procedural Living Venues in Three.js**: Best-practice real-time techniques for one-shot scene-rendered `WebGLCubeRenderTarget` → `PMREMGenerator` environment probes on glossy clearcoat balls, soft view-angle/depth-faded volumetric lamp cones (eliminating hard camera-height fixture pop), GPU-light instanced dust/chalk motes, incremental offscreen 2D Canvas **Cloth Burnish** maps (chalk specks, cue-tip burnish marks, break skid tracks), and stereo decorrelated Web Audio **Room Presence** beds with sparse stochastic venue micro-events.

## Resolution

Full primary-source report archived on throwaway branch [`research/stroke-acoustics-and-living-venues`](https://github.com/darlingtld/virtual_pool_lite/blob/research/stroke-acoustics-and-living-venues/docs/research/stroke-acoustics-and-living-venues-benchmarks.md) (`git show research/stroke-acoustics-and-living-venues:docs/research/stroke-acoustics-and-living-venues-benchmarks.md`).

- **Stroke kinematics, Follow-Through & shaft flex**: Tip-ball dwell spans `1.0–2.0 ms` leather (`0.8 ms` fast phenolic break over `5.36 mm` travel; `2.0–3.0 ms` soft touch), preceded by a `100–350 ms` backswing pause and followed by `10–22 cm` natural **Follow-Through** travel plus transverse shaft bending modes at `41–46 Hz` (maple) to `68–90 Hz` (carbon / short bridge) (Dr. Dave TP A.9, TP B.20).
- **Low-latency DPI-normalized input filtering**: Casiez et al. (CHI 2012) **1-Euro Filter** (`fc_min = 1.0 Hz`, `beta = 0.007–0.025`, `d_cutoff = 1.0 Hz`) fed by `PointerEvent.getCoalescedEvents()` caps fast-stroke phase lag at `2.7–4.5 ms` while filtering slow hand micro-jitter.
- **Hertzian impact, friction skid & break polyphony**: Aramith phenolic contact lasts `253–531 us` (`0.94–5.92 kHz` Hertzian pulse + `2.9–10.5 kHz` shell modes) with Crown (2004) tangential cut-shear coloration (`3.0–9.0 kHz`), Conan/Van den Doel pure roll (`160–750 Hz`) vs `v_c > 0` cloth skid hiss (`1.4–5.5 kHz`), clean leather drop (`140–290 Hz` at `65–100 ms`) vs jaw rattle (`1.1–2.4 kHz` at `18–45 ms`), and priority voice-stealing into a `-10 dB` (`6:1`) break cluster compressor replacing hard 16-voice drops.
- **Zero-post-pass Three.js living venues**: One-shot `256x256` `WebGLCubeRenderTarget` + `CubeCamera` -> `PMREMGenerator.fromCubemap()` probe on venue switch (dynamic balls hidden, immediate RT disposal), Fresnel + vertical + camera-distance (`0.45–1.35 m`) attenuated lamp cones, `96–180` single-draw-call vertex-animated instanced dust motes, and incremental `1024x512` offscreen canvas **Cloth Burnish** stamping (`v_c > 1.5 m/s` phenolic skid tracks + strike chalk specks).
- **Stereo Room Presence acoustics**: Kendall (1995) unity-magnitude random-phase all-pass stereo decorrelation (`r ~ 0` at `-32 to -42 dBFS`) paired with room-dimension-scaled early-reflection taps and sparse Poisson venue micro-events (`0.03–0.15 Hz` at `-38 to -48 dBFS`).
