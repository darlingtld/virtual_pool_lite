---
id: WF-08
title: Practice Sandbox, Undo/Retry & Core Drills Specification
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - WF-02 (VP4 Sighting, Stroke Fidelity, Practice & Career Benchmarks)
---

## Question

What exact interactions and content scope should define the **Practice Sandbox** and **Drills** mode?
1. **Practice Sandbox**: Drag-and-drop placement/removal of any ball on any table type (Chinese 8-Ball, 9-Ball, Snooker), instant **Undo / Retry Last Shot** stack (restoring exact ball positions, aim yaw, spin, and elevation for iterative practice), and saving/loading custom layouts in `localStorage`.
2. **Drills**: How many starter drills per discipline, exact pass/scoring criteria (e.g., target zone landing for position play, consecutive pot streaks, snooker escape count), and whether drills allow instant retry with parameter tweaks.

## Resolution

### Locked Decision
1. **Practice Sandbox Ball Editor (`L` Key) & 10-Step Undo/Retry Stack (`U` Key)**:
   - Pressing **`L`** (or clicking top `摆球编辑` / `Edit Layout`) switches to an unobstructed overhead editor where the player can drag-and-drop any ball (with automatic overlap & rail bounds validation), add/remove balls from a side rack tray, reset a standard rack, or clear to Cue + 1 Object ball; table discipline (`chinese8` / `nineBall` / `snooker`) and Table Condition can be switched freely.
   - Before every shot in Practice Sandbox / Drills, push a deterministic snapshot `{ balls, aimYaw, tipX, tipY, elevationDeg, powerLimit, activeCue }` onto a **10-shot undo stack**. Pressing **`U`** instantly restores the exact pre-shot table AND the player's prior aim/spin/elevation so they can micro-adjust and retry immediately (combining seamlessly with **`P`** slow-mo replay).
2. **Saved Setups (`localStorage` + JSON Share Code)**:
   - Persist up to **20 named custom setups** locally (storing mode, Table Condition, active ball coordinates, and optional saved aim yaw).
   - Support one-click **Export JSON** (copy compact setup string) and **Import JSON** (paste to load) with zero backend requirement.
3. **9 Curated Starter Drills with 3D Cloth Position Zones & Star Rating**:
   - **Fundamentals**: (1) Straight Stun Shot (9-Ball, 3-in-a-row stopping inside 3D target zone), (2) 30°/45° Classic Cuts (Chinese 8-Ball, 5-ball clear, max 1 miss), (3) 12ft Snooker Long Pots (Snooker, 3/5 blue/pink long straight pots).
   - **Position & Spin**: (4) Draw-Back Position (9-Ball, pot 1 → draw into 3D target ring → pot 2), (5) Follow Around Rails (Chinese 8-Ball, high follow into zone → 3-ball run), (6) Side English Off-Rail Shape (9-Ball, running side off 1 rail into zone → pot 9).
   - **Match Craft**: (7) Rail Cuts & Cross-Corner/Side Banks (9-Ball, 2/3 banks), (8) Obstacle Jump Shot (9-Ball, Jump Cue over blocker to pot target), (9) 1- & 2-Rail Snooker Escapes (Snooker, 2/3 legal hits from snookered positions).
   - Position drills render crisp translucent **3D target landing rings** directly on the cloth. Players may use `T` aim assist freely to learn, while earning the **3-Star Mastery badge** requires completing the drill with full aim-assist disabled or under `pro_sim` / `vp4_hardcore`.
