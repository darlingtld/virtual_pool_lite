---
id: zero-jank-solver-and-trajectory-parity-spec
title: Zero-Jank Physics Solver & 240Hz Trajectory Parity Specification
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by: []
---

## Question

How should `PhysicsWorld`, `AimAssistOverlay`, and `ShotPlanner` be architected so pre-shot aiming previews and AI rollouts achieve exact 240Hz **Trajectory Parity** with live shots while staying strictly under `< 2 ms` main-thread cost per frame on 22-ball Snooker tables?

Resolve and lock decisions for:
1. **Zero-Allocation `PhysicsWorld.clone()` & Hot-Loop Memory Layout**: Sharing immutable `CushionGeometry` across clones instead of rebuilding rail/jaw geometry on every clone, eliminating per-step `impacts.slice()` allocations during headless preview/AI rollouts, and pooling `AimAssistOverlay` line `BufferGeometry` buffers instead of disposing/reallocating on every 1px mouse move.
2. **240Hz Trajectory Parity & Rail/Jaw Time-of-Impact**: Unifying `AimAssistOverlay` and `ShotPlanner` step rates or adaptive sub-stepping with `FIXED_DT = 1/240` (including rail/pocket-lip TOI bounds alongside ball-ball TOI) so slow/medium cushion kisses and lip-hang edges preview identically to live execution without doubling CPU cost.
3. **Sleeping-Ball Skip & Broadphase / Worker Strategy**: Skipping stationary-vs-stationary ball pairs and rail checks in `findEarliestBallBallTOI` and Gauss-Seidel passes, plus deciding whether synchronous main-thread stepping with an adaptive horizon/cache or a dedicated Web Worker is the right architecture for 22-ball Snooker aiming and `master` AI planning.

## Resolution

### Empirical Baseline (22-Ball Snooker Rack)

- Current `120Hz` preview (`AimAssistOverlay.update`, `220` steps) costs **`9.99 ms` (thin cut) to `16.80 ms` (pack break)** per mouse-move frame on main thread (exceeding the `8.33 ms` 120Hz frame budget) while drifting **`1.65 mm` (thin cut) to `4.09 mm` (pack break)** from live `240Hz` execution.
- Prototype validation of the unified `240Hz` fast-path architecture below reduces full-horizon 22-ball Snooker rollouts to **`0.98 ms` (thin cut) and `< 1.1 ms` (pack break with early-exit)** at **`0.000 mm`** live-vs-preview drift.

### Locked Specification

1. **Main-Thread Zero-Allocation Synchronous `240Hz` Architecture (No Web Worker)**
   - **Shared `CushionGeometry`**: `PhysicsWorld` accepts an optional pre-built `CushionGeometry` (or caches per `TableSpec` reference); `clone()` and reusable scratch reset (`copyStateFrom(source: PhysicsWorld)`) reuse the immutable `CushionGeometry` without calling `buildCushionGeometry`.
   - **Zero-Allocation Scratch Worlds**: `AimAssistOverlay` owns a single persistent scratch `PhysicsWorld` instance reset in-place via `sim.copyStateFrom(world)` (mutating preallocated `BallState` slots, clearing `Set`/`Map` instances in-place, and resetting an integer impact cursor rather than allocating new arrays or `impacts.slice()` per step). `ShotSearchJob` in `ShotPlanner.ts` similarly reuses a single scratch `PhysicsWorld` across all candidate evaluations.
   - **Preallocated Preview Line Buffers**: `AimAssistOverlay` preallocates fixed-capacity `Float32Array` position `THREE.BufferAttribute`s (e.g., `256` vertices × 3 floats per line) for `cueLine`, `targetLine`, and `cueDeflectLine`, updating `setDrawRange(0, count)` and `needsUpdate = true` in-place instead of calling `geometry.dispose()`, `new THREE.BufferGeometry()`, or allocating `THREE.Vector3` objects per mouse move.
   - **Time-Sliced `240Hz` AI Search**: `ShotPlanner` steps at `AI_ROLLOUT_DT = FIXED_DT` (`1/240`) with `AI_MAX_STEPS = 2400` (`10.0 s` physical horizon) and `stepBudgetMs(2.0)` on the main thread during `AI_THINKING`, avoiding Worker serialization and duplicate state.

2. **Four-Way Solver Invariance (`0.000 mm` Trajectory Parity) & Headless Flag**
   - Live `SIMULATING`, `Shot Replay` (`REPLAYING`), `AimAssistOverlay`, and `ShotPlanner` all execute the **exact same** `PhysicsWorld.step(FIXED_DT)` mechanical code path (`FIXED_DT = 1/240`).
   - `step(dt, options?: { headless?: boolean })`: when `headless === true`, the solver skips **only** non-mechanical work that has zero influence on positions, velocities, spins, or RNG state — specifically:
     1. Skipping per-substep 3D visual quaternion Rodrigues `sin`/`cos` integration (`qx, qy, qz, qw`).
     2. Replacing `ImpactEvent` heap object pushes onto `shotEvents.impacts` with lightweight per-ball rail/jaw bounce counters (`railBounceCounts`) needed by `AimAssistOverlay` and rule checks.

3. **Perimeter-Gated Continuous Cushion/Jaw/Bevel TOI (`findEarliestTOI`)**
   - Extend `findEarliestBallBallTOI(maxDt)` into `findEarliestTOI(maxDt)` inside `PhysicsWorld.step`:
     - **Ball-ball TOI**: skip pairs where both balls are sleeping (`isBallSleeping(a) && isBallSleeping(b)`).
     - **Perimeter-gated Rail/Jaw/Bevel TOI**: only when a moving ball (`!isBallSleeping(b)`) is within the above-bed rail height band (`0.72 R <= b.y <= cushionHeight + R`) and enters the outer perimeter AABB (`|b.x| >= halfL - dCorner - 2R` or `|b.z| >= halfW - jawRadius - 2R`), solve exact analytical continuous TOI against all three `CushionGeometry` primitives:
       - Straight `rail` segments (linear plane-crossing TOI within segment span),
       - Circular `JawCircle` arcs (exact quadratic circle-circle TOI with radius `R + jaw.radius`),
       - Pocket throat `bevel` segments (swept line-segment TOI).
   - This eliminates up to `0.22 R` (`~6.3 mm`) discrete substep rail tunneling on fast banks, thin jaw kisses, and **Spit-Out** entries.

4. **Sleeping-Ball Skip, Lip-Hang Sleep & Inner-Bed AABB Fast-Path**
   - **Canonical Sleep Predicate (`isBallSleeping`)**: an active, unpocketed ball is sleeping iff `vx === 0 && vy === 0 && vz === 0 && wx === 0 && wy === 0 && wz === 0` AND either:
     - Resting on the flat playing bed (`b.y === R`), OR
     - Settled in a stable **Lip Hang** state on the bevel (`R * 0.72 <= b.y < R` after lip-resistance settle zeroes all velocities/spins).
   - **Per-Substep Fast-Paths** (identical in live and headless modes):
     - Sleeping balls skip Phase 1 motion integration, quaternion updates, Phase 2 pocket-bottom check, and Phase 3 pocket-liner / `intersectBallRail` scans.
     - Moving flat-bed balls strictly inside the safe interior AABB (`|b.x| < halfL - R - 0.004 && |b.z| < halfW - R - 0.004 && b.y === R && b.vy === 0`) bypass `queryPocketLip`, the 6-pocket back-liner loop, and the 30-primitive `intersectBallRail` scan.
     - Phase 4 Gauss-Seidel (`8` max iterations) skips `sleeping-vs-sleeping` pairs (while naturally waking sleeping rack balls in ripple order within the same substep as soon as a moving neighbor imparts velocity on `iter >= 0`) and immediately executes `if (!anyCollision) break;`.

5. **12ft Snooker Adaptive Horizon & Early-Exit Contract in `AimAssistOverlay`**
   - Step at `dt = FIXED_DT` (`1/240`), sampling line vertices every `4` steps (`16.67 ms` spacing, plus exact contact/pocket endpoints):
     - **Pre-contact horizon (`firstBallId === null`)**: up to `768` steps (`3.20 s`), ensuring soft `1.1–1.5 m/s` 12ft Snooker baulk-to-black shots reach distant object balls (`< 0.35 ms` worst-case since 21 balls sleep). In `ghost` mode, still stop at the first cue-ball cushion hit if no ball was struck.
     - **Post-contact caps**: `cueAfterSteps <= 68` (`0.283 s` in `full`, `0` in `ghost`); `targetSteps <= 230` (`0.958 s`, `<= 1` rail bounce in `full`) or `44` (`0.183 s`, `0` rail bounces in `ghost`).
     - **Fixed Early-Exit**: break out of the simulation loop immediately once **both** post-contact streams are complete — i.e., `(level !== 'full' || cueAfterSteps >= 68 || !sCue.active || sCue.pocketed)` AND `(predictedPocket !== null || targetSteps >= maxTargetSteps || targetRailBounces > maxRailBounces || !tb || !tb.active || tb.pocketed)` — eliminating wasted post-line simulation steps when a ball misses a pocket.

6. **VP4 Preview Speed & Deterministic Hazard Parity (`safeTipRadius` & `enforceDoubleHit`)**
   - **`vp4_stroke` Reference Speed**: remove `Math.min(powerLimit, DEFAULT_NORMAL_POWER)` and backswing `chargeRatio` coupling in `GameApp.ts` when `strokeMode === 'vp4_stroke'`; always preview at `powerNormToSpeed(controller.state.powerLimit)` during both `AIMING` and backswing so `Q`/`W` (`[`/`]`) power adjustments accurately preview power draw/swerve/throw without flickering during mouse pullback (`charge_bar` continues tracking live `chargeRatio` while charging).
   - **Deterministic Miscue & Double-Hit Preview**: pass active `safeTipRadius` (from **Chalk Wear** & **Cue Model**) and `enforceDoubleHit` into `AimAssistOverlay.update`:
     - When `tipNorm > safeTipRadius` (guaranteed miscue), `applyCueStrike` in deterministic preview mode (`deterministicPreview: true`) skips random `nextRand()` yaw scatter, applies the `0.34x` miscue speed drop along `strike.yaw`, truncates post-contact target lines, and tints the cue line + ghost ring amber-orange (`0xff7a33`) to warn of impending miscue without frame-to-frame random line flicker.
     - When `enforceDoubleHit` is active inside a **Double-Hit** hazard zone, `AimAssistOverlay` reflects the exact secondary forward tip-follow push on the cue-ball deflection line.
