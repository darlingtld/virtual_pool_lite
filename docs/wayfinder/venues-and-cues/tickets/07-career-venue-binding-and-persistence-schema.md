---
id: career-venue-binding-persistence-schema
title: Career Tour Venue Binding, Persistence & Hot-Swap Contract
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./03-five-venue-art-direction-and-lighting-spec.md (Five-Venue Art Direction, Backdrops & Lighting Specification)
  - ./04-cue-model-catalog-physics-craft-spec.md (Eight-Cue Model Catalog, Craft Visuals & Physics Spec)
---

## Question

How should **Venue** and **Cue Model** selections persist in `GameSettings` (`leaffish_settings_v2`), integrate with the four **Career Tour** stops, and safely hot-swap during live matches without leaking GPU memory or mutating physics state?

Specifically decide:
1. Exact additive fields in `GameSettings` (`venueId`, `equippedCues: { poolPlay, snookerPlay, breakCue, jumpCue }`) with lossless migration defaults for existing v2 saves.
2. Career Tour Venue binding: which Venue each of the 4 stops in `CAREER_TOUR_STOPS` defaults to, and whether Career stops override the player's free-play Venue temporarily without overwriting their saved Quick Match preference.
3. Mid-frame hot-swap invariants: rebuilding room geometry/lighting/PMREM and cue mesh while a frame is in progress (including `SIMULATING`, `AIMING`, and `LOBBY` resume paths) with strict Three.js geometry/material/texture disposal.
4. Preview-vs-active isolation in the Mode Entry Lobby (switching Venues in cold-boot Lobby vs mid-game Lobby).

## Resolution

### Locked Specification

1. **Career Tour Venue Binding & Session-Scoped Override (`activeVenueOverride`)**
   - Add `venueId: VenueId` to `CareerStopSpec` in `src/match/careerTour.ts`:
     - Stop 1 (`walnut_hall` · 街角胡桃木球馆) → `walnut_parlor`
     - Stop 2 (`city_open` · 城市 9 球公开赛) → `brick_pool_hall`
     - Stop 3 (`national_masters` · 全国大师邀请赛) → `skyline_loft`
     - Stop 4 (`crucible_final` · 斯诺克克鲁斯堡决赛) → `crucible_arena`
     - (`timber_studio` remains freely selectable across Quick Match, Local 2P, Practice Sandbox, and Drills.)
   - Launching a Career stop applies `this.activeVenueOverride = stop.venueId` for the session **without overwriting** `this.settings.venueId`, and keeps the player's own equipped `CueModel` loadout. Returning to Quick Match / Practice / Drills / Lobby clears `activeVenueOverride = null` and restores `this.settings.venueId`.

2. **Lossless `leaffish_settings_v2` Schema Extension & Validation**
   - Extend `GameSettings` in `src/types/game.ts` in place (no storage key bump):
     - `venueId: VenueId` (default `'walnut_parlor'`)
     - `equippedCues: EquippedCueLoadout` (`{ poolPlay, snookerPlay, breakCue, jumpCue }`, defaults `{ poolPlay: 'classic_maple', snookerPlay: 'ash_heritage', breakCue: 'thunder_break', jumpCue: 'aero_jump' }`)
   - `loadSettings()` merges existing v2 data and validates `venueId` plus each slot of `equippedCues` against the canonical catalog registries, falling back per-field to defaults on missing/unknown IDs so existing saves migrate with zero data loss.

3. **Zero-Disruption Mid-Frame Hot-Swap Invariants**
   - **Venue / Felt hot-swap**: rebuilds `roomRoot`, `lampFixtureRoot`, `lightingRoot`, `envTexture` (disposing prior GPU geometries, materials, and PMREM render targets), updates table cabinet/hardware/felt materials, and triggers `sound.setVenue(venueId)` (`0.45 s` crossfade). Strictly preserves `PhysicsWorld.balls`, `RuleEngine` scores/groups/fouls, `RaceMatchState`, `ShotClock`, and `PracticeManager` undo snapshots.
   - **Cue Model hot-swap**: immediately updates `CueStickMesh`, live `AimAssistOverlay` deflection calculation, HUD safe-tip ring radius (`computeEffectiveSafeTipRadius`), and `SoundEngine` strike timbre family for the next strike without resetting frame state or `chalkLevel`.

4. **Lobby Venue Preview Rule (Cold Boot & Mid-Game)**
   - Unlike `mode` switches (which stay preview-only during an active match to avoid wiping balls), selecting any Venue from the Lobby top strip **immediately hot-swaps** the live 3D room, lighting, cabinet finish, and ambience in both cold-boot and mid-game Lobby states, allowing `Resume (Esc)` to continue the active frame right inside the newly selected Venue.
