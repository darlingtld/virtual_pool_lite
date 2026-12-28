---
id: cushion-hop-and-cloth-nap-benchmarks
title: Cushion Compression, Vertical Ball Hop & Snooker Cloth Nap Benchmarks
parent: ../map.md
status: closed
assignee: WritePhysicsBenchmarks
label: wayfinder:research
blocked_by: []
---

## Question

What are the authoritative real-world physical models, equations, and empirical parameter ranges for upgrading LeaffishPool's 6-DOF table mechanics without destabilizing 240Hz fixed-step determinism?

Investigate primary sources (Dr. Dave Alciatore / Colorado State billiards physics technical proofs, Mathavan et al. 2010 *Proc. IMechE Part C* cushion impact dynamics, Cross / Marlow rigid-sphere impact studies, and WPBSA / Strachan 6811 vs Simonis 860 cloth specifications) covering:
1. **Bank Shortening & Cushion Dwell**: How K66 (pool) and L-block (snooker) rubber nose compression, finite contact dwell (`~1–2 ms`), effective normal rotation under high-speed normal force, and speed/spin-dependent restitution govern **Bank Shortening** across `0.5–8 m/s`, plus the vertical pitch/launch impulse (`vy`) imparted when nose height (`~0.635 D` / `1.27 R`) strikes above the ball's center of mass.
2. **Vertical Ball-Ball Hop, Slate Restitution & Continuous Elastic Jump**: Vertical tangential friction impulse (`jt * ty`) during topspin/stun ball-ball impacts that lifts the cue ball or object ball slightly airborne, slate vertical restitution (`e_slate`) and chatter damping thresholds, continuous elastic cue-tip-to-slate rebound criteria for jump shots (as a function of elevation angle, shaft effective mass, tip COR, and **Double-Hit** clearance), and symmetric impulse solver techniques (randomized Gauss-Seidel vs Jacobi shock propagation) for unbiased 15-ball and 9-ball break racks.
3. **Snooker Cloth Nap (`Cloth Nap`)**: Measured rolling friction asymmetry (`muRoll` with-nap vs against-nap) and slow-speed lateral nap drift / curve rates on traditional woolen napped Strachan snooker baize compared with napless worsted pool cloth.

## Resolution

Full primary-source report archived on throwaway branch [`research/cushion-hop-and-cloth-nap`](https://github.com/darlingtld/virtual_pool_lite/blob/research/cushion-hop-and-cloth-nap/docs/research/cushion-hop-and-cloth-nap-benchmarks.md) (`git show research/cushion-hop-and-cloth-nap:docs/research/cushion-hop-and-cloth-nap-benchmarks.md`).

- **Cushion geometry, dwell & Bank Shortening**: WPA K66 pool nose sits at `0.635 D = 36.3 mm` (`1.27 R`, contact angle `15.66°`), while snooker L-block sits higher at `1.37–1.40 R` (`21.8°–23.6°`). Mathavan et al. (2010) show rigid-rail impulse breaks down above `v_n = 2.5 m/s`; 40–45 Shore A rubber indents `1.3–8.7 mm` (`9–16 ms` dwell), producing up to `~1.0` diamond (`~10%`) **Bank Shortening** on fast banks (Dr. Dave TP B.28) alongside upward nose pitch.
- **Ball-ball vertical friction hop (`j_t * t_y`)**: Per Dr. Dave TP B.5 (`mu_b = 0.06`, `e_b = 0.94`), follow/stun ball-ball impacts impart vertical launch `v_y = mu_b * (1 + e_b) * v / 2` (`1.7 mm` hop at `3.13 m/s`, `5.0 mm` at `5.36 m/s`, `13.8 mm` at `8.94 m/s`); `PhysicsWorld.ts` already computes `ty` but omits `jt * ty` from `vy`.
- **Slate COR & continuous elastic jump**: Slate vertical restitution spans `e_slate = 0.50–0.70` (TP B.10 nominal `0.60`, vs `0.45` currently) with chatter cutoff below `h < 2.5–5 mm`; Walton-Braun compliant tip-slate rebound separates jump cues (`0.25–0.34 kg`, phenolic `e_tip = 0.81–0.87`, `t_tip = 0.6–0.8 ms`) from play cues (`0.54 kg`, leather `e_tip = 0.73`, `t_tip = 1.0–2.0 ms`) across `20°–45°` elevation under `v_cb * t_tip <= gap`.
- **Symmetric break rack solver**: Smith et al. (2012, *Reflections on Simultaneous Impact*) prove fixed `i < j` Gauss-Seidel introduces immediate rack break asymmetry, while pure Jacobi loses energy; wavefront-ordered or Generalized Reflections (`c_r` blending) restores unbiased 9-ball and 15-ball rack dispersion.
- **Snooker Cloth Nap (`Cloth Nap`)**: Strachan 6811/No. 10 pure Merino napped baize (`480–515 g/m^2`) exhibits `mu_roll = 0.0128` and `22 rad/s^2` sidespin decay (Mathavan 2009) vs worsted Simonis 860 (`mu_roll = 0.0090–0.0105`, `~10 rad/s^2`), pairing `±6%–14%` longitudinal `napBias` (`0.0008–0.0018`, matching existing `tableSpecs.ts` `0.0012`) with slow-roll (`v < 0.45 m/s`) lateral drift along the baulk-to-top grain.
