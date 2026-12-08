---
id: WF-02
title: VP4 Sighting, Stroke Fidelity, Practice & Career Benchmarks
parent: ../map.md
status: closed
assignee: ResearchVP4Design
label: wayfinder:research
blocked_by: []
---

## Question

What are the concrete design patterns, controls, and documented player pain points in **Virtual Pool 4** (Celeris manuals, patch notes, and community guides) across:
1. **Target-Ball Sighting & camera choreography** (how VP4 lets players inspect the potting line behind an object ball, lock/unlock aim, and watch/replay completed shots)?
2. **Stroke Straightness & Chalk Wear mechanics** (how VP4 maps lateral mouse drift during forward stroke delivery into tip-offset/aim error, how many shots chalk lasts before raising miscue risk, and how players trigger chalking)?
3. **Practice Sandbox, Undo/Retry & Drills** (ball placement/tracking UX, shot undo/retry loop, and classic drill categories)?
4. **Race Match, AI Opponent Personas & Career Ladder** (typical match lengths, how AI skill profiles differ beyond raw accuracy noise, shot clock conventions, and key match statistics tracked)?

Capture primary-source citations (VP4 official manual, Celeris docs, and verified player references) in `docs/research/vp4-ux-practice-and-career-benchmarks.md`.

## Resolution

Full findings with primary-source citations: [VP4 Sighting, Stroke, Practice & Career Benchmarks](../../research/vp4-ux-practice-and-career-benchmarks.md)

- **Sighting**: VP4 keeps aim modal (`A` stance); all excursions are momentary peeks (`W` walk-back, `X` overhead, `Y` user-saved view) or `V` view-mode that re-pivots a yellow-torus view center onto any ball — aim line is never perturbed, `A` always restores stance. LeaffishPool should add a spring-loaded target-ball sight pivoting on the object ball down the potting line.
- **Replay**: `R` replays last shot, `+`/`-` step replay rate 1/32×…1×, camera free during replay, `Ctrl-0` saves a shot; deterministic re-simulation, no scrub bar needed.
- **Stroke**: power = best-fit of forward mouse velocity (configurable Velocity Best-Fit / Fit Time / Accum Time), calibrated via a counts-per-inch Auto-Set wizard; lateral drift graded only during forward delivery; Rotate/Rotate-Slew split mirrors our Shift/Alt multipliers. `computeVP4StrokeSpeed` already matches the model.
- **Chalk**: manual chalk key; off-center strikes wear chalk and open a probabilistic miscue band inside the hard 0.78R edge; gate by Realism Preset (Club auto / Pro Sim manual / Hardcore steep wear).
- **Practice**: free ball placement, `U` Undo resets the pre-shot layout (one-deep), `R` replay, named saved setups, drill ladder (aim, stun/draw/follow, thin cuts, banks/kicks, safeties, break) with tracking-line aid levels.
- **Career**: two tracks — Hustler money ladder (5–6 venues × distinct table conditions × named room bosses, race-to-5 boss matches, rating-based frame handicaps, bankroll) and Pro Tour brackets with statistics/rankings screens and achievement flashes. AI personas = tier skill × risk appetite × human-like execution failure (top AI occasionally miscues on ambitious shots) × named identity; shot clock is a tournament match option, off in practice/hustler play; stats tracked: pot %, safeties, Break & Run, high run, bankroll, rating.
