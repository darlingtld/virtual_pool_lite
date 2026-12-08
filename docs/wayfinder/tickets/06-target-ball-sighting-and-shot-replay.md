---
id: WF-06
title: Target-Ball Sighting Camera & Shot Replay Experience
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:prototype
blocked_by:
  - WF-02 (VP4 Sighting, Stroke Fidelity, Practice & Career Benchmarks)
---

## Question

How should **Target-Ball Sighting** and **Shot Replay** behave and feel in first-person play without creating camera-control conflicts with aiming and stroke delivery?
1. **Target-Ball Sighting**: How the player picks or cycles an object ball to inspect from behind toward a pocket, whether aim stays locked during inspection, and how they smoothly return to chin-on-cue stance.
2. **Shot Replay**: How shot state/inputs are recorded deterministically (`PhysicsWorld` initial snapshot + `CueStrike`), what replay camera angles and slow-motion speeds (`0.25x` / `0.5x` / `1x`) are exposed, and when replay is accessible without slowing down normal turn cadence.

Prototype the sighting camera transition and deterministic replay controller so camera flow and feel are judged firsthand.

## Resolution

Validated interactive prototype: [PROTOTYPE-sighting-and-replay.html](../../../src/render/PROTOTYPE-sighting-and-replay.html) (throwaway HTML shell to be archived on branch `prototype/wf-06-sighting-and-replay` before implementation merge; `SightingReplayMachine` invariants lift into `src/render/CameraRig.ts`, `src/input/CueController.ts`, and `src/GameApp.ts`).

### Locked Decision
1. **Target-Ball Sighting (`G` Key Dual-Mode + Strict Aim Lock)**:
   - **Smart dual gesture on `G`**: short tap (`< 220 ms`) toggles latching sighting mode; hold (`>= 220 ms`) acts as a momentary VP4-style peek that smoothly springs back to chin-on-cue stance on key release (`C` always snaps back to stance).
   - **Auto-target selection**: defaults to the currently aimed object ball + predicted pocket (falling back to nearest legal target ball + best-aligned pocket). `Tab` cycles pockets; `N` cycles legal object balls; mouse orbit adjusts viewing angle around the object ball.
   - **Invariants**: `aimYaw` is strictly read-only outside `phase === 'AIMING' && cameraMode === 'aim'` (`0.000°` drift); entering sighting or replay is hard-blocked while `phase === 'STROKING'` to prevent stroke-camera conflicts.
2. **Deterministic Shot Replay (`P` Key + Isolated Sandbox)**:
   - Triggered via **`P` (Playback)** or a compact post-shot `回放 (P)` button next to the status banner (avoids colliding with `R` = Reset Spin and `W` = Power Up).
   - Captures the single most recent completed shot (from **either human or AI**!) as `{ initialBalls, strike, targetPocketIndex }` and runs a deterministic isolated `PhysicsWorld` playback while the live table snapshot stays backed up and 100% untouched.
   - **Controls & cameras**: playback speeds `0.125×`, `0.25×` (default), `0.5×`, `1.0×` via `[` / `]` or `-` / `+`; `Space` pauses/resumes; `1` Original Stance, `2` **Pocket-Cam** (default, framed behind target/potted pocket jaws), `3` Overhead, plus right-drag free orbit; `P` / `Esc` exits cleanly back to live state.
   - **Zero side-effects**: replay never mutates stats, never triggers rule evaluation, and keeps scaled/gentle audio feedback only.
