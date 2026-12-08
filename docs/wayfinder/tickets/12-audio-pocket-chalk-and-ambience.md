---
id: WF-12
title: 3D Pocket Chute, Chalking & Lounge Ambience Audio Spec
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by: []
---

## Question

How should `src/audio/SoundEngine.ts` evolve (staying 100% procedural Web Audio with zero external sample dependencies) to match the newly locked physical and career systems?
1. **3D Pocket & Jaw Acoustics**: Distinct transients for hard jaw-facing rattle (`eJaw`), back-liner thud, 3D fall into leather basket, and multi-ball clack inside the pocket chute when balls are already pocketed.
2. **Tactile & Pace Cues**: Realistic grainy chalk-on-leather scrape (`K` key), subtle mechanical 5-second Shot Clock tick, and restrained lounge chime / soft club applause on Milestone Callouts (`Break & Run`, `Century 100+`, `Tournament Champion`).
3. **Optional Room Ambience Bed**: Whether to include an optional ultra-subtle private walnut lounge ambient room tone (and independent SFX / Ambience toggles or volume balance).

## Resolution

### Locked Decision
1. **3D Pocket Acoustics & Cue Tip Timbre (100% Procedural Web Audio)**:
   - **Hard Jaw-Facing Rattle (`jaw`)**: crisp mid-high rigid transient (`1.1–2.4 kHz`) distinct from low K66 rail thud so high-speed rattle/spit-out sounds unmistakable.
   - **Back-Liner Thud (`liner`)**: damped broadband leather/rubber low thud (`120–380 Hz`) distinguishing deep liner impacts from jaw grazes.
   - **Pocket Chute Multi-Ball Clack (`pocket`)**: on `y <= -75 mm` settlement, play leather basket drop; if that pocket already holds previously potted balls, layer 1–2 spatially attenuated phenolic chute clacks (`+90 ms` / `+170 ms`).
   - **Cue Tip Differentiation**: `break_cue` and `jump_cue` add a crisp high-frequency phenolic snap transient distinct from `play_cue`'s warmer leather contact.
2. **Tactile & Pace Cues**:
   - **Chalk Application (`K` key)**: 2–3 short bandpass-filtered grainy friction strokes (`2.4–5.2 kHz`, total `~0.38 s`), strictly user-triggered on `K` / chalk icon.
   - **Shot Clock Final 5 s**: restrained mechanical watch tick once per second (final second pitched up one semitone).
   - **Milestone Callouts**: warm, subtle `~0.6 s` lounge harmonic chime for `Break & Run` / `50+` / `100+` / `Drill 3-Star`, plus soft filtered private-club applause envelope for `Tournament Champion`.
3. **Independent Opt-In Lounge Ambience**:
   - Split audio controls into `SFX` (default `on`) and `Lounge Ambience` (default `off`, `ambienceEnabled: false`) to guarantee zero unintended background hiss/noise; when opted in, synthesize a seamless low-level warm wood room tone (`~-36 dBFS`, zero HF hiss).
