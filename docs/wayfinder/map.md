---
id: WF-MAP
title: VP4-Parity Realism & Playability Roadmap
label: wayfinder:map
tracker: local-markdown
tickets_dir: ./tickets
---

# VP4-Parity Realism & Playability Roadmap

## Destination

Produce a complete, decision-locked product and engineering specification that closes the gap between LeaffishPool and Virtual Pool 4 across two co-equal tracks — **Authentic Billiards Physics & Tactile Feel** (3D Pocket Acceptance, Table Condition, Realism Presets, Cue Kit, Target-Ball Sighting, Shot Replay) and **Long-Term Playability** (Practice Sandbox with Undo/Retry, Drills, Race Match, Career Ladder with styled AI personas, and match statistics) — ready for multi-stage implementation handoff.

## Notes

- **Domain**: 3D billiards simulation (`LeaffishPool`: TypeScript + Three.js 240Hz 6-DOF engine + macOS Swift 6 WKWebView shell). See `GLOSSARY.md` for canonical terminology.
- **Mode**: Plan, don't do. Each ticket resolves a decision and records its specification; implementation happens only after the map's frontier clears and hands off.
- **Skills to consult**: `grilling` and `domain-modeling` for decision tickets; `prototype` for feel/camera/pocket-behavior tickets; `research` for external physics & VP4 benchmark tickets.
- **Standing preferences**:
  - Core physical realism (3D Pocket Acceptance, Lip Hang, Spit-Out, 3D pocket drop, Table Condition, Double-Hit) applies universally.
  - Execution-punishment realism (Stroke Straightness lateral error, Chalk Wear, Aim Assist caps) scales cleanly via **Realism Presets** (`Club` / `Pro Sim` / `VP4 Hardcore`) plus individual overrides so newcomers aren't alienated while veterans get VP4 authenticity.
  - Bilingual ZH/EN UI and macOS native pointer-lock ergonomics remain first-class invariants.

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [3D Pocket Acceptance, Shelf Physics & Cue Shaft Benchmarks](./tickets/01-pocket-physics-and-cue-benchmarks.md): Captured WPA/WPBSA/CBSA shelf depth & jaw cut geometry, speed-dependent lip hang vs spit-out bands, TDF-calibrated cloth/cushion ranges, Play/Break/Jump cue COR & squirt figures, and the `v_cb · t_tip > gap` Double-Hit criterion.
- [VP4 Sighting, Stroke Fidelity, Practice & Career Benchmarks](./tickets/02-vp4-ux-practice-and-career-benchmarks.md): Documented VP4's modal stance & target-ball sighting flow, deterministic `R` shot replay (`1/32×–1×`), lateral stroke-straightness & chalk wear conventions, `U` undo/saved-setup drills, and Pro Tour / named AI persona / stats loops.
- [3D Pocket Acceptance, Lip Hang & Spit-Out Model](./tickets/03-pocket-acceptance-lip-hang-spit-out.md): Locked ballistic one-sided slate drop-lip + sealed jaw/back-liner 3D model (standard shelves 44/36/34 mm, `eJaw` 0.88/0.86/0.85, ~4 mm lip-hang bevel band, 3D fall settlement at `y <= -75 mm`).
- [Table Condition Presets & Double-Hit Foul Specification](./tickets/04-table-condition-and-double-hit.md): Locked 3 Table Condition presets (`club` / `tournament` / `pro_tight`) + 2 semantic overrides (cloth speed, pocket tightness), deterministic Double-Hit hazard (`0.5–15 mm`, `minSafeElevDeg`) with pre-strike HUD warning, and `Frozen Ball` vs Snooker `Touching Ball` adjudication.
- [Realism Presets, Stroke Straightness & Chalk Wear Contract](./tickets/05-realism-presets-stroke-straightness-chalk.md): Locked `club` / `pro_sim` / `vp4_hardcore` preset matrix + custom overrides, forward-only VP4 lateral stroke straightness with deadzone & 1.8s post-shot badge, and visible safe-ring shrinking Chalk Wear (`K` key to re-chalk).
- [Target-Ball Sighting Camera & Shot Replay Experience](./tickets/06-target-ball-sighting-and-shot-replay.md): Locked dual-mode `G` Target-Ball Sighting (tap toggle / hold peek, `Tab` pocket & `N` ball cycle, `0.000°` aim lock, blocked mid-stroke) and `P` deterministic Replay (`0.125×–1×`, default `0.25×` Pocket-Cam, covers human + AI shots, zero live-state mutation).
- [Cue Kit (Play / Break / Jump) Physics & Switching Flow](./tickets/07-cue-kit-physics-and-switching.md): Locked distinct physical profiles (Play leather/LD upgrade path, Break `+14%` phenolic energy/`0.58R` spin cap, short `1.06m` Jump cue `elev >= 20°`, Snooker ash-only compliance), smart auto-break + `F` manual cycle + `>= 24°` jump prompt, and starter access to all 3 base cues.
- [Practice Sandbox, Undo/Retry & Core Drills Specification](./tickets/08-practice-sandbox-undo-and-drills.md): Locked `L` overhead free ball editor, 10-step `U` Undo/Retry stack preserving pre-shot aim/spin/elevation, 20-slot local + JSON saved setups, and 9 curated Drills with 3D cloth target landing zones and mastery stars.
- [Race Match, Named AI Personas & Career Ladder Design](./tickets/09-race-match-ai-personas-and-career.md): Locked Race to 1/3/5/7 (Alternate Break default + auto-resume), 8 named tactical AI personas extending `ShotPlanner` (incl. `humanErrorChance`), and a 4-tier Career Ladder pairing Table Conditions, Realism floors, and authentic Cue Kit / trophy unlocks.
- [Match Statistics, Shot Clock & Milestone Callouts Spec](./tickets/10-match-stats-shot-clock-and-milestones.md): Locked post-match comparison & lifetime per-mode telemetry (Pot %, Safety %, Break & Run, 50+/100+), optional/T3-T4 Shot Clock with 1× `+30s` (`Y` key) extension & auto-freeze, and warm-gold 2.6s lounge milestone toasts.
- [HUD, Keymap & Menu Information Architecture Consolidation](./tickets/11-hud-keymap-and-menu-consolidation.md): Locked zero-clutter 4-corner HUD (docked Equipment/Chalk strip, contextual Replay/Practice pills, Shot Clock on scoreboard), conflict-free full keymap (`G/P/F/K/L/U/Y` + contextual footer + `H` 2-tab drawer), and 4-tab `MenuModal` Hub.
- [3D Pocket Chute, Chalking & Lounge Ambience Audio Spec](./tickets/12-audio-pocket-chalk-and-ambience.md): Locked 100% procedural Web Audio upgrades — distinct jaw rattle / back-liner thud / pocket-chute multi-ball clack, phenolic Break/Jump timbre, `K`-key grainy chalk scrape, 5s Shot Clock tick, warm milestone chime, and opt-in (default-off) Lounge Ambience.
- [Phased Implementation & Verification Handoff Plan](./tickets/13-phased-implementation-handoff.md): Locked 4 shippable milestones (M1 Pocket/Table Physics → M2 VP4 Feel/Sighting/Replay/Cue Kit → M3 Practice/Drills → M4 Race/8 AI Personas/Career/Stats/4-Tab Hub), throwaway prototype branch archival, lossless v2 `localStorage` migration, and 4-gate verification per milestone.

## Not yet specified

<!-- All fog graduated into live tickets (WF-11, WF-12, WF-13). -->

## Out of scope

- **Online networked multiplayer & matchmaking**: Local 2P hotseat and single-player AI/Career cover this effort; networked sync and lobby infrastructure are beyond the destination.
- **3D animated human player avatars**: First-person cue-and-table immersion matches VP4's focus; skeletal character rigs add complexity without improving shot feel.
- **Ball skid / cling (static electricity throw anomalies)**: Invisible random contact-friction spikes feel indistinguishable from physics bugs to most players; excluded intentionally.
- **Virtual betting / gambling chips economy**: Keep progression focused on pure cue-sports mastery, tournament trophies, and equipment rather than wagering mechanics.
