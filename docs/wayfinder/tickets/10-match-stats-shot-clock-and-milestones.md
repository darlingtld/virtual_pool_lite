---
id: WF-10
title: Match Statistics, Shot Clock & Milestone Callouts Spec
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - WF-09 (Race Match, Named AI Personas & Career Ladder Design)
---

## Question

What match telemetry, pace controls, and celebratory callouts should ship alongside Race Match and Career Ladder?
1. **Match & Lifetime Statistics**: Exact metrics tracked per frame, per match, and lifetime (pot percentage, safety success rate, longest run / **Break & Run** count, Snooker 50+ / century breaks, foul count, average shot time) and where the post-match summary surfaces.
2. **Shot Clock**: Optional per-shot countdown (e.g., 30s / 45s / 60s), extension allowance per frame, audio/visual final-5-second cue, and foul adjudication on expiry.
3. **Milestone Callouts**: Clean, non-intrusive lounge-style notifications for Break & Run, Golden Break, 50+ / 100+ Snooker break, and tournament victories.


## Resolution

### Locked Decision
1. **Match & Lifetime Telemetry (`MatchStats` + `PlayerStats`)**:
   - **Post-frame / post-race comparison card** (player vs opponent): **Pot %** (legal pots / non-safety attacking shots), **Best Run / High Break**, **Safety Success %** (safeties that deny opponent a pot on next visit), **Fouls**, and **Average Shot Time**.
   - **Lifetime Career Profile (`localStorage`, per discipline)**: cumulative averages plus **Break & Run** count, **Golden Break** count, **Snooker 50+ / Century (100+) breaks**, **Drill 3-Star count**, and **Tournament Trophies**.
2. **Shot Clock Rules & Ergonomics**:
   - **Defaults**: OFF in Practice Sandbox, Drills, Career T1, and Career T2; optional `Off / 30s / 45s / 60s` in Quick Match; ON by default in Career **T3 Pro Tour (`45s`)** and **T4 Masters (`35s`)**.
   - **Time Extension**: `1× +30s` extension per player per frame, triggered via **`Y` key** or clicking the `+30s` badge beside the clock (chosen to avoid conflicting with `T` aim assist, `R` spin reset, and `P` replay).
   - **Clock behavior & expiry**: ticks only during active `AIMING` / `BALL_IN_HAND` (auto-freezes in Menu, Replay `P`, and Decision dialogs); final **5 seconds** shifts ring amber/red with subtle mechanical tick; expiry awards standard foul (Chinese 8-Ball / 9-Ball Ball-in-Hand; Snooker 4-pt penalty + turn loss).
3. **Restrained Lounge-Style Milestone Callouts**:
   - Non-blocking warm-gold glass toast banner (`2.6 s` auto-fade, subtle chime, zero arcade confetti) for: **Break & Run**, **Golden Break**, **Snooker 50+ / Century 100+**, **Bank / Jump Pot**, **Drill 3-Star Mastery**, and **Tournament Champion / Gear Unlock**.