---
id: WF-05
title: Realism Presets, Stroke Straightness & Chalk Wear Contract
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - WF-02 (VP4 Sighting, Stroke Fidelity, Practice & Career Benchmarks)
---

## Question

How should the three **Realism Presets** (`Club`, `Pro Sim`, `VP4 Hardcore`) and their individual toggle overrides be defined across:
1. **Stroke Straightness**: How lateral mouse drift during forward VP4 push-pull delivery maps to aim/tip deviation (deadzone, scaling curve, visual feedback after the shot, and behavior in Charge Bar mode).
2. **Chalk Wear**: Shot-count wear rate by tip offset, miscue probability ramp, manual vs optional auto-chalk trigger, and minimal unobtrusive HUD cueing.
3. **Aim Assist & Target Halo Caps**: Which aiming aids and cloth target rings are allowed or capped per preset, and how overrides interact with Career/Stats eligibility.


## Resolution

### Locked Decision
1. **Three-Tier Realism Presets (`club` / `pro_sim` / `vp4_hardcore`) + Custom Overrides**:
   - **Club (`club`, default)**: Stroke Straightness `off`; Chalk Wear `auto` (every shot); Double-Hit `warn_only` (HUD alert without foul); Aim Assist cap `full`; 3D target halos `on`.
   - **Pro Sim (`pro_sim`)**: Stroke Straightness `mild` (deadzone `±7°`, max yaw deviation `±1.2°`); Chalk Wear `manual` (`K` key, standard wear); Double-Hit `strict` (foul enforced); Aim Assist cap `ghost` (disables full 2-stage track); 3D target halos `on` (toggleable).
   - **VP4 Hardcore (`vp4_hardcore`)**: Stroke Straightness `strict` (deadzone `±3.5°`, max yaw deviation `±2.5°`); Chalk Wear `manual_steep` (`×1.4` wear rate); Double-Hit `strict`; Aim Assist cap `off`; 3D target halos `off` by default (HUD text/ball strip remains).
   - Quick Match & Practice Sandbox allow arbitrary individual overrides (displayed as `Custom` / `自定义`); high-tier Career Ladder events enforce a minimum Realism Preset floor (mapped in [Race Match, Named AI Personas & Career Ladder Design](./09-race-match-ai-personas-and-career.md)).
2. **Stroke Straightness Sampling & Transparent Feedback**:
   - Graded **only during the final forward stroke delivery** in `vp4_stroke` mode (practice feathers and backswing are never penalized and never alter aim).
   - Lateral drift `|dx / dy|` within the preset deadzone produces zero error; excess lateral drift smoothly maps to both slight yaw deflection and unintended horizontal `tipX` shift.
   - Show a compact `1.8 s` post-strike telemetry badge above the spin widget (e.g., `直度 98%` or `出杆偏右 +0.6°`) so execution errors are clearly distinguishable from physics behavior.
   - `charge_bar` mode is exempt from lateral stroke penalties (no artificial RNG wobble).
3. **Visual Chalk Wear & Manual Chalking (`K` Key)**:
   - Fresh chalk (`100%`) keeps the miscue-safe radius at `0.78R`. Each strike depletes chalk based on tip offset (center `-8%`, medium spin `-16%`, extreme spin `-28%`; `×1.4` in `vp4_hardcore`).
   - Below `45%` chalk, the dashed safe-strike circle on the bottom-right 2D cue-ball tip widget visibly shrinks toward center (down to `0.42R`) and shifts amber/red, transparently exposing miscue risk on off-center English while center-ball strikes stay safe.
   - Pressing `K` (or clicking the chalk cube icon beside the tip widget) plays a crisp `~0.4 s` chalking animation/sound and restores `100%` chalk.