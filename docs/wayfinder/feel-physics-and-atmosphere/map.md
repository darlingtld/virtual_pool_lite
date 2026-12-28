---
id: feel-physics-and-atmosphere-map
title: Shot Feel, Physics Fidelity & Living Venues Roadmap
label: wayfinder:map
tracker: local-markdown
tickets_dir: ./tickets
---

# Shot Feel, Physics Fidelity & Living Venues Roadmap

## Destination

Produce a complete, decision-locked product, physical, sensory, and rendering specification that elevates LeaffishPool across three co-equal pillars — **Zero-Jank 240Hz Physics & Mechanical Fidelity** (**Trajectory Parity**, **Bank Shortening**, vertical ball/rail micro-hop, symmetric rack dispersion, elastic jump, and optional Snooker **Cloth Nap**), **Tactile Multimodal Stroke Feel** (wrist-damped DPI-normalized cue kinematics, dynamic tip-contact & **Follow-Through**, aim-safe camera impulse/breathing, 3D chalk puff, and spin/skid/polyphonic break acoustics), and **100% Procedural Living Venues** (**Room Presence**, scene-baked ball/brass reflections, volumetric table-lamp haze & floating motes, tactile rail/leather normals, and match-accumulated **Cloth Burnish**) — ready for phased implementation handoff.

## Notes

- **Domain**: 3D billiards simulation (`LeaffishPool`: TypeScript + Three.js WebGL2 + 240Hz 6-DOF rigid-body/spin physics + procedural Web Audio + macOS Swift 6 `WKWebView` & Windows Tauri v2 `WebView2` shells). Consult `GLOSSARY.md` for canonical language (**Bank Shortening**, **Cloth Nap**, **Trajectory Parity**, **Follow-Through**, **Cloth Burnish**, **Room Presence**, **Venue**, **Table Condition**, **Realism Preset**).
- **Mode**: Plan, don't do. Each ticket resolves a decision and locks its specification; production implementation begins only after the map's frontier clears and hands off.
- **Skills to consult**: `grilling` and `domain-modeling` for architectural/gameplay decision tickets; `prototype` for stroke feel, physical behavior, and 3D lighting/atmosphere tickets; `research` for primary-source physics, biomechanical, acoustic, and real-time rendering benchmark tickets.
- **Standing preferences & invariants**:
  - **100% procedural & lightweight**: No external binary GLB/FBX models, HDRI panoramas, or MP3/WAV asset packs; avoid heavy multi-pass `EffectComposer` post-processing (`SSAO`/`DoF`/`SSR`) so Retina WebView maintains 60–120 fps.
  - **Sub-2ms aiming & deterministic replay**: Pre-shot aiming preview must maintain `< 2 ms` main-thread frame cost on 22-ball Snooker layouts with exact 240Hz **Trajectory Parity**, while preserving 100% deterministic **Shot Replay** (`P`) and keeping all 9 curated **Drills** solvable.
  - **Zero aim-ray perturbation**: Keep existing VP4 push-pull and charge-bar keybindings intact; any stance breathing sway affects visual camera framing only (auto-pausing during `Shift` sniper micro-aim) and never perturbs the physical aim angle; strike/break camera micro-impulse triggers strictly post-contact (`t > 0`).
  - **Room Presence enabled by default**: Upgraded visual atmosphere (baked reflections, lamp dust motes, **Cloth Burnish**) and subtle stereo spatial venue soundscapes default to ON, with clean user toggles in Settings and one-shot Cubemap/PMREM baking only on venue switch.
  - Bilingual ZH/EN UI and macOS/Windows native pointer-lock ergonomics remain mandatory invariants.

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [Cushion Compression, Vertical Ball Hop & Snooker Cloth Nap Benchmarks](./tickets/01-cushion-compression-hop-and-cloth-nap-benchmarks.md): Benchmarked K66 (`1.27 R`) vs snooker L-block (`1.38 R`) cushion indentation & ~10% fast **Bank Shortening**, TP B.5 `j_t * t_y` ball-ball vertical hop (`1.7–13.8 mm`), `e_slate = 0.60` compliant jump separation, Generalized Reflections symmetric break solving, and Strachan 6811 longitudinal + slow-roll lateral **Cloth Nap** (`research/cushion-hop-and-cloth-nap`).
- [Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks](./tickets/02-stroke-acoustics-and-living-venues-benchmarks.md): Benchmarked `0.8–3.0 ms` tip dwell, `10–22 cm` **Follow-Through** & `41–90 Hz` shaft flex, `2.7–4.5 ms` 1-Euro coalesced pointer filtering, Hertzian/tangential spin clack + `1.4–5.5 kHz` cloth skid hiss + priority break bus, one-shot `256^2` `CubeCamera` PMREM probes, Fresnel lamp cones, instanced dust motes, `1024x512` **Cloth Burnish**, and Kendall stereo **Room Presence** (`research/stroke-acoustics-and-living-venues`).
- [Zero-Jank Physics Solver & 240Hz Trajectory Parity Specification](./tickets/03-zero-jank-solver-and-240hz-trajectory-parity-spec.md): Locked synchronous zero-alloc main-thread `240Hz` preview (`< 1.1 ms` on 22-ball Snooker, `0.000 mm` parity) via shared `CushionGeometry` + scratch `PhysicsWorld` + pooled `Float32Array` line buffers, perimeter-gated rail/jaw/bevel TOI, bed + **Lip Hang** sleeping skip, `3.2 s` long-table pre-contact horizon, steady `powerLimit` VP4 preview, and deterministic miscue/Double-Hit preview feedback.
- [Bank Shortening, Vertical Ball Hop & Cloth Nap Physics Model](./tickets/04-cushion-dwell-vertical-hop-and-cloth-nap-physics-spec.md): Locked `1.38 R` Snooker L-block vs `1.27 R` K66 nose height, compressed-nose throwback **Bank Shortening** (`~0.85` diamond at `6.2 m/s`) + rail hop, TP B.5 `jt * ty` ball-ball vertical hop, `e_slate = 0.60` continuous Walton-Braun jump, `0.0000 mm` mirror-symmetric Jacobi rack solver, and preset-scaled Snooker **Cloth Nap** (`prototype/bank-hop-rack-nap`).
- [Tactile Stroke Kinematics, Follow-Through & Camera Presence Specification](./tickets/05-tactile-stroke-kinematics-follow-through-and-camera-presence-spec.md): Locked Variant B (`VP4 Balanced Sim`) — `getCoalescedEvents()` + 1-Euro (`1.2 Hz`, `beta 0.018`) + `lambda = 42` wrist damping aligned at `pos = 0`, `0.62 s` 3-stage **Follow-Through** with material-scaled `45–68 Hz` shaft flex + tip chalk wear + 28-sprite mist, `±1.1 mm` aim-safe breathing (`Shift` freeze) + `t > 0` micro-impulse, and skippable `0.25–0.60 s` post-shot settle (`prototype/tactile-stroke-feel`).
- [Spin-Aware Friction, Polyphonic Break & Spatial Venue Acoustics Spec](./tickets/06-spin-friction-polyphonic-break-and-spatial-venue-acoustics-spec.md): Locked stereo-panned dual `Roll` (`160–750 Hz`) + `Cloth Skid` (`1.4–5.5 kHz`) buses, `spinSlip` cut-shear & `slate_bounce` impacts, `onended` 32-voice pool + top-10/cluster break transient, `jawRattled` vs clean leather pot drops, pitch-scaled **Shot Replay** audio, and default-on `4.5 s` Kendall stereo **Room Presence** with room-scaled IRs, Poisson micro-events, and etiquette-gated Crucible applause.
- [Scene-Baked Reflections, Volumetric Lamps & Living Venue Atmosphere Spec](./tickets/07-baked-reflections-volumetric-lamps-and-living-venue-atmosphere-spec.md): Locked Variant B (`Crisp Living Club`) — persistent `PMREMGenerator` + `(venueId, feltTheme)` cached `128^2` scene probes (`40–94 ms` once, `0 ms` cached), `24%` bed pool-of-light vignette + Fresnel cones (`0.095`) + smooth `1.18–1.58 m` lamp fade, `128` GPU-shader dust motes, silky wood (`0.065`)/pebbled leather (`0.42`)/brushed metal normals, per-shot **Cloth Burnish**, mode-matched rest/rack props, and 5-venue signature life incl. live Crucible LED scoreboards (`prototype/living-venue-atmosphere`).
- [Drill Tolerances & AI ShotPlanner Recalibration Specification](./tickets/08-drill-and-ai-shotplanner-recalibration-spec.md): Audited all 9 **Drills** under `240Hz` upgraded physics — lowered Drill 8 jump default from `34°` to `26°` (eliminating `e_slate = 0.60` over-bounce past the 9-Ball), refined Drill 7 bank-shortening hints, and upgraded `ShotPlanner` with 1-rail bank pots, `0°/±2.2°` shortening-aware kick/bank fans, `pro`/`master` Snooker **Cloth Nap** pre-compensation, and persona-distinct Cut/Power/Baulk break lines.
- [HUD, Settings & Persistence Surface for Feel & Atmosphere](./tickets/09-hud-settings-and-persistence-surface-spec.md): Locked compact zero-bloat controls (`roomPresenceEnabled`, `cameraPresenceEnabled`, preset-bound `snookerNapMode` override, and Practice HUD `Brush` button), Race-Match-persistent **Cloth Burnish** lifecycle, and lossless one-time `leaffish_settings_v2 -> v3` migration lighting up default-on stereo **Room Presence**.
- [Phased Implementation & Cross-Platform Verification Handoff](./tickets/10-phased-implementation-and-verification-handoff.md): Locked 3 shippable build phases (Phase 1 `240Hz` Physics/AI/Drills → Phase 2 Tactile Stroke/Camera/Spatial Audio → Phase 3 Scene-Baked Living Venues/`v3` Settings/`v1.3.0` Release), 4 objective verification gates (`< 2.0 ms` Snooker preview, `0.000 mm` parity & break symmetry, all 9 Drills, 10-loop WebGL leak audit), and remote research/prototype archival.

## Not yet specified

<!-- All fog has graduated into live tickets. -->

## Out of scope

- **3D animated human avatars, hands on the cue, or walking NPC spectators**: Retains pure VP4-style first-person cue-and-table immersion without skeletal character rigs.
- **External binary 3D, HDRI, or audio asset packs**: Preserves compact ~1.5 MB offline installers and instant procedural startup.
- **Heavy multi-pass full-screen post-processing (`SSAO`, `DoF`, `SSR`)**: Achieves billiard hall atmosphere through baked lighting/AO, custom shaders, scene-baked PMREM probes, and additive light-cone geometry rather than fill-rate-heavy post passes.
- **New game rulesets, online multiplayer, or expanded career brackets**: This effort deepens shot feel, physics performance/realism, and five-venue atmosphere within the existing game modes.
