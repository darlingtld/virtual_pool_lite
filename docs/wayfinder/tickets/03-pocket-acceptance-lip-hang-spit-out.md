---
id: WF-03
title: 3D Pocket Acceptance, Lip Hang & Spit-Out Model
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:prototype
blocked_by:
  - WF-01 (3D Pocket Acceptance, Shelf Physics & Cue Shaft Benchmarks)
---

## Question

How should we replace the current 2D radial `isBallOverDrop()` instant disappearance in `PhysicsWorld.ts` and `LoungeScene.ts` with a physically convincing 3D slate-shelf & pocket-liner model that naturally produces:
- realistic **Lip Hang** (a slow ball balancing on the curved slate drop edge without magically vanishing or rolling uphill),
- realistic **Spit-Out** (a hard off-center or back-liner impact bouncing back onto the table), and
- visible 3D drop/fall trajectory into the recessed pocket basket?

Build a small interactive or headless physics prototype to tune shelf depth, drop-lip gravity roll-over, and back-liner restitution across Chinese 8-Ball, 9-Ball, and Snooker so pocket feel is judged on real shots rather than abstract numbers.

## Resolution

Validated interactive prototype: [PROTOTYPE-pocket-acceptance.html](../../../src/physics/PROTOTYPE-pocket-acceptance.html) (throwaway HTML shell to be archived on branch `prototype/wf-03-pocket-acceptance` before implementation merge; pure `PocketPhysics` module lifts into `src/physics/PhysicsWorld.ts` and `src/physics/cushionGeometry.ts`).

### Locked Decision
1. **Replace 2D `isBallOverDrop()` instant disappearance with 3D Ballistic Drop-Lip & Pocket Liner Physics**:
   - Each pocket carries explicit local throat geometry: straight/beveled or rounded jaw knuckles + sealed facing walls extending into a semicircular back liner cup (`linerRadius`), plus a circular slate drop opening recessed behind the mouth line by `shelfDepth`.
   - **One-sided ballistic lip constraint**: When ball center crosses the slate drop lip (`overhang > 0`), gravity acts continuously (`vy -= g·dt`) while the curved lip only supports from below at `y = R·cos(θ)` with tilted normal `(in·sinθ, cosθ)`. Slow balls roll smoothly down the curved lip into the pocket; fast balls (`~3.5–4.5 m/s`) launch horizontally across the opening at rim height, impact hard jaw facings / upper back liner, and naturally **Spit-Out** back onto the playing bed.
   - **Back-draft capture**: Impacts below rim height (`y <= 0.72R`) or moderate speeds (`< 2.6 m/s`) on the back liner deflect downward (`12°–14°` back-draft) into the basket; rim-high high-speed impacts rebound elastically.
2. **Tournament Standard Baseline Calibration** (club/pro-tight scaling deferred to [Table Condition Presets & Double-Hit Foul Specification](./04-table-condition-and-double-hit.md)):
   - **American 9-Ball (WPA)**: corner shelf `44 mm`, side shelf `7 mm`, `eJaw = 0.88`, `eLiner = 0.42`, back-draft `14°`.
   - **Chinese 8-Ball (CBSA)**: corner shelf `36 mm`, side shelf `8 mm`, `eJaw = 0.86`, `eLiner = 0.40`, back-draft `13°`.
   - **12ft Snooker (WPBSA)**: corner shelf `34 mm`, side shelf `6 mm`, `eJaw = 0.85`, `eLiner = 0.38`, back-draft `13°`.
   - **Lip Hang static bevel band**: `sin(θ) <= 0.14` (~`4 mm` cloth-over-slate bevel friction band) allows dead-weight balls to settle cleanly on the lip without teleporting or micro-jittering.
3. **3D Drop Rendering & Settlement Contract**:
   - Balls remain rendered in 3D as they tilt over the slate lip and fall into the dark recessed pocket basket (`LoungeScene.ts`).
   - Rule-engine pocketing (`pocketed = true`, `ShotEvents.pottedBalls`, and leather basket drop sound) triggers once `y <= -0.075 m` (`-75 mm`), taking ~`0.15–0.22 s` after crossing the lip.
   - A ball resting in **Lip Hang** stays `active = true, pocketed = false` with zero velocity so it remains legally playable on the next shot.
