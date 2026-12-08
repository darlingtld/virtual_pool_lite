---
id: WF-11
title: HUD, Keymap & Menu Information Architecture Consolidation
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by: []
---

## Question

Now that all core features are locked (`Table Condition`, `Realism Presets`, `Chalk Wear`, `Cue Kit`, `Target-Ball Sighting`, `Shot Replay`, `Practice Sandbox / Drills`, `Race Match / Career Ladder`, `Shot Clock`, and `Milestone Callouts`), how should we consolidate:
1. **In-game HUD real estate**: Where the Chalk Wear cube/meter, Cue Kit badge, Shot Clock ring + `+30s` extension, post-shot Stroke Straightness badge, and `Replay (P)` button live without crowding first-person sightlines or overlapping on `1280×800` / `1440×900` macOS screens?
2. **Complete conflict-free Keymap**: Finalize one non-overlapping keyboard map across Aiming, Sighting (`G`/`Tab`/`N`/`C`), Replay (`P`/`[`/`]`/`1-3`/`Space`), Practice (`L`/`U`), Equipment (`F`/`K`), Shot Clock (`Y`), and existing keys (`S`/`E`/`B`/`R`/`Q`/`W`/`Z`/`X`/`T`/`M`/`V`/`O`/`H`/`Esc`).
3. **Top-level Mode Navigation (`Esc` / Landing Hub)**: How Quick Match, Practice Sandbox, Drills, Career Ladder, and Profile/Stats are organized in `MenuModal.ts` so switching modes feels effortless.

## Resolution

### Locked Decision
1. **Zero-Clutter Four-Corner HUD Allocation (`1280×800` & `1440×900` safe)**:
   - **Top-Left (Scoreboard)**: Existing scores/frames + compact Race badge (`Race to N`); when Shot Clock is enabled, dock circular countdown ring + `Y +30s` extension button directly on the scoreboard's right edge (hidden when off).
   - **Top-Center (Banner + Target Strip)**: Existing status banner & next-target mini-ball strip; contextually surface `P Replay` pill right after a shot completes, `U Undo` / `L Edit` pills in Practice/Drills, and transient `2.6 s` warm-gold Milestone Callouts at the same anchor.
   - **Top-Right (Action Pills)**: Keep strictly 5 compact pills (`+/-` Zoom, `? Rules`, `T Assist`, `M Stroke`, `Esc Menu`); Table Condition and Realism Presets stay inside `Esc` Menu rather than crowding the top bar.
   - **Bottom-Right (Equipment & Spin Dock)**: Add one compact **Equipment Strip** directly above the 2D cue-ball tip widget showing active Cue Kit (`F Play/Break/Jump`) + Chalk Wear status (`K Chalk 100%`, muted when auto-chalk in `club`); post-shot Stroke Straightness feedback flashes `1.8 s` directly above this strip.
2. **Conflict-Free Canonical Keymap & Contextual Footer**:
   - **Aim & Stroke**: Mouse / `A·D` / `←·→` aim, `Shift` micro, `,/.` nudge, `S`/LMB VP4 stroke, `Space` charge/confirm BIH, `E` spin, `B` elevation, `R` reset spin/elev, `Q/W` power cap.
   - **Sighting & Replay**: `G` Target-Ball Sighting (tap toggle / hold peek), `Tab` cycle pocket, `N` cycle legal ball, `V/O/C` walk/overhead/aim, `Z/X`/Wheel zoom; `P` Replay (`[`/`]` speed, `Space` pause, `1/2/3` cameras, `Esc/P` exit).
   - **Equipment, Practice & Match**: `F` cycle Cue Kit, `K` chalk tip, `L` Practice Layout Editor, `U` Undo/Retry stack, `Y` Shot Clock `+30s` extension, `H / ?` Rules & Full Keymap drawer (2 tabs), `Esc` Menu Hub.
   - Bottom-left hint bar becomes **context-aware** (showing only the 6–7 keys relevant to the current phase: Aiming, Sighting, Replay, or Practice), offloading the complete keybind reference into Tab 2 of the `H / ?` drawer.
3. **4-Tab `MenuModal` Landing Hub**:
   - **Quick Match**: discipline, Race length (`1/3/5/7`) + break rotation, opponent (`4` generic tiers / `8` unlocked named personas / Local 2P), Table Condition, Realism Preset, Shot Clock toggle, plus one-click `Resume Active Match` banner if an unfinished Race exists.
   - **Career Ladder**: T1–T4 tournament cards with Table Condition & Realism floor badges, opponent preview, and unlocked cues/trophies.
   - **Practice & Drills**: Practice Sandbox entry (20 named saved setups + JSON export/import) and 9 curated Drills with mastery star progress.
   - **Settings & Profile**: Stroke Mode, sensitivity, individual Realism overrides, felt theme, audio toggles, CN/EN toggle, and full per-discipline lifetime stats profile.
