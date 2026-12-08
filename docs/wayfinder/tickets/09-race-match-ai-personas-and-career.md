---
id: WF-09
title: Race Match, Named AI Personas & Career Ladder Design
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - WF-02 (VP4 Sighting, Stroke Fidelity, Practice & Career Benchmarks)
  - WF-05 (Realism Presets, Stroke Straightness & Chalk Wear Contract)
---

## Question

How should multi-frame competition and single-player progression be structured across **Race Match** and **Career Ladder**?
1. **Race Match**: Supported race targets (Single Frame, Race to 3 / 5 / 7), alternating vs winner-breaks rules per mode, and mid-match resume persistence.
2. **Named AI Personas**: Beyond scalar aim/speed noise (`novice`/`club`/`pro`/`master`), how 6–8 distinct opponents differ in tactical weights inside `ShotPlanner` (pot aggression vs safety threshold, position-play horizon, bank/kick willingness, break power).
3. **Career Ladder**: Tier/tournament structure across Chinese 8-Ball, 9-Ball, and Snooker, progression save model, and clear criteria for advancing ranks.

## Resolution

### Locked Decision
1. **Race Match Format & Auto-Resume Persistence**:
   - Support **Single Frame (1)**, **Race to 3**, **Race to 5**, and **Race to 7** (Snooker defaults to `1 / 3 / 5`; Chinese 8-Ball & 9-Ball offer `1 / 3 / 5 / 7`).
   - Support **Alternate Break** (default for Chinese 8-Ball, Snooker, and Career Ladder to prevent one-sided AI run-outs) and optional **Winner Breaks** (classic 9-Ball toggle).
   - Automatically persist active Race Match state (frame scores, breaker rotation, opponent persona, tournament context) to `localStorage` after each frame so quitting and reopening resumes seamlessly.
2. **8 Named Bilingual AI Personas Extending `ShotPlanner.TierConfig`**:
   - Extend `TierConfig` with 5 tactical personality weights: `potAggression` (pot vs safety score threshold), `safetyBias`, `positionWeight`, `breakAggression`, and `humanErrorChance` (small execution-failure / miscue chance on extreme shots so top tiers stay believable).
   - **Novice**: **小陈 (Benny)** (reckless potter, minimal safety), **林婉 (Maya)** (cautious soft potter, avoids thin cuts).
   - **Club**: **阿豪 (Rocky)** (power breaker & long-pot gambler), **周叔 (Old Zhou)** (veteran safety & rail-freeze specialist).
   - **Pro**: **苏菲 (Sophy)** (smooth high/draw position player), **马库斯 (Marcus)** (bank/kick specialist & fearless long potter).
   - **Master**: **严律 (Victor)** (clinical safety & snooker trapper), **九哥 (Curly)** (all-around champion run-out artist honoring VP4's Curly, retaining subtle human error on extreme shots).
   - Quick Match lets players choose either the 4 generic tiers or any unlocked named persona.
3. **4-Tier Career Ladder & Grounded Equipment Unlocks** (pure competitive progression, zero gambling/chips; independent or combined across Chinese 8-Ball, 9-Ball, and Snooker):
   - **Tier 1 — Neighborhood Rookie Cup** (`club` Table Condition, `club` Realism floor, Race to 3 × 2 rounds: Benny → Maya) → Unlocks new felt palette + custom Club Play Cue finish.
   - **Tier 2 — City Club Open** (`tournament` Table Condition, `club` Realism floor, Race to 3 × 2 rounds: Rocky → Old Zhou) → Unlocks **Low-Deflection LD Play Cue (`1.8°` squirt)**.
   - **Tier 3 — Pro Tour Championship** (`tournament` Table Condition, **`pro_sim` Realism floor**, Race to 5 × 2 rounds: Sophy → Marcus) → Unlocks **Pro Chalk-Retention Tip (`-20%` wear)** + custom Break/Jump cue finishes.
   - **Tier 4 — Masters Invitational** (**`pro_tight` Table Condition**, **`pro_sim` Realism floor**, gold Master crest if cleared on `vp4_hardcore`, Race to 5 × 2 rounds: Victor → Curly) → Unlocks **Master Carbon Custom Cue** + Championship Trophy showcase.
