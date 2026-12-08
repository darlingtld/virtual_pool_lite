---
id: WF-13
title: Phased Implementation & Verification Handoff Plan
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - WF-11 (HUD, Keymap & Menu Information Architecture Consolidation)
  - WF-12 (3D Pocket Chute, Chalking & Lounge Ambience Audio Spec)
---

## Question

With every design decision locked across `WF-01` through `WF-12`, what is the exact phased engineering execution plan, file-level module ownership, `localStorage` schema versioning, prototype archival plan (`prototype/wf-03-*` & `prototype/wf-06-*`), performance budget (`240Hz` physics + `120Hz` macOS rendering), and automated + visual verification matrix to hand off for implementation?

## Resolution

### Locked Implementation Handoff Plan
1. **Four Shippable Milestones (each producing a verified, signed `LeaffishPool.app`)**:
   - **Milestone 1 — Authentic Table & Pocket Physics (`WF-03`, `WF-04`, `WF-12a`)**:
     - Files: `src/types/game.ts`, `src/physics/tableSpecs.ts`, `src/physics/cushionGeometry.ts`, `src/physics/PhysicsWorld.ts`, `src/render/LoungeScene.ts`, `src/audio/SoundEngine.ts`, `src/rules/Chinese8BallEngine.ts`, `src/rules/NineBallEngine.ts`, `src/rules/SnookerEngine.ts`, `src/ui/HudOverlay.ts`, `src/GameApp.ts`.
     - Deliverables: 3D ballistic drop-lip / Lip Hang / Spit-Out + visible 3D fall to `y <= -75 mm`, jaw/liner/pocket-chute multi-ball acoustics, 3 Table Condition presets (`club`/`tournament`/`pro_tight`) + 2 semantic overrides, Double-Hit hazard & pre-strike warning, `Frozen Ball` vs Snooker `Touching Ball`.
   - **Milestone 2 — VP4 Tactile Feel, Sighting, Replay & Cue Kit (`WF-05`, `WF-06`, `WF-07`, `WF-12b`)**:
     - Files: `src/input/CueController.ts`, `src/physics/PhysicsWorld.ts`, `src/render/CameraRig.ts`, `src/render/CueStickMesh.ts`, `src/audio/SoundEngine.ts`, `src/ui/HudOverlay.ts`, `src/GameApp.ts`, `src/styles.css`.
     - Deliverables: 3 Realism Presets (`club`/`pro_sim`/`vp4_hardcore`) + custom overrides, forward-only Stroke Straightness + `1.8 s` telemetry badge, visual Chalk Wear (`K` key + scrape audio), Play/Break/Jump Cue Kit (`F` cycle + auto-break + `>=24°` jump prompt + Snooker ash-only), dual-mode `G` Target-Ball Sighting (`0.000°` aim lock), and `P` deterministic slow-mo Replay (`0.125×–1×`, Pocket-Cam, human + AI).
   - **Milestone 3 — Practice Sandbox, Undo/Retry & 9 Curated Drills (`WF-08`)**:
     - Files: new `src/practice/PracticeManager.ts`, `src/practice/drills.ts`, plus updates to `src/render/LoungeScene.ts` (3D target landing zones), `src/input/CueController.ts` (`L`/`U`), `src/ui/HudOverlay.ts`, `src/GameApp.ts`.
     - Deliverables: `L` overhead free ball editor, 10-step `U` Undo/Retry stack preserving pre-shot aim/spin/elevation/cue, 20-slot local + JSON saved setups, 9 curated Drills with 3D cloth target rings and 3-star mastery.
   - **Milestone 4 — Race Match, 8 Named AI Personas, Career Ladder, Stats, Shot Clock & 4-Tab Hub (`WF-09`, `WF-10`, `WF-11`, `WF-12c`)**:
     - Files: `src/ai/ShotPlanner.ts`, `src/ai/AIPlayer.ts`, new `src/career/CareerManager.ts`, `src/career/personas.ts`, `src/ui/MenuModal.ts` (4-Tab Hub), `src/ui/HudOverlay.ts`, `src/audio/SoundEngine.ts`, `src/GameApp.ts`, `src/styles.css`.
     - Deliverables: Race to `1/3/5/7` + auto-resume, 8 bilingual tactical AI personas (incl. `humanErrorChance`), T1–T4 Career Ladder + grounded Cue Kit & trophy unlocks, Match & Lifetime Stats, Shot Clock (`Y` `+30s`), warm-gold Milestone Callouts, opt-in Lounge Ambience, and 4-Tab `MenuModal` Hub.
2. **Prototype Archival & Lossless `localStorage` Migration**:
   - Before merging M1 / M2 into `main`, commit `src/physics/PROTOTYPE-pocket-acceptance.html` and `src/render/PROTOTYPE-sighting-and-replay.html` onto throwaway branches (`prototype/wf-03-pocket-acceptance`, `prototype/wf-06-sighting-and-replay`) and remove the throwaway HTML shells from `main`.
   - Version persistence keys (`leaffish_settings_v2`, `leaffish_stats_v2`, `leaffish_career_v1`, `leaffish_setups_v1`, `leaffish_active_match_v1`) with automatic non-destructive migration from existing v1 `settings`/`stats`.
3. **Mandatory Per-Milestone Verification Gate & Performance Budget**:
   - Unit suite (`bun run test`): deterministic coverage for Lip Hang, same-line fast Spit-Out vs slow drop, Double-Hit & Snooker Touching Ball, Stroke Straightness & Chalk Wear, Cue Kit profiles, Replay determinism & live-state isolation, 10-step Undo stack, AI persona tactical differentiation, and Race break rotation.
   - Static + production build (`bun run typecheck && bun run build`): zero TS errors, clean relative bundle.
   - Browser visual check: `1280×800` & `1440×900` HUD zero-overlap screenshots + zero WebGL/console errors.
   - Native macOS build (`./scripts/build-mac-app.sh` + `codesign --verify --deep --strict`): `240Hz` physics `< 2 ms/frame`, smooth `120Hz` rendering.
