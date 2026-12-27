# Cushion Compression, Vertical Ball Hop & Snooker Cloth Nap Benchmarks (WF-02)

Authoritative real-world physical models, equations, and empirical parameter ranges for **Bank Shortening & Cushion Dwell/Vertical Nose Hop**, **Ball-Ball Vertical Throw, Slate Restitution, Continuous Elastic Jump & Symmetric Rack Solvers**, and **Snooker Cloth Nap**, mapped against `src/physics/PhysicsWorld.ts` and `src/physics/tableSpecs.ts` for deterministic 240 Hz upgrades.

---

## 1. Bank Shortening, Cushion Dwell & Vertical Nose Hop

### 1.1 Cushion Nose Geometry: K66 (Pool) vs L-Block (Snooker)

Primary sources: **WPA Equipment Specifications** §7 (<https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf>), **Dr. Dave TP 4.2** (<https://drdavepoolinfo.com/technical_proofs/TP_4-2.pdf>) & Nose Height FAQ (<https://drdavepoolinfo.com/faq/table/cushion-nose-height/>), **Mathavan et al. 2010** *Proc. IMechE Part C* (<https://drdavepoolinfo.com/physics_articles/Mathavan_IMechE_2010.pdf>), **Alharbi 2026** (<https://www.researchsquare.com/article/rs-11060228/v1>), and OpenBilliards K66 Arbitration (<https://raw.githubusercontent.com/facebookexperimental/openbilliards/main/docs/research/gap-k66-cushion-params.md>).

| Parameter | US Pool (K66, 57.15 mm ball) | 12ft Snooker (L-block / L77, 52.5 mm ball) | Source & Notes |
|---|---|---|---|
| **Nose height `h`** | **0.635 D** (`62.5–64.5%`), **36.3 mm** (`1.27 R`) | **≈ 36.0 mm** (`1.37 R`; Mathavan assumes `7R/5 = 1.40 R`) | WPA §7; Mathavan 2009/2010 (`h=36 mm` on Riley table) |
| **Center of percussion** | `0.70 D = 1.40 R` (40.0 mm) | `0.70 D = 1.40 R` (36.75 mm) | TP 4.2 (`a = 2R/5` above CoM → zero initial slip) |
| **Normal tilt `sin θ = (h-R)/R`** | **0.27** (`θ ≈ 15.66°`); fillet-eff `0.23–0.28` | **0.371–0.400** (`θ ≈ 21.8°–23.6°`) | WPA (`r_nose ≈ 5 mm`); Alharbi (`θ = 21.8°`), Mathavan (`2/5`) |
| **Rubber durometer / modulus** | ~40–45 Shore A (Artemis BIBA/KHF) | 40–45 Shore A (`E = 1.70–2.05 MPa`, `μ = 0.621 MPa`) | Alharbi 2026 §2.6 (Gent IRHD conversion) |
| **Ball–cushion friction `μ_w`** | **0.17–0.22** (typical **0.20**) | **0.14** (Mathavan fit) | TP 7.3 (`0.17`); Mathavan 2010 (`0.14`); pooltool (`0.20`) |
| **Energetic / effective COR** | `e_c ≈ 0.82–0.88` (Artemis up to ~0.90) | `e_e = 0.98` (Stronge); rolling perp ratio **0.818** | Mathavan 2010 (valid `v_n ≤ 2.5 m/s`); van Balen (`0.85`) |

- **Why `1.27 R` vs `1.40 R` matters**: Using `1.40 R` (`7R/5`) on pool geometry systematically lengthens rolling bank angles by **+4.7° to +5.8°** (`~0.86` diamond cross-table error at 45°) and drops perpendicular rolling rebound ratio from `0.811` to `0.690` (OpenBilliards Han-equation sensitivity test).

### 1.2 Compression, Contact Dwell, Bank Shortening & Vertical Launch (`v_y`)

Sources: **Mathavan 2010** (§2–4), **Alharbi 2026** (§2.4–3.5), **Dr. Dave TP 6.3 / TP B.28 / Bank-Kick & Diamond FAQs** (<https://drdavepoolinfo.com/technical_proofs/TP_6-3.pdf>, <https://drdavepoolinfo.com/technical_proofs/new/TP_B-28.pdf>, <https://drdavepoolinfo.com/faq/bank-kick/effects/>, <https://drdavepoolinfo.com/faq/bank-kick/diamond/>).

1. **Rigid-cushion breakdown (`v_n > 2.5 m/s`) & dwell/indentation**:
   - Mathavan 2010 tracks perpendicular rolling rebounds (`0.28–3.5 m/s`): low-speed rigid slope is `0.910` (mean `0.818`), but rebounds droop above **`v_n = 2.5 m/s`** as the ball sinks into the rubber and lifts the nose.
   - Alharbi 2026 solves 3D Boussinesq strip contact (`β_top = 13.91°`, `β_bot = 48.66°`, `r_tip = 2.4 mm`, nose load factor `K_N = 0.382–0.477`, strip `26.3 × 2.2 mm` at median `d = 4.2 mm`) with Hunt–Crossley hysteretic damping:
     $$F = \frac{16}{3 R}\, K_N\, \mu_{\text{rubber}} (R d)^{3/2} \bigl(1 + \lambda \dot{d}\bigr), \qquad 1 - e \approx \frac{2}{3}\lambda V, \qquad \lambda = 0.0925\ \text{s/m}$$
     Measured indentation spans **`d = 1.3–8.7 mm`** (median `4.2 mm`), dwell **`t_c ≈ 9–16 ms`** on snooker rubber (`1–3 ms` on stiffer/lower-indentation tip/ball contacts; ~`2–8 ms` typical K66 rail dwell), and fractional energy loss scales super-linearly (`f = 1 - e^2 \propto V^{1.04\text{--}1.11}`).
2. **Bank Shortening (`0.5–8 m/s`)**:
   - **Normal COR effect (TP 6.3)**: Neglecting friction, $\tan\theta_r = v_t / (e\, v_n) = \tan\theta_a / e$, so lower $e$ *lengthens* $\theta_r > \theta_a$ and higher $e$ *shortens* it (e.g., bouncy Artemis cushions on Diamond tables bank **~10% / 0.25–1.0 diamond shorter** in TP B.28: 7' Diamond bar-box `[1.60..8.59]` vs 9' Olhausen `[1.38..7.74]`).
   - **High-speed bank shortening**: As speed rises (`> 2.5 m/s`), two mechanisms shorten banks: (a) a fast ball arrives **sliding** (less topspin `ω_T` to drive forward exit curve and friction throw) and (b) nose compression (`d ~ 2–8 mm`) wraps rubber ahead of the ball, rotating the effective contact normal toward the ball's exit vector (`Δθ_n ∝ d / R`) and increasing rebound compression ("throwback").
   - **Sidespin**: Running spin lengthens (`1/3, 2/3, full` spin ≈ `1, 2, 3` diamonds lateral shift on perpendicular kick); reverse left spin (`k_S = -2`) can reverse rebound across the normal (`α' = 106.5°` at `α = 90°`, Alharbi §3.5 / Mathavan Fig. 11).
3. **Vertical Nose Impulse & Hop (`v_y`)**:
   - From Mathavan Eq. (3c, 8), normal impulse `P_I` inclined downward at `θ` induces bed reaction `P_C = P_I (sin θ + μ_w sin φ cos θ)` while `ż_G = 0` holds. At low/moderate speed (`v_n ≤ 2.5 m/s`), the slate supports `P_C` and high topspin (`ω_T > v/R`) only slightly unloads it. At high `v_n` or low nose height (`< 0.62 D`), elastic nose rebound + rubber deflection release an upward vertical velocity component **`v_y ∝ v_n (0.27 - sin θ_eff)`** (`~0.1–0.5 m/s` hop at break/power bank speeds) and generate rail-groove bed wear when `h > 0.645 D`.

---

## 2. Ball-Ball Vertical Hop, Slate Restitution, Continuous Jump & Rack Solver

### 2.1 Vertical Tangential Friction Lift (`j_t * t_y`) in Ball-Ball Impacts

Primary source: **Dr. Dave TP B.5** (<https://drdavepoolinfo.com/technical_proofs/new/TP_B-5.pdf>), Follow Ball Hop FAQ (<https://drdavepoolinfo.com/faq/follow/ball-hop/>), **HSV B.46**.

For a rolling or topspin cue ball (`ω_x/z` producing upward surface velocity at contact) hitting an OB squarely (`e_b = 0.94`, `μ_b = 0.06` clean; higher with chalk/cling), normal impulse $F'_n = \frac{1+e_b}{2} m v$ generates upward tangential friction impulse $F'_t = \mu_b F'_n$, giving vertical launch speed, hop height, and flight duration:

$$v_y = \frac{\mu_b (1 + e_b)}{2}\, v, \qquad h_{\text{hop}} = \frac{\bigl[\mu_b (1 + e_b) v\bigr]^2}{8 g}, \qquad \Delta t_{\text{air}} = \frac{\mu_b (1 + e_b)}{g}\, v$$

| Shot Speed `v` | `v_y` (`μ_b=0.06, e_b=0.94`) | Hop Height `h_hop` | Air Time `Δt_air` | Real-World Effect |
|---|---|---|---|---|
| **7 mph** (`3.13 m/s`, medium) | `0.182 m/s` | **1.7 mm** (`0.067"`) | `0.037 s` | Negligible; micro-skid delay |
| **12 mph** (`5.36 m/s`, fast) | `0.312 m/s` | **5.0 mm** (`0.196"`) | `0.064 s` | Delays follow forward bend |
| **20 mph** (`8.94 m/s`, power) | `0.520 m/s` | **13.8 mm** (`0.544"`) | `0.106 s` | Visible follow hop; overcut if airborne |

### 2.2 Slate Vertical Restitution (`e_slate`), Chatter Cutoff & Continuous Elastic Jump

Sources: **Dr. Dave TP B.10** (<https://drdavepoolinfo.com/technical_proofs/new/TP_B-10.pdf>), **TP A.30** (<https://drdavepoolinfo.com/technical_proofs/new/TP_A-30.pdf>), **TP B.20** (<https://drdavepoolinfo.com/technical_proofs/new/TP_B-20.pdf>), **Cue Tip Contact Time FAQ** (<https://drdavepoolinfo.com/faq/cue-tip/contact-time/>), **BD Oct 2023** (<https://drdavepoolinfo.com/bd_articles/2023/oct23.pdf>), **Cross 2002** *Am. J. Phys.* 70 & compliant strike analysis (<https://www.incidentalfindings.org/billiards-simulator/bed_bounce.html>, <https://www.incidentalfindings.org/billiards-simulator/compliant_strike.html>).

- **Slate COR (`e_t` / `e_slate`) & bounce map (TP B.10)**: Literature range **`e_t = 0.50–0.70`** (Alciatore nominal **0.60**; pooltool `0.50`). On each bed bounce with backspin/grip check (Cross 2002):
  $$v'_{n} = e_t v_n, \qquad F'_n = m_b (1 + e_t) v_i \sin\theta_i, \qquad F'_t = \min\!\left(\mu_s F'_n,\ \frac{m_b |v_{\text{slip}}|}{3.5}\right)$$
  $$\theta_{i+1} = \arctan\!\left(\frac{e_t}{\cot\theta_i - \mu_s(1 + e_t)}\right), \qquad \Delta\omega = \frac{5 F'_t}{2 m_b R}, \qquad d_{i+1} = \frac{v_{i+1}^2 \sin(2\theta_{i+1})}{g}$$
  **Chatter cutoff**: Terminate micro-bounces when `d_{i+1} < 2.5 mm` (`0.1"`) and `θ_{i+1} < 1°` (TP B.10), or `h < 5 mm` (`v_y < 0.31 m/s` at `e_t = 0.6`).
- **Continuous Elastic Tip-to-Slate Jump & Double-Hit Clearance (TP A.30 + Walton–Braun)**:
  - Cue-ball speed & efficiency (`m_r = m_b / m_s`):
    $$v_b = v_s \frac{1 + e_{\text{tip}}}{1 + m_r} \ (\text{center}), \qquad \eta = \frac{(1 - m_r e_{\text{tip}})^2 + m_r (1 + e_{\text{tip}})^2}{(1 + m_r)^2}, \qquad v_s' = v_s - m_r v_b$$
  - Tip contact times (HSV A.77–A.81): **0.8 ms** (phenolic), **1.0–2.0 ms** (standard leather), **2.0–3.0 ms** (soft leather at slow speed); contact distance `≈ 3 mm` (`0.1"`, TP B.20).
  - Walton–Braun compliant spring (`k_load = k_1`, `k_unload = k_1 / e^2`, `t_c = (π/2) sqrt(m / k_1) (1 + e)`): clean jump occurs when **tip separates (`v_b > v_s'`) before slate compression rebound (`t_slate ≈ 1 ms`) drives CB back into the tip**.
  - **Jump cue vs playing cue**: Jump cue (`m_s ≈ 0.25–0.34 kg`, `m_r ≈ 0.49–0.67`, phenolic `e_tip ≈ 0.81–0.87`, `t_tip ≈ 0.6–0.8 ms`) gives large `v_b / v_s` and rapid tip drop-off, cleanly jumping at **`elev ≈ 20°–45°`** (`45°` optimal per BD Oct 2023). Playing cue (`m_s ≈ 0.54 kg`, `m_r ≈ 0.31`, leather `e_tip ≈ 0.73`, `η ≈ 0.87–0.89`, `t_tip ≈ 1.0–1.5 ms`) retains forward speed (`v_s' > 0`), risking double-hit / scoop unless `elev ≳ 35°–45°` and grip is relaxed.
  - **Ball-ball Double-Hit rule (WPA 3.7)**: Foul if `v_cb · t_tip > g` (gap `g > 0`), unless cut is a near-tangent graze (`≲ 3°–5°`) or balls are declared frozen (`g = 0`).

### 2.3 Symmetric Rack Impulse Solver for 15-Ball & 9-Ball Breaks

Primary source: **Smith, Kaufman, Vouga, Tamstorf & Grinspun 2012** *Reflections on Simultaneous Impact*, ACM TOG / Columbia (`rosi.pdf`, <https://www.cs.columbia.edu/cg/rosi/rosi.pdf>, §5 & §9–10).

| Solver Method | Symmetry (`SYM`) | Kinetic Energy (`HAM`) | Break-Away (`BRK`) | Failure Mode on 9/15-Ball Rack |
|---|---|---|---|---|
| **Fixed-order Gauss-Seidel** | **Breaks on impact 1** | Conserves (pair) | Yes | Order-dependent asymmetric scatter (Fig. 5, 7) |
| **Jacobi** | Preserves | **Fails** (parasitic damping or blow-up) | Yes | Rapid energy crawl / DMV instability (Fig. 7, 8) |
| **Standard LCP** | Preserves | Conserves (or dissipative) | **Fails** (sticky) | Rack coheres like Velcro (Fig. 6) |
| **Generalized Reflections (GR)** | **Preserves** | **Conserves** (`c_r=1`) | **Preserves** | Exact interpolant `q̇^+ = (1-c_r)q̇^+_0 + c_r q̇^+_1` avoids inelastic collapse |

- **Inelastic collapse risk**: Pairwise propagation with `c_r < 1` diverges into infinite bounces below critical `c_r` (`0.0717` for 3 balls, climbing sharply toward `1.0` as rack size reaches 10–16 balls, Fig. 4c).
- **Deterministic 240 Hz mitigation**: Replace fixed `i < j` Gauss-Seidel sweeps with either (a) **symmetric / wave-front Jacobi-averaged pairwise shock pass** (average impulses over all active simultaneous contacts per wave, or apply deterministic forward/reverse alternating parity sweeps + exact contact-graph breadth-first layer ordering from the apex ball), or (b) small-system QP/GR energetic interpolation (`N ≤ 16` balls, `≤ 42` constraints, trivial with Goldfarb-Idnani dual active set per §7).

---

## 3. Snooker Cloth Nap (`Cloth Nap`)

Primary sources: **Mathavan et al. 2009** *Am. J. Phys.* 77(9) (<https://drdavepoolinfo.com/physics_articles/ajp_09_hsv_article.pdf>), **WPBSA Official Rules** §1 (<https://wpbsa.com/wp-content/uploads/2198_WPBSA-Rulebook-2024-25.pdf>), **WSP Textiles / Strachan** (<https://strachan.co/snooker-cloth>, <https://wsptextiles.com/2025/06/10/the-importance-of-the-nap-on-a-snooker-cloth>), **Iwan Simonis** (<https://www.simoniscloth.com/product/simonis-860>, <https://www.simoniscloth.com/product/simonis-strachan-6811-english-snooker>), OpenBilliards Cloth Calibration (<https://raw.githubusercontent.com/facebookexperimental/openbilliards/main/docs/research/cloth-calibration.md>).

| Cloth Type & Spec | Construction & Weight | `μ_slide` | `μ_roll` (base) | Sidespin Decay `α` | Directional Nap Behavior |
|---|---|---|---|---|---|
| **Strachan No. 10 Championship** (WST) | 100% Merino wool, `495 g/m²`, `191 cm`, Anti-Kick™ | `0.178–0.245` (**0.212**) | `0.0127–0.0129` (**0.0128**) | **22 rad/s²** | Fine brushed nap baulk → top; milder nap than 6811 |
| **Strachan 6811 Tournament** | 100% Merino wool, **480 g/m²** (`30 oz`) / **515 g/m²** (`32 oz`), `193 cm` | `~0.18–0.24` (typ `0.21`) | `~0.012–0.014` | `~20–24 rad/s²` | Pronounced directional nap baulk → black spot |
| **Simonis 860** (9-Ball standard) | Combed worsted 90/10 wool/nylon | `0.15–0.40` (**0.20**) | **0.0090–0.0105** (`0.010`) | **~10 rad/s²** | **Napless** (zero directional bias, no pill/shed) |

- **Longitudinal asymmetry (`with-nap` vs `against-nap`)**: Strachan cloths lay wool fibers from **baulk → top (black) cushion**. Mathavan 2009 measured `a_roll = 0.124–0.126 m/s²` (`μ_roll = 0.0127–0.0129`) across shots without isolating directional bias, noting Williams (2002) reported directional resistance differences; coaching/WPBSA consensus places effective asymmetry in `Δμ_roll ≈ ±0.0008–0.0018` (`±6%–14%` around `0.0128`, stronger on brushed 6811/humid tables, weaker on sheared No. 10).
- **Slow-speed lateral nap drift**: On slow rolling shots (`v ≲ 0.45 m/s`) moving diagonally or across the table (`|sin ψ| > 0`), laid fibers exert an asymmetric lateral reaction (`a_lat ∝ μ_nap · g · sin ψ` or grain-aligned deflection toward the down-table nap direction, plus amplified low-speed fade when playing against the nap), whereas worsted Simonis 860 exhibits zero nap drift.

---

## 4. Comparison vs `src/physics/PhysicsWorld.ts` & `src/physics/tableSpecs.ts`

| Area | Current LeaffishPool Implementation | Benchmark Gap & Target Upgrade |
|---|---|---|
| **Cushion Height & Snooker** | `tableSpecs.ts:340` sets `cushionHeight = 1.27 * R` for all modes (`chinese8`, `nineBall`, `snooker`). | Keep `1.27 R` for pool/Chinese 8; set **`1.37–1.40 R`** (`36 mm`) for `snooker` (Mathavan 2009/2010). |
| **Cushion Dwell & Bank Shortening** | `PhysicsWorld.ts:819` uses `eEff = min(0.93, baseE * (0.94 + 0.08 * exp(-0.24 * v_n)))` (no compression/dwell angle rotation, no vertical launch `v_y`). | Replace ad-hoc `eEff` with speed-damped `e(v_n)` calibrated against `v_n ≤ 2.5 m/s` + rubber-compression normal rotation (`Δθ_n ∝ d/R` above `2 m/s`) + vertical nose impulse `v_y` when `v_n > 2.5 m/s` or `h ≠ 1.27 R`. |
| **Ball-Ball Vertical Hop** | `PhysicsWorld.ts:990-1010` computes 3D `tanY`/`ty`, but **omits `jt * ty` from `a.vy` and `b.vy`** (only updates `vx, vz` and spin). | Apply `a.vy += jt * ty` and `b.vy -= jt * ty` (TP B.5) so follow/topspin impacts launch `h_hop ≈ 1.7–13.8 mm` naturally. |
| **Slate COR & Jump Strike** | `PhysicsWorld.ts:512` uses `e_slate = 0.45`, `0.18 m/s` cutoff; `applyCueStrike` (`348-352`) uses heuristic `cue.vy = 0.48 * v * sinE * boost`. | Raise `e_slate` to **`0.55–0.62`** (TP B.10 typ `0.60`), cutoff `v_y < 0.25 m/s` (`h < 3.2 mm`); model sub-ms Walton–Braun tip–slate compliant bounce (`t_tip = 0.8–1.5 ms`, `t_slate ≈ 1 ms`) for continuous jump & Double-Hit onset. |
| **Rack Break Symmetry** | `PhysicsWorld.ts:898-1020` runs 8 passes of fixed `i < j` Gauss-Seidel. | Upgrade to BFS wavefront/symmetric Jacobi-averaged normal impulses or alternating parity sweeps (Smith et al. 2012) to eliminate break asymmetry. |
| **Snooker Cloth Nap** | `tableSpecs.ts:207` `napBias = 0.0012` (`±9.6%` longitudinal on `0.0125`), `PhysicsWorld.ts:569` `muEff = max(0.004, muRoll - napBias * dirX)`; no lateral drift. | Keep longitudinal `napBias ∈ [0.0008, 0.0018]` (`6811` vs `No. 10`); add slow-roll (`v < 0.45 m/s`) lateral nap deflection along `+x` (baulk→top grain) and `μ_slide(v_slip)` taper below `0.3 m/s`. |
