---
id: cue-model-catalog-physics-craft-spec
title: Eight-Cue Model Catalog, Craft Visuals & Physics Spec
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./02-cue-materials-craft-and-feel-benchmarks.md (Cue Shaft Materials, Craftsmanship & Playability Benchmarks)
---

## Question

What are the exact eight **Cue Models** in the initial catalog (4 pool Play Cues, 2 Snooker Play Cues, 1 Break Cue, 1 Jump Cue), and what is the locked contract pairing each model's visual craftsmanship with its physical simulation parameters?

Specifically decide:
1. Canonical bilingual (ZH/EN) names, compatible **Cue Kit** slot (`play_cue` / `break_cue` / `jump_cue`), and legal rule-set compatibility (`chinese8` / `nineBall` vs `snooker`).
2. Visual craft recipe per model for `CueStickMesh.ts` (tip color, ferrule material/length, shaft wood/carbon finish, joint collar, forearm inlays/points, grip wrap style, butt cap).
3. Subtle, authentic physical profile deltas (`squirtRadPerNorm`, `maxSafeTipR`, `chalkWearMult`, `speedScale`, `jumpMinElevDeg`, `jumpVyBoost`) extending `src/physics/cueKit.ts` so every cue feels genuinely distinct without breaking balance or Realism Presets.
4. Default starter loadout per slot and how equipped models persist independently for Pool vs Snooker play cues.

## Resolution

### Locked Specification

1. **Eight-Cue Model Catalog (`CueModelId`) & Authentic Trade-Off Physics Contract**
   - All eight models unlock by default and carry subtle, authentic trade-offs between deflection (squirt), miscue-safe spin radius, chalk hold, and break speed (no pay-to-win power creep):

| Slot | Model ID | Name (ZH / EN) | Rulesets | Squirt (`deg`) | `maxSafeTipR` | `chalkWearMult` | `speedScale` | Tip / Timbre Family |
|---|---|---|---|---:|---:|---:|---:|---|
| `poolPlay` (default) | `classic_maple` | 经典硬枫木 / Classic Hard Maple | `chinese8`, `nineBall` | `2.40°` | `0.78` | `1.00` | `1.00` | Medium leather / `maple_crisp` |
| `poolPlay` | `heritage_inlay` | 绿松石手工镶嵌 / Turquoise Heritage | `chinese8`, `nineBall` | `2.20°` | `0.80` | `0.82` | `0.99` | Soft leather / `soft_thud` |
| `poolPlay` | `pro_ld_maple` | 层压低偏职业杆 / Pro Laminated LD | `chinese8`, `nineBall` | `1.80°` | `0.78` | `0.92` | `1.01` | Medium leather / `maple_crisp` |
| `poolPlay` | `carbon_revo` | 碳纤维大师杆 / Apex Carbon 15K | `chinese8`, `nineBall` | `1.45°` | `0.76` | `1.08` | `1.02` | Hard leather / `carbon_thock` |
| `snookerPlay` (default) | `ash_heritage` | 英式白蜡木传统杆 / Sheffield Ash Classic | `snooker` | `2.30°` | `0.79` | `0.90` | `1.00` | Medium leather / `ash_brass` |
| `snookerPlay` | `master_ebony_ash` | 乌木插角大师杆 / Crucible Master Splice | `snooker` | `1.90°` | `0.78` | `0.96` | `1.01` | Medium-hard leather / `ash_brass` |
| `breakCue` (default) | `thunder_break` | 酚醛重型冲球杆 / Thunder Phenolic Break | `chinese8`, `nineBall` | `2.80°` | `0.58` | `0.35` | `1.14` | Phenolic / `phenolic_crack` |
| `jumpCue` (default) | `aero_jump` | 碳纤短柄跳球杆 / Aero Carbon Jump | `chinese8`, `nineBall` | `2.40°` | `0.50` | `0.45` | `1.02` | Phenolic (`jumpMinElevDeg=20°`, `jumpVyBoost=1.45`) / `phenolic_crack` |

2. **Four-Slot Independent Equipment Loadout (`EquippedCueLoadout`)**
   - Player equipment persists as four independent slots: `equippedCues: { poolPlay, snookerPlay, breakCue, jumpCue }`.
   - Defaults: `{ poolPlay: 'classic_maple', snookerPlay: 'ash_heritage', breakCue: 'thunder_break', jumpCue: 'aero_jump' }`.
   - Entering a `snooker` match/practice/drill automatically equips `snookerPlay` and enforces WPBSA rules (`getLegalCuesForMode('snooker') === ['play_cue']`); returning to `chinese8` or `nineBall` restores `poolPlay`, `breakCue`, and `jumpCue` without overwriting `snookerPlay`.

3. **Hybrid Procedural 3D Craft Rendering Contract (Resolves Fog)**
   - **`CueStickMesh.ts` hybrid pipeline** (100% procedural, zero external textures/GLB):
     - **Cylindrical Canvas 2D PBR textures (cached per `CueModelId`)**: honey hard maple cathedral grain, birdseye maple + turquoise/ivory diamond inlays, radial spliced LD maple grain, matte black 15K carbon-fiber diagonal weave, straight-grain English ash with chevron arrows, hand-spliced 4-point ebony butt with colored veneers and brass maker nameplate, Irish linen cord wrap, and embossed leather wrap.
     - **True 3D segmented geometry**: domed cue tip, ferrule (ivory / thin white vault / black phenolic / `9.5 mm` or `9.2 mm` machined brass), metallic joint collar (brass / brushed silver / quick-release chrome), decorative trim rings, and rubber butt bumper.
   - Shared mesh builder supports both live table play (`CueStickMesh`) and close-up interactive 3D Cue Rack inspection without duplicating visual definitions.
