---
id: WF-04
title: Table Condition Presets & Double-Hit Foul Specification
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - WF-01 (3D Pocket Acceptance, Shelf Physics & Cue Shaft Benchmarks)
---

## Question

What exact **Table Condition** presets and controls should players have (e.g., Tournament Fast vs Club Standard cloth speed, Standard vs Tight Pro pockets, lively vs standard cushions), and how should **Double-Hit** fouls be detected, prevented (via automatic cue elevation guidance when cue ball and object ball are within close proximity), and adjudicated across Chinese 8-Ball, 9-Ball, and Snooker?

## Resolution
### Locked Decision
1. **Table Condition Presets & High-Level Overrides**:
   - Expose **3 primary presets** across Chinese 8-Ball, American 9-Ball, and 12ft Snooker (and bind per-venue conditions later in Career Ladder):
     - **Club Slow (`club`)**: cloth `muRoll ×1.28`, `muSlide ×1.25`; cushion `eCushion -0.05`; pockets wider & shallower (`nineBall`: mouth `+8 mm`, corner shelf `-8 mm`; `chinese8`/`snooker`: mouth `+3 mm`, corner shelf `-5 mm`; `eJaw -0.04`).
     - **Tournament Standard (`tournament`, default)**: existing `TABLE_SPECS` cloth/cushion values paired with the `WF-03` standard 3D pocket baseline (corner shelves `44 / 36 / 34 mm`, `eJaw 0.88 / 0.86 / 0.85`).
     - **Pro Tight (`pro_tight`)**: fast new cloth `muRoll ×0.80`, `muSlide ×0.85`; lively rails `eCushion +0.04` (capped at `0.88`); tight deep pockets (`nineBall`: corner mouth `102 mm`, shelf `+8 mm`; `chinese8`/`snooker`: mouth `-4 mm`, shelf `+6 mm`; `eJaw +0.03`).
   - **Secondary Overrides (no raw friction sliders)**: allow optional independent selection of **Cloth Speed** (`Slow` / `Standard` / `Fast`) and **Pocket Tightness** (`Club` / `Standard` / `Pro Tight`) in settings and Practice Sandbox.
2. **Double-Hit Detection, Pre-Strike HUD Warning & Enforcement**:
   - **Hazard zone**: `0.5 mm < gap <= 15 mm` between cue ball and first-aimed object ball AND aim angle within `< 42°` of the ball-to-ball center line (thin cuts `>= 42°` are legally exempt).
   - **Safe elevation threshold**: `minSafeElevDeg = 42 * (1 - gap / 15mm)` (e.g., `1 mm` gap → `>= 39°`, `10 mm` gap → `>= 14°`).
   - **Pre-strike HUD warning**: whenever aiming inside the hazard zone below `minSafeElevDeg`, show a live warning pill (`⚠ 连击风险：按 B 抬杆至 ≥XX° 或偏切出杆` / `Double-Hit Risk: Elevate ≥XX° (B) or cut away`).
   - **Adjudication & physics**: if struck flat inside the hazard zone below `minSafeElevDeg` (and enforcement is enabled by the active Realism Preset — exact preset toggle deferred to [Realism Presets, Stroke Straightness & Chalk Wear Contract](./05-realism-presets-stroke-straightness-chalk.md)), flag `ShotEvents.doubleHit = true`, apply secondary forward tip-follow impulse to the cue ball, and award standard foul penalty per mode.
3. **Frozen Ball vs. Snooker Touching Ball Rules (`gap <= 0.5 mm`)**:
   - **Chinese 8-Ball & American 9-Ball (`Frozen Ball`)**: shooting into or away from a frozen object ball is never a Double-Hit foul; normal post-contact cushion/pot requirements still apply.
   - **Snooker (`Touching Ball`)**: when the cue ball touches a ball on (`gap <= 0.5 mm`), display a clear `贴球 (Touching Ball)` HUD badge; player must strike away without moving the touching ball and is automatically credited with legal first contact on that ball (moving the touching ball triggers a Push/Double-Hit foul).
