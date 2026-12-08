---
id: WF-01
title: 3D Pocket Acceptance, Shelf Physics & Cue Shaft Benchmarks
parent: ../map.md
status: closed
assignee: ResearchPocketPhysics
label: wayfinder:research
blocked_by: []
---

## Question

What are the authoritative real-world and Virtual Pool 4 physical benchmarks for:
1. **Pocket Acceptance, Slate Shelf Depth, Lip Hang, and Spit-Out** across Chinese 8-Ball (CBSA rounded jaws), American 9-Ball (WPA angled jaws), and 12ft Snooker (WPBSA rounded jaws) — specifically shelf depth, jaw angle, pocket drop lip curvature, and the speed/angle thresholds that produce realistic lip hangs vs high-speed spit-outs?
2. **Table Condition ranges** (fast tournament worsted cloth vs slower club napped cloth `muRoll`/`muSlide`, cushion restitution `eCushion`, and tight pro vs standard pocket mouths)?
3. **Cue Kit physical parameters** (Play Cue vs Break Cue vs Jump Cue mass, tip hardness / restitution, and low-deflection vs standard maple shaft squirt coefficients) and **Double-Hit** geometric/timing criteria when balls are close or nearly frozen?

Capture primary-source citations (Dr. Dave Alciatore / Colorado State billiards physics, Mathavan et al., WPA/WPBSA/CBSA equipment specifications, and Celeris VP4 technical notes) in `docs/research/pocket-physics-and-cue-benchmarks.md`.

## Resolution

Full report: [Pocket Physics & Cue Benchmarks](../../research/pocket-physics-and-cue-benchmarks.md)

- **WPA pocket geometry (9-Ball)**: corner mouth 114.3–117.5 mm, side 127.0–130.2 mm, jaw cut 142°/104° ±1°, vertical back-draft 12–15°, corner shelf 25.4–57.2 mm, side shelf 0–9.5 mm, jaw facings harder rubber than cushions.
- **Snooker (WPBSA)**: 3569×1778 mm bed, 52.5 mm balls, pockets certified by authorized rounded-jaw templates (industry ≈ 86–89 mm mouths); **Chinese 8-Ball (CBSA/Heyball)**: 9ft table with tight rounded jaws ≈ 84–90 mm — both modeled correctly by our `rounded` jaw profile.
- **Lip Hang vs Spit-Out**: pocket acceptance is speed/angle dependent — slow shots gain up to ~15 mm effective target offset off the rail (corner), fast off-center entries rattle out on hard jaw facings (e ≈ 0.85–0.9); lip hang occurs ≲ 0.3 m/s at the shelf lip and needs a 3D roll-over torque test, not a radial drop check.
- **Table Condition bands**: `muSlide` 0.15–0.40 (worsted 0.15–0.20, club nap 0.25–0.40), `muRoll` 0.005–0.015, `eCushion` 0.6–0.9 (tournament 0.8–0.9); pro-tight vs standard mouths anchored by Dr. Dave's TDF (PSF/PAF/PLF) tables.
- **Cue Kit**: Play cue 18–21 oz leather tip COR 0.71–0.75; break cue phenolic COR 0.81–0.87 (+17% break energy); jump cue ≈ 9–12 oz short/light/stiff; squirt ≈ 2.5° standard maple vs ≈ 1.8° LD shaft.
- **Double-Hit criterion**: foul iff `v_cb · t_tip > gap` (tip still on CB at ball contact, t_tip ≈ 1 ms leather / 0.6 ms phenolic) unless balls declared frozen; elevation + speed is the legal escape; forward-of-tangent CB motion is the behavioral detector.
