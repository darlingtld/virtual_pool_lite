---
id: hud-settings-and-persistence-surface-spec
title: HUD, Settings & Persistence Surface for Feel & Atmosphere
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./04-cushion-dwell-vertical-hop-and-cloth-nap-physics-spec.md (Bank Shortening, Vertical Ball Hop & Cloth Nap Physics Model)
  - ./05-tactile-stroke-kinematics-follow-through-and-camera-presence-spec.md (Tactile Stroke Kinematics, Follow-Through & Camera Presence Specification)
  - ./06-spin-friction-polyphonic-break-and-spatial-venue-acoustics-spec.md (Spin-Aware Friction, Polyphonic Break & Spatial Venue Acoustics Spec)
  - ./07-baked-reflections-volumetric-lamps-and-living-venue-atmosphere-spec.md (Scene-Baked Reflections, Volumetric Lamps & Living Venue Atmosphere Spec)
---

## Question

Now that the physics, stroke feel, acoustics, and living-venue atmosphere specifications are locked across [Bank Shortening, Vertical Ball Hop & Cloth Nap Physics Model](./04-cushion-dwell-vertical-hop-and-cloth-nap-physics-spec.md), [Tactile Stroke Kinematics, Follow-Through & Camera Presence Specification](./05-tactile-stroke-kinematics-follow-through-and-camera-presence-spec.md), [Spin-Aware Friction, Polyphonic Break & Spatial Venue Acoustics Spec](./06-spin-friction-polyphonic-break-and-spatial-venue-acoustics-spec.md), and [Scene-Baked Reflections, Volumetric Lamps & Living Venue Atmosphere Spec](./07-baked-reflections-volumetric-lamps-and-living-venue-atmosphere-spec.md), how should their player-facing controls, **Realism Preset** bindings, **Cloth Burnish** lifecycle, and `localStorage` persistence schema be exposed cleanly without bloating `MenuModal` or HUD?

Resolve and lock decisions for:
1. **Compact Settings & Realism Preset Surface (`MenuModal` & `GameSettings`)**: Which granular toggles/options belong in the Settings tab (e.g., **Room Presence** visual atmosphere toggle, stereo **Venue Ambience** default-on migration vs preserving existing user opt-outs, camera motion/impulse comfort toggle, and Snooker **Cloth Nap** override alongside `Club` / `Pro Sim` / `VP4 Hardcore` preset defaults).
2. **Cloth Burnish Lifecycle Across Matches, Practice Undo & Manual Wipe**: Exact rules for when accumulated **Cloth Burnish** persists (across frames of a **Race Match**?) vs resets (new match, **Venue**/**FeltTheme** switch, **Drills**, Practice `U` Undo snapshot vs manual "Brush Cloth / 刷拭台呢" action).
3. **Lossless `leaffish_settings` Schema Migration**: Upgrading existing `v1.2.5` (`leaffish_settings_v2`) saved preferences cleanly so new default-on **Room Presence** features light up for players without clobbering their saved cues, venue, language, or explicit sound mute state.

## Resolution

### Locked Specification

1. **`GameSettings` Additions & `Realism Preset` Binding (`src/types/game.ts` & `src/physics/cueKit.ts`)**
   - Add three typed fields to `GameSettings`:
     - `snookerNapMode: 'off' | 'standard' | 'tournament'` (`0` / `0.00085` / `0.0012` lateral **Cloth Nap** drift in Snooker; ignored on worsted pool tables).
     - `roomPresenceEnabled: boolean` (default `true`; toggles volumetric lamp cones, 128 GPU dust motes, incremental **Cloth Burnish** stamping, and subtle 5-venue lighting/backdrop micro-motion while keeping scene-baked PMREM reflections, 24% bed vignette, and wood/leather normals active).
     - `cameraPresenceEnabled: boolean` (default `true`; motion-comfort toggle controlling `±1.1 mm` idle stance breathing and post-contact `t > 0` strike/break camera micro-impulse).
   - Bind `snookerNapMode` into `REALISM_PRESETS`:
     - `club`: `snookerNapMode = 'off'`
     - `pro_sim`: `snookerNapMode = 'standard'`
     - `vp4_hardcore`: `snookerNapMode = 'tournament'`
     - Manually changing `snookerNapMode` sets `realismPreset = 'custom'` just like `strokeStraightness` and `chalkWearMode`.

2. **Zero-Bloat `MenuModal` & Practice HUD Integration (`src/ui/MenuModal.ts` & `src/ui/HudOverlay.ts`)**
   - **Audio & Presence Row**: expand the existing bottom row (`物理音效与空间临场` / `Audio & Presence`) into 4 compact toggle pills:
     - `音效:开/关` (`SFX:On/Muted`)
     - `环境音:开/关` (`Amb:On/Off`)
     - `空间氛围:开/关` (`Atmo:On/Off` -> `roomPresenceEnabled`)
     - `镜头动感:开/关` (`CamMotion:On/Off` -> `cameraPresenceEnabled`)
   - **Realism Overrides Row**: add compact `顺逆毛:关 / 标准 / 赛级` (`Nap:Off / Std / Pro` -> `snookerNapMode`) alongside `直度` / `巧粉` / `连击` / `光环`.
   - **Practice Sandbox Brush Action**: add a compact `🧹 刷台` / `Brush` button on the Practice Sandbox top pill bar (`HudOverlay.ts`) invoking `lounge.resetClothBurnish()` on demand.

3. **`Cloth Burnish` Match & Session Lifecycle**
   - **Persists across frames within a `Race Match`**: in a Race to 3/5/7/9, **Cloth Burnish** marks accumulate continuously from frame 1 through the deciding frame, visually chronicling the match.
   - **Resets automatically** on: starting a new match (from Lobby, Quick Match `Start New Frame`, or Career Tour stop), switching `venueId` or `feltTheme`, starting/switching any curated **Drill**, or clicking `Brush` in Practice Sandbox.
   - **Practice `U` Undo**: preserves the current `bedPatinaMap` canvas without re-baking a `1024x512` texture on every undo keystroke, keeping `U` instant (`< 1 ms`).

4. **Lossless One-Time `leaffish_settings_v2 -> leaffish_settings_v3` Migration (`GameApp.ts`)**
   - Bump `SETTINGS_KEY` to `'leaffish_settings_v3'` (`LEGACY_V2_SETTINGS_KEY = 'leaffish_settings_v2'`, `LEGACY_V1_SETTINGS_KEY = 'leaffish_pool_settings_v1'`).
   - On startup:
     - If `'leaffish_settings_v3'` exists, parse and sanitize all fields verbatim (respecting any user opt-out of `ambienceEnabled`, `roomPresenceEnabled`, or `cameraPresenceEnabled`).
     - Else if `'leaffish_settings_v2'` (or `'leaffish_pool_settings_v1'`) exists, migrate all saved preferences (`mode`, `opponentType`, `aiDifficulty`, `aiPace`, `raceTo`, `breakFormat`, `shotClockEnabled`, `feltTheme`, `venueId`, `equippedCues`, `tableCondition`, overrides, `realismPreset`, `strokeMode`, `aimAssist`, `sensitivity`, `soundEnabled`, `language`) losslessly while initializing `ambienceEnabled: true`, `roomPresenceEnabled: true`, `cameraPresenceEnabled: true`, and `snookerNapMode` from the active `realismPreset` (`'off'` for `club`, `'standard'` for `pro_sim`/`custom`, `'tournament'` for `vp4_hardcore`), then persist to `'leaffish_settings_v3'`.
