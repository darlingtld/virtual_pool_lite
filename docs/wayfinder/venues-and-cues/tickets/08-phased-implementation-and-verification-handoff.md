---
id: phased-implementation-verification-handoff
title: Phased Implementation & GPU/Visual Verification Handoff
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./03-five-venue-art-direction-and-lighting-spec.md (Five-Venue Art Direction, Backdrops & Lighting Specification)
  - ./04-cue-model-catalog-physics-craft-spec.md (Eight-Cue Model Catalog, Craft Visuals & Physics Spec)
  - ./05-cue-rack-preview-and-venue-selection-ux.md (Venue Selector & 3D Cue Rack Preview UX Specification)
  - ./06-venue-ambience-and-cue-timbre-audio-spec.md (Venue Soundscapes & Cue Material Strike Timbre Spec)
  - ./07-career-venue-binding-and-persistence-schema.md (Career Tour Venue Binding, Persistence & Hot-Swap Contract)
---

## Question

Now that all five venue visuals, eight cue models, 3D Cue Rack & Lobby UX, procedural audio, and persistence/hot-swap contracts are locked, what is the exact phased implementation sequence, file ownership map, unit/browser verification gates, and WebGL memory/disposal stress check required to hand off this roadmap cleanly into engineering execution?

Specifically decide:
1. Milestone slicing (shippable, green-tested increments from core types/catalogs → 3D rendering & audio → Lobby & 3D Cue Rack UI → verification & release packaging).
2. Automated Vitest unit test additions (venue/cue catalog validation, lossless `leaffish_settings_v2` migration, Snooker ash-only cue enforcement, Career Tour `activeVenueOverride` isolation).
3. Live browser E2E & WebGL resource-leak verification gates (rapidly switching all 5 Venues and opening/closing `showCueRack` repeatedly while inspecting `renderer.info.memory.geometries` & `textures`, plus visual inspection across all 5 Venues and key Cue Models).

## Resolution

### Locked Implementation & Verification Handoff

1. **Three-Phase Implementation Plan & File Ownership**
   - **Phase 1 — Domain Catalogs, Physics & Lossless Persistence**
     - `src/types/game.ts`: Add `VenueId`, `CueModelId`, `CueTimbreFamily`, `EquippedCueLoadout`, and additive `venueId` / `equippedCues` fields on `GameSettings`.
     - `src/physics/cueKit.ts`: Implement the 8-model `CUE_MODELS` registry, `resolveCueModelProfile(modelId)`, `resolveActiveCueModel(cueType, mode, loadout)`, and lossless `sanitizeEquippedCues` / `sanitizeVenueId` validators.
     - `src/render/venueCatalog.ts` *(new)*: Authoritative metadata, lighting/fog/exposure, PMREM palette, and table cabinet/hardware finish registry for all 5 `VENUES`.
     - `src/match/careerTour.ts`: Bind `venueId` on all 4 `CAREER_TOUR_STOPS` (`walnut_parlor → brick_pool_hall → skyline_loft → crucible_arena`).
   - **Phase 2 — Procedural 3D Venues, Hybrid Cue Models & Procedural Audio**
     - `src/render/ProceduralTextures.ts`: Add cached procedural textures for brick, night skyline, vintage neon signs, washi shoji screens, Crucible scoreboards, 5 per-venue equirectangular PMREM environments, and cylindrical cue craft textures (maple/LD/15K carbon/chevron ash/spliced inlays/wraps).
     - `src/render/LoungeScene.ts`: Implement `setVenue(venueId)` rebuilding `roomRoot`, `lampFixtureRoot`, `lightingRoot`, `envTexture`, and venue-matched table woodwork/hardware (including parlor artwork + sconces, Crucible illuminated barriers + gantry glow, and timber studio bench + tokonoma spot) with strict geometry/material/PMREM disposal.
     - `src/render/CueStickMesh.ts`: Upgrade to shared hybrid procedural 3D cue builder supporting all 8 `CueModelId` models (reused by both live table play and the 3D Cue Rack stage).
     - `src/audio/SoundEngine.ts`: Implement `setVenue(venueId)` with 5 cached procedural room IRs (`0.26–0.92 s`) and `0.45 s` crossfaded ambience beds, 5-family `CueTimbreFamily` strike synthesis, and `previewCueStrike(timbre)`.
   - **Phase 3 — Lobby Venue Strip, 3D Cue Rack Preview & `GameApp` Hot-Swap Wiring**
     - `src/ui/CuePreviewStage.ts` *(new)*: Self-contained disposable 3D Cue Preview renderer (360° drag rotation + `full` / `tip` / `butt` focus presets + clean `dispose()`).
     - `src/ui/MenuModal.ts` & `src/styles.css`: Add 5-Venue quick-switch strip to Lobby and Settings, gold `Cue Rack` trigger buttons, and Variant A split-pane `showCueRack` showcase (4 slot tabs, 3D stage, 4 stat bars, strike timbre audition button, 4-column card grid, `< 760px` responsive stack).
     - `src/GameApp.ts`: Wire lossless `leaffish_settings_v2` load/validation, live Lobby Venue switching (both cold-boot and mid-game), zero-disruption mid-frame Venue & Cue hot-swaps (preserving balls/scores/undo/chalk), `activeVenueOverride` isolation for Career stops, `AimAssist` squirt sync, and context-aware `Esc` return.

2. **Automated Vitest Regression Suite (`tests/venues-and-cues.test.ts`)**
   - Validate all 5 `VENUES` and 8 `CUE_MODELS` contracts (squirt/safe-spin/chalk/power bounds and WPBSA Snooker ash-only legality).
   - Validate lossless `leaffish_settings_v2` migration and whitelist fallback on missing/unknown `venueId` or `equippedCues` slots.
   - Validate 4-stop Career Tour `venueId` progression and `activeVenueOverride` isolation.
   - Gate every phase on `bun run typecheck && bun run test`.

3. **Final Browser E2E, Visual & WebGL Memory Gates**
   - **Visual inspection**: Capture and inspect live WebGL screenshots of all 5 Venues (`LOBBY` + `AIMING`) and hero Cue Models (`classic_maple`, `heritage_inlay`, `carbon_revo`, `ash_heritage`) confirming crisp white cue-ball and aim-line contrast.
   - **WebGL leak stress test**: Cycle all 5 Venues 10 full loops and open/close `showCueRack` 5 times while asserting `renderer.info.memory.geometries` and `textures` stabilize without unbounded growth.
   - **Live E2E & build gate**: Verify mid-match Venue/Cue hot-swaps preserve ball positions & scores, Career stops auto-load themed Venues and restore saved `settings.venueId` on exit, and `bun run build` succeeds cleanly.
