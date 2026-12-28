---
id: phased-implementation-and-verification-handoff
title: Phased Implementation & Cross-Platform Verification Handoff
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./03-zero-jank-solver-and-240hz-trajectory-parity-spec.md (Zero-Jank Physics Solver & 240Hz Trajectory Parity Specification)
  - ./04-cushion-dwell-vertical-hop-and-cloth-nap-physics-spec.md (Bank Shortening, Vertical Ball Hop & Cloth Nap Physics Model)
  - ./05-tactile-stroke-kinematics-follow-through-and-camera-presence-spec.md (Tactile Stroke Kinematics, Follow-Through & Camera Presence Specification)
  - ./06-spin-friction-polyphonic-break-and-spatial-venue-acoustics-spec.md (Spin-Aware Friction, Polyphonic Break & Spatial Venue Acoustics Spec)
  - ./07-baked-reflections-volumetric-lamps-and-living-venue-atmosphere-spec.md (Scene-Baked Reflections, Volumetric Lamps & Living Venue Atmosphere Spec)
  - ./08-drill-and-ai-shotplanner-recalibration-spec.md (Drill Tolerances & AI ShotPlanner Recalibration Specification)
  - ./09-hud-settings-and-persistence-surface-spec.md (HUD, Settings & Persistence Surface for Feel & Atmosphere)
---

## Question

Once [HUD, Settings & Persistence Surface for Feel & Atmosphere](./09-hud-settings-and-persistence-surface-spec.md) closes, how should all locked specifications across physics performance/fidelity, tactile stroke feel, procedural acoustics, living venues, AI/Drill recalibration, and persistence be partitioned into clean, shippable implementation phases with objective verification gates across macOS `WKWebView`, Windows `WebView2`, and desktop browsers?

Resolve and lock decisions for:
1. **Milestone Slicing & Dependency Order**: Sequencing the build into self-contained, regression-tested milestones (e.g., Phase 1 `240Hz` Solver + Contact Physics + Drills/AI → Phase 2 Tactile Stroke Kinematics + Spin/Break/Spatial Audio → Phase 3 Scene-Baked PMREM + Living Venues + Settings/Persistence).
2. **Objective Automated & Runtime Verification Gates**: Exact unit/performance assertions (`< 2.0 ms` 22-ball Snooker preview benchmark, `0.000 mm` live-vs-preview **Trajectory Parity**, `0.000 mm` symmetric break mirror test, all 9 **Drills** `240Hz` pass test, WebGL render-target/texture leak audit across 10 rapid venue hot-swaps, and `v1.2.5 -> v1.3.0` packaging checks).

## Resolution

### Locked Implementation & Verification Handoff (`v1.3.0`)

1. **Three Shippable Implementation Phases & File Ownership**
   - **Phase 1 — Zero-Jank `240Hz` Physics Kernel, Contact Mechanics & Drill/AI Recalibration**
     - `src/types/game.ts`: Add `snookerNapMode`, `roomPresenceEnabled`, `cameraPresenceEnabled` on `GameSettings`; add `spinSlip?: number`, `jawRattled?: boolean`, and `'slate_bounce'` on `ImpactEvent`.
     - `src/physics/tableSpecs.ts` & `src/physics/cushionGeometry.ts`: Upgrade Snooker `cushionHeight` to `1.38 * R` (`muCushion = 0.14`, pool `1.27 * R` / `0.20`), expose analytical continuous TOI helpers for straight `rail`, `JawCircle`, and `bevel` primitives, and bind `snookerNapMode` into `REALISM_PRESETS` (`src/physics/cueKit.ts`).
     - `src/physics/PhysicsWorld.ts`: Share immutable `CushionGeometry`, add `copyStateFrom()` + headless `step(FIXED_DT, { headless })`, perimeter-gated `findEarliestTOI`, `isBallSleeping` (flat bed + **Lip Hang**) & inner-AABB fast-path, compressed-nose throwback **Bank Shortening** + rail hop, `jt * ty` ball-ball vertical hop, `e_slate = 0.60` continuous Walton-Braun jump, 10-pass Jacobi-accumulated `0.0000 mm` symmetric rack solver, and Snooker lateral **Cloth Nap** drift.
     - `src/render/AimAssistOverlay.ts`: Reuse single scratch `PhysicsWorld` + preallocated `Float32Array` `BufferAttribute` line buffers at `FIXED_DT = 1/240` (`768` pre-contact steps, fixed dual-stream early-exit, deterministic miscue/Double-Hit preview).
     - `src/practice/drills.ts`, `src/ai/ShotPlanner.ts`, `src/ai/AIPlayer.ts`: Lower Drill 8 default elevation to `26°`, update Drill 7 bank-shortening hints, upgrade `ShotPlanner` (`240Hz` scratch world, `stepBudgetMs(2.0)`, 1-rail `bank` pots, `0°/±2.2°` kick/bank fans, `pro`/`master` Snooker nap pre-offset), and differentiate the 4 AI persona break placements/cuts.
   - **Phase 2 — Multimodal Tactile Stroke Feel, Camera Presence & Spatial Acoustics**
     - `src/input/CueController.ts`: Switch DOM listener to `pointermove` + `getCoalescedEvents()`, unify with native pointer-lock bridge through `OneEuroFilter1D` (`f_c_min = 1.2 Hz, beta = 0.018`) + `lambda = 42` wrist damping, and align strike trigger to damped `0.000 m` crossing.
     - `src/render/CueStickMesh.ts`, `src/render/CameraRig.ts`, `src/GameApp.ts`: Implement `0.62 s` 3-stage **Follow-Through** + graceful opacity withdrawal, material-scaled `45–68 Hz` transverse shaft flex, dynamic `chalkLevel` tip color tint, 28-sprite `InstancedMesh` soft chalk mist, visual-only `±1.1 mm` breathing (`Shift` freeze, `0.0000°` aim perturbation), post-contact `t > 0` strike/break micro-impulse, context-scaled skippable `SETTLE_HOLD` (`0.45–0.60 s` match, `0.25 s` practice/drill), and steady `powerLimit` VP4 preview speed.
     - `src/audio/SoundEngine.ts`: Split stereo-panned `Roll` (`160–750 Hz`) + `Cloth Skid` (`1.4–5.5 kHz`) buses, add `spinSlip` shear & `slate_bounce` synthesis, replace `setTimeout` 16-voice cap with `onended` 32-voice pool + top-10/cluster break transient, differentiate `jawRattled` vs clean leather pot drops, wire pitch-scaled **Shot Replay** audio (`0.65x–1.0x`), and upgrade to default-on `4.5 s` Kendall stereo **Room Presence** with room-scaled IR taps, Poisson micro-events, and strict-etiquette Crucible applause.
   - **Phase 3 — Scene-Baked Reflections, Living Venues, Settings v3 & `v1.3.0` Packaging**
     - `src/render/ProceduralTextures.ts` & `src/render/LoungeScene.ts`: Add persistent `PMREMGenerator` + `${venueId}:${feltTheme}` cached `128x128` `CubeCamera` scene probes, `24%` pool-of-light bed vignette, Fresnel + distance-faded volumetric lamp cones (`0.095`), smooth `1.18–1.58 m` overhead fixture fade, 128 GPU-shader dust motes, silky wood (`0.065`)/pebbled leather (`0.42`)/brushed metal normals, once-per-shot **Cloth Burnish** stamping + `resetClothBurnish()`, mode-matched rest/triangle/diamond props, and 5-venue signature life (live Crucible LED scoreboards, neon hum, skyline beacon, parlor clock/sconce, shoji bamboo sway).
     - `src/ui/MenuModal.ts`, `src/ui/HudOverlay.ts`, `src/GameApp.ts`: Wire the 4 compact Audio & Presence pills, `snookerNapMode` override, Practice HUD `🧹 刷台` / `Brush` button, Race-Match **Cloth Burnish** persistence, and lossless `leaffish_settings_v2 -> v3` migration.
     - Release metadata: Bump version to **`1.3.0`** across `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `scripts/build-mac-app.sh`, and `README.md`.

2. **Four-Tier Objective Verification Gates**
   - **Gate 1 — Physics, Determinism & Performance Suite (`bun run typecheck && bun run test`)**:
     - `0.000 mm` **Trajectory Parity** assertion between `AimAssistOverlay` preview and live `PhysicsWorld.step(FIXED_DT)` across straight, cut, bank, jump, and close-ball shots.
     - `< 2.0 ms` average main-thread rollout assertion on a full 22-ball Snooker rack at `240Hz`.
     - `0.0000 mm` mirror-symmetry assertion on dead-center 15-ball and 9-ball breaks + **Bank Shortening** monotonic angle test + `Shot Replay` bit-exact determinism check.
     - Deterministic `240Hz` reference strikes passing all 9 curated **Drills** (including Drill 8 at `26°`).
   - **Gate 2 — Persistence & Contract Tests**:
     - Lossless `leaffish_settings_v2 -> v3` migration lighting up `ambienceEnabled`, `roomPresenceEnabled`, and `cameraPresenceEnabled` once while preserving `soundEnabled: false` mutes, equipped cues, venue, and explicit post-v3 opt-outs.
   - **Gate 3 — Live Browser E2E, Visual & WebGL Memory Stress Test**:
     - Cycle all 5 **Venues** × 4 `FeltTheme`s across 10 loops (`200` transitions / cached hits) and open/close `Cue Rack`, asserting bounded `renderer.info.memory.geometries` and `textures` (zero unbounded WebGL RT/texture leaks) and inspecting live screenshots across all 5 Venues.
   - **Gate 4 — Cross-Platform Production Build**:
     - Clean `bun run build` bundle + macOS Swift 6 `WKWebView` app build (`./scripts/build-mac-app.sh 1.3.0`) and Tauri v2 configuration parity check.

3. **Research & Prototype Branch Archival Policy**
   - Preserve remote branches `research/cushion-hop-and-cloth-nap`, `research/stroke-acoustics-and-living-venues`, `prototype/bank-hop-rack-nap`, `prototype/tactile-stroke-feel`, and `prototype/living-venue-atmosphere` permanently as primary-source artifacts; never merge throwaway prototype shells into `main`.
