---
id: drill-and-ai-shotplanner-recalibration-spec
title: Drill Tolerances & AI ShotPlanner Recalibration Specification
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./04-cushion-dwell-vertical-hop-and-cloth-nap-physics-spec.md (Bank Shortening, Vertical Ball Hop & Cloth Nap Physics Model)
---

## Question

With [Bank Shortening, Vertical Ball Hop & Cloth Nap Physics Model](./04-cushion-dwell-vertical-hop-and-cloth-nap-physics-spec.md) and [Zero-Jank Physics Solver & 240Hz Trajectory Parity Specification](./03-zero-jank-solver-and-240hz-trajectory-parity-spec.md) locked — specifically compressed-nose **Bank Shortening**, `1.38 R` Snooker L-block cushion height, continuous Walton-Braun elastic jump (`e_slate = 0.60`), symmetric Jacobi-accumulated rack scatter, `jt * ty` ball-ball vertical hop, and preset-scaled Snooker lateral **Cloth Nap** — how must the 9 curated **Drills** (`src/practice/drills.ts`) and the 4 named **AI Personas** (`src/ai/ShotPlanner.ts`, `src/ai/AIPlayer.ts`) be recalibrated?

Resolve and lock decisions for:
1. **9 Curated Drills Solvability & Mastery Star Audit**: Running deterministic `240Hz` reference strikes across all 9 **Drills** (especially the cross-bank, jump-over-obstacle, 12ft Snooker long pot, and positional target-zone drills) to determine exact layout/zone/elevation adjustments needed so every drill remains cleanly `★★★` solvable under `Pro Sim` and `VP4 Hardcore`.
2. **AI Bank/Kick Search & Snooker Cloth Nap Compensation**: Whether `ShotPlanner` geometric candidate generation for kick/bank shots and slow Snooker safety/pot candidates needs pre-offset angles for **Bank Shortening** and lateral **Cloth Nap**, or whether `240Hz` `simulateUntilRest` rollout scoring plus widened angular candidate fans covers them cleanly.
3. **AI Break Strategy & Persona Tuning**: Updating AI break power/tip-offset/slight-off-center jitter so symmetric rack physics does not turn every AI break into an identical dead-center mirror pattern while keeping the 4 **AI Personas** tactically distinct.

## Resolution

### Physics Audit Findings

- **Drill 8 (`jump_obstacle`) Over-Bounce Trap**: under `e_slate = 0.60` + continuous Walton-Braun jump (`jump_cue`), the legacy `preferredElevationDeg = 34°` causes medium-firm strokes (`>= 4.8 m/s`) to rebound `90–175 mm` high at the `1.17 m` distant 9-Ball, sailing completely over the target. Lowering default elevation to **`26°`** opens a wide `3.8–5.4 m/s` sweet spot (`10–30 mm` blocker clearance, clean bed settle into the 9-Ball) while preserving `tests/practice.test.ts`'s `>= 25°` invariant.
- **Drills 1–6, 7 & 9**: normal long-pot speeds (`2.4–3.8 m/s` in Drill 3) sit well above the `v < 0.55 m/s` Snooker lateral **Cloth Nap** band (`0.00 mm` drift); position landing zones (`0.14–0.25 m` radii in Drills 1, 4, 5, 6) absorb `1.7–5 mm` follow micro-hops without needing inflation.

### Locked Specification

1. **Surgical Curated Drills Recalibration & 9-Drill `240Hz` Regression Gate (`src/practice/drills.ts`)**
   - **Drill 8 (`jump_obstacle`)**: update `preferredElevationDeg` from `34` to **`26`**, and update `tipHintZh` / `tipHintEn` to cite `26°` elevation with a crisp medium (`~55%–68%`) center stroke so the cue ball clears the 7-Ball cleanly and settles into the 9-Ball without over-hopping.
   - **Drill 7 (`rail_banks`)**: keep all 3 cross-bank ball coordinates unchanged; refine `tipHintZh` / `tipHintEn` to teach authentic **Bank Shortening** (`中等力度走标准镜像线，大力发力库边压入反弹角会变短` / `Medium pace tracks the mirror line; power strokes compress the nose and bank shorter`).
   - **Drills 1–6 & 9**: keep all coordinates, required trial counts, and target zone radii (`0.14–0.25 m`) unchanged.
   - **Automated Solvability Gate**: add deterministic `240Hz` reference strikes in `tests/practice.test.ts` verifying that all 9 **Drills** pass cleanly under `Pro Sim` / `VP4 Hardcore` physics.

2. **`ShotPlanner` 1-Rail Bank Pots, Shortening-Aware Kick Fans & Snooker Nap Pre-Offset (`src/ai/ShotPlanner.ts`)**
   - **1-Rail Bank Pot Candidates (`kind: 'bank'`, enabled for `club`, `pro`, `master`)**:
     - When generating pot candidates (especially giving `"Bankshot" Chen` / `球房老陈` true signature bank play), mirror pocket `aimP` across each of the 4 straight rails, pre-shift the mirror target inward along the rail by **Bank Shortening** factor `shortenFactor = 1 - 0.045 * max(0, estVn - 1.3)` so medium/firm banks aim slightly wider on the cushion, verify swept path clearance (`cue -> ghost` and `target -> bounce -> pocket`), and push into `candidates` (`maxRollouts` raised slightly to `32` `club` / `38` `pro` / `44` `master`, comfortably within `stepBudgetMs(2.0)` thanks to the `10.9x` `240Hz` fast-path).
   - **3-Ray Angular Fan (`0°, ±2.2°`) on Kick & Bank Candidates**:
     - Instead of a single rigid mirror ray that misses under `1.38 R` Snooker L-block or K66 speed compression, emit 3 closely spaced yaw candidates (`baseYaw`, `baseYaw ± 0.038 rad` for `pro`/`master`; `baseYaw` + `1` offset for `club`) and let exact `240Hz` `simulateUntilRest` rollouts select the legal escape/pot.
   - **Snooker Slow-Roll Lateral `Cloth Nap` Pre-Compensation (`pro` & `master`)**:
     - When `mode === 'snooker'`, `napLateralCoeff > 0`, and a pot or safety candidate uses soft pace (`speed < 1.6 m/s`), pre-offset `strike.yaw` slightly up-grain (`-x` direction, `deltaYaw ~ -napLateralCoeff * 0.42 * sin(yaw)`) before rollout evaluation so `pro` and `master` AIs read the baulk-to-black nap like real tournament players.

3. **Persona-Differentiated AI Break Strategies Under Symmetric Rack Physics (`ShotPlanner.buildBreakShot` & `AIPlayer.chooseCuePlacement`)**
   - **Cue-Ball Break Placement (`AIPlayer.chooseCuePlacement` on opening break)**:
     - `novice` (`新手阿哲`): near center head-string (`z = ±0.03 m`), medium flat hit (`7.2 m/s`, `tipY = 0.05`, `break_cue`), slight aim noise.
     - `club` (`球房老陈`): moderate off-center head-string break (`z = ±0.12 m`), firm power (`8.3 m/s`, `tipY = 0.12`, `tipX = ∓0.08`).
     - `pro` (`职业林飒`) & `master` (`大师顾衡`):
       - **American 9-Ball (`nineBall`)**: authentic WPA side-rail **Cut Break** (`z = ±0.21 m` on head string, `8.7–9.1 m/s`, `tipY = -0.14`, subtle inside `tipX = ±0.12`) driving the wing ball toward the corner pocket while parking the cue ball near center table.
       - **Chinese 8-Ball (`chinese8`)**: controlled off-axis second-row/apex power break (`z = ±0.15 m`, `8.6–9.0 m/s`, `tipY = -0.18` stun-draw) avoiding sterile mirror symmetry and keeping ≥4 balls lively to cushions/pockets.
       - **12ft Snooker (`snooker`)**: corner-of-D placement (`z = ±0.24 m`), thin graze on the outer corner red (`3.05–3.20 m/s`, `tipX = ±0.24, tipY = 0.12`) sending the cue ball off bottom, side, and baulk cushions safely behind the baulk colors (accounting for `1.38 R` L-block rebound).
