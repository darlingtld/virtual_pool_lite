---
id: bank-shortening-vertical-hop-and-cloth-nap-spec
title: Bank Shortening, Vertical Ball Hop & Cloth Nap Physics Model
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:prototype
blocked_by:
  - ./01-cushion-compression-hop-and-cloth-nap-benchmarks.md (Cushion Compression, Vertical Ball Hop & Snooker Cloth Nap Benchmarks)
  - ./03-zero-jank-solver-and-240hz-trajectory-parity-spec.md (Zero-Jank Physics Solver & 240Hz Trajectory Parity Specification)
---

## Question

Building on [Cushion Compression, Vertical Ball Hop & Snooker Cloth Nap Benchmarks](./01-cushion-compression-hop-and-cloth-nap-benchmarks.md) and the 240Hz solver architecture from [Zero-Jank Physics Solver & 240Hz Trajectory Parity Specification](./03-zero-jank-solver-and-240hz-trajectory-parity-spec.md), how should LeaffishPool model high-order 3D contact mechanics — **Bank Shortening**, vertical ball/cushion micro-hop, symmetric rack break dispersion, continuous elastic jump shots, and Snooker **Cloth Nap** — so experienced players feel authentic table behavior while **Shot Replay** stays 100% deterministic?

Build a focused interactive physics prototype / testbench to inspect and lock:
1. **Bank Shortening & Cushion Vertical Hop**: Speed-dependent cushion nose compression (rotating effective contact normal / throw at high speed so power banks play shorter than dead-weight banks) and vertical impulse coupling (`b.vy`) when fast shots or heavy topspin/backspin strike the `1.27 R` cushion nose, paired with realistic damped slate bounce (`e_slate`).
2. **3D Ball-Ball Vertical Throw, Elastic Jump & Symmetric Rack Breaks**: Enabling vertical tangential friction (`jt * ty`) in ball-ball collisions for subtle stun/topspin object-ball hop, replacing the binary jump `if`-gate in `applyCueStrike` with continuous downward cue impulse + elastic slate rebound + **Double-Hit** validation, and replacing fixed-order Gauss-Seidel bias with deterministic symmetric impulse resolution so 15-ball and 9-ball breaks spread evenly.
3. **Snooker Cloth Nap (`Cloth Nap`)**: Exact speed/drift curve from baulk toward the top cushion on 12ft Snooker tables, and whether it activates universally in Snooker or scales with **Table Condition** / **Realism Preset**.

## Resolution

Validated interactive testbench archived on throwaway branch [`prototype/bank-hop-rack-nap`](https://github.com/darlingtld/virtual_pool_lite/blob/prototype/bank-hop-rack-nap/src/physics/PROTOTYPE-bank-hop-rack-nap.html) (`git show prototype/bank-hop-rack-nap:src/physics/PROTOTYPE-bank-hop-rack-nap.html`; pure `ContactModels` module lifts into `src/physics/PhysicsWorld.ts` and `src/physics/tableSpecs.ts`).

### Locked Specification

1. **Cushion Nose Height (`K66` vs Snooker `L-Block`)**
   - Chinese 8-Ball and American 9-Ball retain `cushionHeight = 1.27 * R` (`0.635 D = 36.3 mm` K66 profile) and non-jaw rail friction `muCushion = 0.20`.
   - 12ft Snooker upgrades to **`cushionHeight = 1.38 * R`** (`~36.2 mm` L-block profile on `52.5 mm` ball, Mathavan 2009/2010) and `muCushion = 0.14` (jaw facings scale by `0.85x`).

2. **Bank Shortening & Cushion Nose Vertical Hop**
   - **Rubber Indentation Normal Rotation (Throwback)**: when a ball impacts a non-jaw cushion rail with inward normal speed `vnIn = -(vx * nx0 + vz * nz0) > 1.1 m/s`, compressed rubber wraps ahead of the ball along the rail tangent `t0 = (-nz0, nx0)` (`vtIn = vx * t0x + vz * t0z`), rotating the effective contact normal against tangential motion by:
     `rotSin = min(0.125, 0.022 * pow(max(0, vnIn - 1.1), 1.12))` (capped at `~7.18°`), `n_eff = n0 * sqrt(1 - rotSin^2) - sign(vtIn) * t0 * rotSin`.
   - **Hunt-Crossley Speed-Damped Restitution**: replace the legacy speed-increasing exponential with `eEff = min(0.90, baseE * max(0.74, 1.02 - 0.028 * max(0, vnEff - 1.5)))` on cushion rails (`isJaw` facings retain crisp `spec.eJaw`). At `32°` incidence across a `1.27 m` table, `1.4 / 3.5 / 6.2 m/s` banks land at `2.02 / 1.71 / 1.27` diamonds (`0.85` diamond **Bank Shortening** at power pace vs `1.4 m/s`).
   - **Vertical Nose Hop (`b.vy`)**: when `vnIn > 2.35 m/s` on a cushion rail, impart upward rebound `b.vy = max(b.vy, min(0.48, 0.065 * (vnIn - 2.35)))` (`~1.8 mm` hop at `6.2 m/s`, capped at `~11.7 mm` on max break smash).

3. **3D Ball-Ball Vertical Friction Hop (`jt * ty`)**
   - Include vertical tangential friction impulse in 3D ball-ball collisions (`PhysicsWorld.stepSub` Phase 4): apply `dv_y = ±jt * ty` when `|jt * ty| > 0.06 m/s` (clamping downward `vy < 0` to `0` when on the slate bed `y <= R + 1e-5`, and suppressing sub-`0.2 mm` micro-hops below `0.06 m/s`).
   - Matches Dr. Dave TP B.5 benchmarks: natural rolling/topspin hits produce `1.7 mm` (`3.13 m/s`), `5.0 mm` (`5.36 m/s`), and `13.8 mm` (`8.94 m/s`) hop height while stun shots (`spinFrac = 0`) stay flat (`0 mm`).

4. **Slate Restitution (`e_slate = 0.60`) & Continuous Compliant Jump Launch**
   - **Slate Bounce**: raise flat-bed vertical restitution in `PhysicsWorld.stepSub` from `0.45` to **`e_slate = 0.60`** (TP B.10) with chatter cutoff `impactVy <= 0.24 m/s` (`< 3.0 mm` bounce height snaps cleanly to `y = R, vy = 0`).
   - **Continuous Walton-Braun Jump Model (Replaces Binary `if` Gate)**: in `applyCueStrike`, compute `mr = ballMass / cueProfile.massKg`, `eTip` (`0.84` phenolic jump/break vs `0.73` leather play), `tTip` (`0.68 ms` phenolic vs `1.45 ms` leather), and `tSlate = 0.95 ms`:
     - Off-center/topspin coupling: `centerCoupling = max(0, 1 - 1.35 * tipX^2 - 1.65 * max(0, tipY))`
     - Downward compression speed: `vDown = effectiveSpeed * sin(elev) * centerCoupling`
     - Wrist-pivot relief & tip clearance efficiency: `wristRelief = max(0.42, 1 - 0.85 * max(0, sin(elev) - 0.34))`, `vTipRatio = ((1 - mr * eTip) / (1 + mr)) * (tTip / tSlate) * wristRelief`, `clearance = max(0, 1 - 0.78 * vTipRatio)`
     - Vertical launch: `vyRaw = e_slate * vDown * clearance * (cueProfile.type === 'jump_cue' ? 1.38 : 1.0)`, `cue.vy = vyRaw > 0.26 ? min(3.8, vyRaw - 0.18) : 0`.
     - **Play-Cue Scoop / Double-Hit Guard**: if `cueProfile.type === 'play_cue' && elevDeg >= 20 && clearance < 0.35 && vDown > 0.8`, flag `doubleHit = true` (and `doubleHitFoul = true` when `enforceDoubleHit` is active).

5. **Deterministic Symmetric Simultaneous Rack Impulse Solver**
   - Replace order-biased `i < j` in-place Gauss-Seidel updates in `PhysicsWorld.stepSub` Phase 4 with up to **`10` symmetric Jacobi-accumulated passes** using preallocated per-world scratch `Float64Array`/`Int32Array` buffers (zero per-step heap allocations):
     - Each pass accumulates positional separation `(dpx, dpy, dpz)`, normal + 3D tangential velocity deltas `(dvx, dvy, dvz)`, angular deltas `(dwx, dwy, dwz)`, and active approaching contact degree `deg[k]` across all overlapping non-sleeping pairs (`i < j`).
     - If `!anyCollision`, break immediately (`1` pass in non-colliding substeps).
     - Apply accumulated velocity/spin impulses weighted by `deg[k] > 1 ? 1 / sqrt(deg[k]) : 1`, followed by a strict passive kinetic-energy ceiling (`KE_after <= 0.992 * KE_before`) so multi-ball simultaneous shocks never gain energy while reducing 15-ball dead-center break mirror asymmetry from `616 mm` to **`0.0000 mm`**.

6. **Snooker Cloth Nap (`Cloth Nap`) — Longitudinal Bias & Preset-Scaled Lateral Drift**
   - **Pool modes (`chinese8`, `nineBall`)**: worsted cloth (`napBias = 0`, `napLateralCoeff = 0`).
   - **12ft Snooker (`snooker`)**:
     - Longitudinal baulk-to-black (`+x`) roll asymmetry `napBias = 0.0012` is **always active** across all presets (`muEff = max(0.004, muRoll - napBias * dirX)`).
     - Slow-roll (`v < 0.55 m/s`) lateral grain drift toward `+x` applies acceleration `aNapX = napLateralCoeff * g * max(0, 1 - v / 0.55) * |dirZ|` during pure rolling, scaled by **Realism Preset** (with custom override capability to be wired in the Settings surface ticket):
       - `Club`: `0` (`0.0 mm` lateral drift — approachable straight slow rolls),
       - `Pro Sim`: `0.00085` (`~7.8 mm` drift on a `3.1 m` diagonal slow roll),
       - `VP4 Hardcore`: `0.0012` (`~11.0 mm` tournament Strachan 6811 nap drift).
