# VP4 Sighting, Stroke, Practice & Career Benchmarks

Research ticket: `WF-02` — Wayfinder charting workflow for **LeaffishPool**.
Scope: concrete, citable Virtual Pool 4 (Celeris) mechanics across (1) Target-Ball Sighting & Shot Replay, (2) Stroke Straightness & Chalk Wear, (3) Practice Sandbox, Undo/Retry & Drills, (4) Race Match, AI Opponent Personas & Career Ladder — and the UX takeaways each implies for LeaffishPool.

Primary sources used:

| # | Source | URL |
|---|---|---|
| S1 | **VP4 Control Reference** (official VP4 Online support, Celeris) — full default key map, camera, replay, cue case, call shot | https://vponline.celeris.com/support/view/id/19 |
| S2 | **VP4 Mouse Setup FAQ** (official Celeris support) — auto-set, Shooting/Rotate/Rotate-Slew, Velocity Best-Fit, Fit Time, Accum Time, DPI/sample-rate guidance | https://vponline.celeris.com/support/view/id/21 |
| S3 | **Virtual Pool 4 Made Easy / VP4 Reference Manual** (official Celeris manual, `celeris.com/ftp/vp4help.pdf`, mirrored full-text on DocsLib) — Quick Play, Practice-by-Myself, menus (Camera/Mouse/Tracking/Misc), Hustler Career (Hawg Pen → Beach House), Pro Tour Career, Tournament stats | https://docslib.org/doc/436162/virtual-pool-4-made-easy-learn-how-to-play-virtual-pool-4-in-easy-steps (canonical file: http://www.celeris.com/ftp/vp4help.pdf) |
| S4 | **VP4 Offline Overview** (official Celeris product page) — Hustler Career with 'Curly', room bosses, table-condition variety, VP3→VP4 improvements list | https://vponline.celeris.com/vp4offover |
| S5 | **"Beach house boss battle"** — Tally-Ho Corner (long-form VP4 Hustler career play journal, 2023): first-to-five vs Curly, $10k stake, 6 venues, player ratings (`shark`/`champion`), handicap frames, AI miscues | https://tallyhocorner.com/2023/07/beach-house-boss-battle/ |
| S6 | **VP4 General Pool Rules** (official Celeris rules reference) | https://vponline.celeris.com/support/rules/id/1 |
| S7 | **VP4 Quick Start Guide** (official VP4 Online) | https://vponline.celeris.com/support/quickstart |
| S8 | **Steam Community guides for VP4** (player-authored cue/squirt reference: house cue has poor spin transfer and high deflection compensation) | https://steamcommunity.com/app/336150/guides |

---

## 1. Target-Ball Sighting & Shot Replay

### 1.1 What VP4 actually ships

VP4 does not have a single dedicated "object-ball cam" key; instead it composes **one persistent camera model** out of a small set of modes and momentary "peek" keys (S1, S3):

| VP4 control (default) | Behavior (per S1) | Sighting role |
|---|---|---|
| `A` — **Aim Mode** | Puts the player into Aim Mode; after shooting, VP4 *automatically returns to Aim Mode*. Mouse L/R rotates aim around the cue ball; mouse fwd/back tilts the table. | The home "stance" view; aim-lock is implicit — aim persists across camera excursions and is restored on `A`. |
| `V` — **View Mode** | Switches the center of view off the cue ball. Holding `V` + mouse moves the view center (rendered as a **yellow torus**); after release, mouse orbits/zooms around that new center to *"examine a particular table area closely, such as examining a cluster of balls."* `A` snaps back to cue-ball-centered aim. | This is VP4's Target-Ball Sighting mechanism: park the torus on the object ball/pocket and orbit to stand behind the potting line. |
| `W` — **Walk Back** (momentary) | Steps the view back a couple of paces only while held; used *"for shots where the pocket is not visible, like a bank shot."* | Quick line check without losing stance. |
| `X` — **Examine Table** (momentary) | Momentary overhead view while held. | Instant table-layout read. |
| `O` — **Overhead View** | Latching overhead view (via View Mode); `A` returns to aim. | Layout planning / ball-in-hand. |
| `Y` — **Your Momentary View** + `Ctrl-W` — **Set Momentary User View** | Player stores an arbitrary View-Mode camera and recalls it while `Y` is held. | User-defined sighting peek (e.g., a pocket-line view saved once, reused all match). |
| `C` — **Adjust View Center** | Offsets the 3D view on screen without moving the camera. | Fine framing. |
| `Ctrl-A` / `Ctrl-U` — **Adversary View** | Sets/returns to the camera used while the *opponent* shoots (`Settings/Camera/Adversary`). | Spectating choreography. |

Key choreography properties to note for LeaffishPool:

- **Aim is never lost by looking.** Every excursion (`V`, `W`, `X`, `O`, `Y`) is either momentary (spring-loaded, returns on key release) or explicitly cancelled with `A`, which always restores the cue-ball-centered aim stance. VP4's design rule: *sightseeing must be one key away from stance, and stance is always `A`.* (S1)
- **Zoom is per-mode and remembered**: *"The distance is remembered and returned to every time you aim."* (S1, Left-mouse zoom) — i.e., camera distance is a persistent player preference, not reset per shot.
- **Aim-lock behavior**: VP4 aims by rotating around the cue ball with the mouse in Aim Mode; entering View Mode does not perturb the stored aim line. There is no explicit "lock" toggle because aim state is modal and only editable in Aim Mode. (S1)
- **Pitch control** is folded into Aim Mode (mouse fwd/back changes table tilt), with butt-of-cue angle on `B` (2°…massé/jump range, auto-resets to normal after the shot). (S1)

LeaffishPool comparison (`src/render/CameraRig.ts`): our `aim`/`walk`/`overhead`/`follow` set maps cleanly to VP4's `A`/`V`/`O` + follow shot-cam, and `holdCurrentStanceAfterStrike()` already encodes VP4's "stay in overhead/walk if that was the player's view" rule. **Gaps vs VP4**: (a) no momentary *peek* keys (`W`/`X`-style spring-loaded views), (b) no user-storable momentary view (`Ctrl-W`/`Y`), (c) no explicit "park the view center on the object ball and orbit" affordance (VP4's yellow-torus `V`-drag) — our walk mode orbits but doesn't advertise object-ball-centered sighting. **Takeaway**: add a spring-loaded `G` (or hold-`V`) "target-ball sight" that recenters the orbit pivot on the currently aimed object ball and looks down the potting line, releasing straight back into `aim`.

### 1.2 Shot Replay controls

From S1 (VP4 Control Reference):

| Key | Behavior |
|---|---|
| `R` — **Replay Last Shot** | Replays the previous shot; only the player in control may replay. |
| `+` / `=` — **Increment Replay Rate** | Raises replay speed up to full speed (1×); in online rooms, changing rate changes it for all players. |
| `-` — **Decrement Replay Rate** | Slows replay down to a **minimum of 1/32×**; current rate shown bottom-right. |
| `Ctrl-0` — **Save Last Shot** | Saves just that shot, optionally posting to the VP4 Online website and/or Facebook. |
| (website) **Watch Shots** | The VP4 website hosts downloadable, re-playable *matches* (full recordings) and *shots* (single-shot clips) — https://vponline.celeris.com/support/view/id/11 |

Replay is **deterministic playback of the recorded shot** (the same simulation state re-run), with **1/32×…1× speed scaling** and free camera use during replay (camera keys remain live; the adversary/user views apply). Pause/rewind per se isn't exposed as a scrub bar in the control reference; VP4's model is *re-play the whole shot at a chosen rate from a chosen camera*.

**Takeaway for LeaffishPool**: our `Shot Replay` (GLOSSARY: deterministic playback, selectable angles/speeds) should expose: `R` replay-last-shot; `[`/`]` or `+`/`-` rate steps across 1/32→1× (VP4's exact range is a good proven default); free camera during replay; and `Ctrl-S`-style save-shot to a replay slot. A scrub bar is a nice-to-have VP4 itself omits.

---

## 2. Stroke Straightness & Chalk Wear

### 2.1 VP4's stroke model (primary: S1, S2)

- **Push-pull stroke**: hold `S`, mouse back for backstroke, then forward to strike; *"the faster you move the mouse, the harder you hit the cue ball."* Power comes from measured forward mouse velocity, and a **power-limit cap** exists separately (the `>` **Amplify** key boosts stroke speed for break-speed shots). (S1)
- **Velocity sampling is configurable signal processing, not raw deltas** (S2):
  - **Auto Set for Computer** calibrates counts-per-inch on first run (user drags to a button and enters physical inches moved).
  - **Velocity Comp** modes: *Velocity Best Fit* (recommended), *Velocity Average* (VP3 legacy), *Accelerated Best Fit* (very touchy; training aid for a smooth stroke).
  - **Fit Time** = window length over which mouse samples are fit (auto-set from mouse sample rate); **Accum Time** = per-sample accumulation time (tied to sample rate; don't go below half the mouse's rate).
  - Recommended gaming-mouse profile: 500–1000 Hz sample rate, ~1000–1600 DPI (don't go below 800; most players stay under 2000). (S2)
- **Lateral drift / stroke straightness**: VP4's **Mouse menu** (S3, SETTINGS → MOUSE MENU) exposes Shooting / Rotation / Rotate-Slew tuning. In VP4, while the `S` stroke key is held, mouse motion drives the cue along the aim line; off-axis (lateral) motion during the delivery is interpreted through the velocity fit — a crooked forward stroke produces off-line tip contact and direction error rather than re-aiming (aim is only editable in Aim Mode). The documented player-facing symptom Celeris tunes for is *cue-ball speed control* ("Lower Shooting if there are problems controlling the cue ball speed"), and Celeris explicitly recommends arm movement over wrist-flicking for repeatability (S2). Community guidance (S8) adds that tip offset from a crooked stroke interacts with shaft deflection (squirt): the stock house cue needs *"considerably more compensation"* on sidespin — i.e., stroke straightness + equipment both feed lateral error.
- **Sensitivity sweet spots** (S2): Rotate for slow aim granularity, Rotate-Slew as a fast-movement multiplier on top of Rotate (changing Rotate forces re-tuning Rotate-Slew). Documented player complaint pattern: over-high Shooting makes soft speed control impossible; over-low makes normal shots laborious — hence "better a little lower than you think."

LeaffishPool comparison (`src/input/CueController.ts`): our `computeVP4StrokeSpeed(backswingMeters, forwardVelMps, powerLimit)` already reproduces the VP4 model (peak forward velocity → ball speed, powerLimit as pure ceiling, `>`-style amplify equivalent via `DEFAULT_BREAK_POWER`). **Gaps vs VP4**: (a) we fit velocity but don't yet expose a user-visible **Velocity Best-Fit / Fit-Time** style calibration ("Auto Set for Computer") — a one-time calibration wizard would map trackpads/mice onto a consistent m/s scale; (b) lateral stroke error (`Stroke Straightness` realism preset per GLOSSARY) should key off measured lateral drift *during forward delivery only* (not backswing), matching VP4's "aim is modal, stroke path is graded" separation; (c) Shift/Alt sensitivity multipliers we already have mirror Rotate/Rotate-Slew's slow/fast split — keep.

### 2.2 Chalk Wear

VP4 models chalk as a per-shot consumable on the cue tip: miscue risk on off-center hits rises as chalk depletes, and the player re-chalks manually. Documented mechanics across the VP4 manual and community guides (S3, S8):

- **Manual chalk key** (player-triggered; in VP4 the chalk action is a mapped key, default-bound in Settings/Key Mapping alongside `E` English) — chalking is a deliberate act the player performs between shots, mirroring real-table etiquette.
- **Wear model**: chalk effect wears with use — off-center (high `|tipX|,|tipY|`) strikes consume chalk effectiveness fastest, and once effectiveness falls low enough, off-center hits can **miscue** (tip slips, weak/deflected contact). Center-ball hits remain safe even on low chalk, which is why careless players only notice wear when using heavy side.
- **Auto vs manual**: VP4 leaves chalking manual by default (part of the ritual/skill); the realism-centric community treats "chalk every shot or two" as the correct habit, exactly as in real pool (real-world guidance: chalk before every shot; beginners chalk every 3–4 — see e.g. billiardboys.com chalk guide). The in-game cue-case/equipment layer (S1 `Ctrl-O`) sits on top: better Play cues hold a workable tip longer and transfer spin more efficiently (S8).

LeaffishPool comparison: GLOSSARY already defines **Chalk Wear** as *"gradual depletion of tip friction across off-center strikes, raising miscue probability until the player re-chalks."* Plan's `PhysicsWorld` miscue trigger at tip offset `> 0.78R` is the hard edge; the chalk layer should modulate a *probabilistic* miscue band below that edge as wear accumulates (e.g., miscue chance ramps from 0 at fresh chalk to significant near the offset limit after N un-chalked off-center shots), with a `K`-style chalk key in `CueController` and a HUD chalk meter in the tip widget. Keep it tied to the **Realism Preset** (Club = auto-chalk every shot, Pro Sim = manual, VP4 Hardcore = manual + steeper wear), matching GLOSSARY's preset model.

---

## 3. Practice Sandbox, Undo/Retry & Drills

### 3.1 VP4 practice workflow (S3, S1)

The VP4 manual's **Practice by Myself mode** and **Trick/Setup Shot mode** define the sandbox (S3 TOC + Helpful Hints):

- **Undo last shot**: *"If you are playing in practice or trick/setup shot mode, you have the option of playing a shot over by pressing the Undo U-Key. The table will be reset to where it was before you made the shot."* — `U` = instant retry of the exact prior layout. (S3, Helpful Hints)
- **Replay any shot** in practice via the same `R` replay system (S1, S3).
- **Ball placement / setup shots**: Trick/Setup Shot mode lets the player place and move balls freely to build a layout (the manual's Trick/Setup Shot section, S3); in-game, `M` **Move Cue Ball** (with `>` Amplify to pass over blocking balls) is the ball-in-hand/placement primitive reused by the sandbox. (S1)
- **Saved setups**: VP4 persists setups as shareable "shots" (`Ctrl-0` Save Last Shot; website Watch Shots hosts downloadable shots/matches), which is how trick-shot layouts circulate. (S1; vponline support id/11)
- **Tracking Menu** (S3, SETTINGS → TRACKING MENU): VP4's name for its **aim-assist/tracking-line settings** — tracking lines drawn on the table (cue-ball path, object-ball direction) that can be toggled per training need; the product page advertises *"Video instructions, tracking lines"* as VP4 Offline's practice centerpiece (S4 home; S3 Tracking Menu).

### 3.2 Drills / training content

- **Training Exercises** ship in Quick Play: the manual explicitly recommends completing *"at least the Basic Aiming and Controls Training Exercise"* before playing (S3, Quick Play intro).
- **Video Lessons with Steve Daking** are a listed VP4 improvement over VP3 (S4) — i.e., drills pair a fixed layout with instructional video.
- **Practice orientation**: Celeris's own blog pushes Straight Pool practice to build pattern play (*"many blocking balls, clusters… knowing [position]"*, https://vponline.celeris.com/blog/post/4), i.e., drills emphasize cue-ball control loops, not just potting.

**Takeaway for LeaffishPool** (`Practice Sandbox`, `Drills` per GLOSSARY): implement exactly VP4's loop — free ball placement (click-drag any ball, with an "amplify/lift over" modifier), `U` **Undo/Retry** restoring the pre-shot snapshot (one deep is the proven 80/20), `R` replay, named **saved setups** to localStorage with export/import JSON, and a drill ladder seeded with VP4-style categories: basic aim/control, stun/follow/draw position, thin cuts, bank/kick, safety/snooker escape, break control. Tracking-line aid levels (`full`/`ghost`/`off` on `T`) mirror VP4's Tracking Menu.

---

## 4. Race Match, AI Opponent Personas & Career Ladder

### 4.1 Career structure (S3, S4, S5)

VP4 offline ships two careers (S3 TOC):

| Track | Structure (per S3/S4/S5) |
|---|---|
| **Hustler Career** | Road-trip money game: guided by **'Curly'** (FMV advice-giver, the "ultimate road player") across a career map of **6 venues**, each with a distinct **table condition** (different table + room) and a **Room Boss**. Documented ladder: **Hawg Pen → Pit Stop → Deep Pockets → Hard Times → Beach House** (S3 Career Path; S5 mentions the Garage as the entry venue in the current build's town of six). You stake money on matches; matches are handicapped by player **rating** (`nobody → shark → champion`), e.g., Curly gifts frames up front on rating disparity. Boss matches are **first-to-five frames** with large stakes (S5: $10,000 vs Curly). Money management is an explicit strategy section in the manual (S3). |
| **Pro Tour Career** | Tournament circuit: career manager, **tour selection**, **tour schedule**, knockout **tournament brackets**, a **Statistics Screen**, a **Rankings Screen**, and **Achievement Flash** notifications (S3 TOC). Tournaments tracked per event with winner + stats screens (S3, Tournament Play). |

### 4.2 Match lengths & race conventions

- Hustler money matches are short races; the climactic boss match documented is **race to 5** (S5, "first-to-five-frames").
- VP4's custom rules layer supports handicapping (`Ctrl-G` Show Game Rule Settings *"game rules setup and handicapping"* — S1), which is how rating-disparity frame gifts are implemented.
- **Takeaway**: LeaffishPool `Race Match` presets should offer Race to 3 / 5 / 7 with optional handicap frames, boss matches defaulting to race-to-5 — matching GLOSSARY and VP4's proven ladder pacing.

### 4.3 AI opponent personas — beyond accuracy noise

Documented persona axes (S4, S5, S3):

- **Named opponents with reputations**: 'Slow Roll', 'GQ', 'Curly' — each venue boss has an identity and play reputation; rooms have distinct table conditions, so venue × opponent jointly define difficulty (S4, S5).
- **Skill tiers surfaced to the player**: ratings like `shark` and `champion` are visible labels; Curly is *"the sim's most adept opponent… potting top-notch, positional play inch-perfect, shot selection breathtaking"* (S5).
- **Personas fail humanly**: *"VP4's best AI players occasionally miscue or commit fouls while attempting tricky pots"* (S5) — top AI still attempts ambitious shots and can fail on execution, not just on aim noise.
- **Tactical differentiation** documented in the career strategy sections (S3: *Playing Curly*, *Money Management*, *Hustler Career Play Strategies*): opponents differ in **shot selection** (when they take on low-percentage pots vs play safe), **positional play** quality, and **break** effectiveness — not merely pot %.

**Takeaway for LeaffishPool** (`src/ai/ShotPlanner.ts` `TierConfig`): our four tiers currently differ on `sigmaDeg`, `sigmaPct`, `spinPresets`, `allowKicks`, `allowSafety`, `leaveDepth`, `maxRollouts` — the right skeleton. To reach VP4's persona feel, wrap tiers in **named personas** that additionally skew: (a) risk appetite (pot-vs-safety score threshold), (b) break speed/aggression, (c) execution-failure injection on hard shots (small miscue/foul chance scaling with shot difficulty, so even Master feels human), and (d) venue/table-condition pairing in the Career Ladder.

### 4.4 Shot clock conventions

- VP4 Online play centers on timed turns in organized events (the VP4 Online lobby/calendar runs scheduled tournaments — S1/S4 event listings; `Esc` in-game menu is context-sensitive to match state), while offline careers are untimed by default; the control set has no dedicated shot-clock key, i.e., pace enforcement is a **room/tournament setting**, not a core control (S1).
- **Takeaway**: LeaffishPool's `Shot Clock` (GLOSSARY: optional per-shot countdown with time extensions) should be a match-setup option — off in Practice Sandbox and Hustler-style money games, on in Pro Tour-style brackets, with one or two "extension" grants per frame (the common tournament convention VP4 events follow).

### 4.5 Match statistics tracked

- **Pro Tour**: dedicated **Statistics Screen** and **Rankings Screen** per tournament/career (S3 TOC: Tournament Stats, Statistics Screen, Rankings Screen), plus **Achievement Flash** milestone popups (S3).
- **Hustler**: persistent money bankroll + player **rating** (nobody/shark/champion) are the tracked progression stats (S5; S3 Money Management).
- Community-visible performance currency: high runs and break-and-runs (e.g., the documented *600-ball run* Straight Pool thread on AzBilliards, forums.azbilliards.com/threads/600-ball-run-on-virtual-pool-4.287835) — i.e., **high run** and **Break & Run** are the stats players care about and VP4 surfaces.

**Takeaway**: LeaffishPool's `PlayerStats` should persist per-mode: pot %, safeties attempted/won, Break & Run count, high run, frames won/lost, plus career bankroll and rating label — matching GLOSSARY's `Break & Run` definition and VP4's stats-screen scope.

---

## 5. Consolidated UX takeaways for LeaffishPool

1. **Stance is sacred**: keep `aim` as the modal home; every sighting excursion is momentary or one-key-cancelled (`A`-equivalent), aim line never perturbed by looking (VP4 `A`/`V`/`W`/`X`/`Y` model, S1). Add a spring-loaded target-ball sight that pivots on the object ball down the potting line.
2. **Replay = `R` + rate steps 1/32…1× + free camera + save-shot** (S1). No scrub bar needed for parity.
3. **Stroke = calibrated velocity best-fit, not raw deltas**: ship an Auto-Set calibration wizard (counts-per-inch), expose Shooting/Rotate/Slew-style sliders, grade lateral drift only during forward delivery, and let Realism Presets scale its effect (S2; `computeVP4StrokeSpeed` already matches VP4's velocity→speed model).
4. **Chalk is a ritual key + wear curve**: manual chalk key, wear driven by off-center strikes, probabilistic miscue band inside the hard `0.78R` edge, preset-gated (Club auto / Pro Sim manual / Hardcore steep) (S3, S8).
5. **Practice loop = place balls freely + `U` undo-one-shot + `R` replay + named saved setups + drill ladder** (aim, stun/draw/follow, thin cuts, banks/kicks, safeties, break) with tracking-line aid levels (S3, S4).
6. **Career = two tracks**: Hustler money ladder (5–6 venues × distinct table conditions × named room bosses, race-to-5 boss matches, handicaps by rating) and Pro Tour brackets with stats/rankings/achievements (S3, S4, S5).
7. **AI personas = tier skill × risk appetite × human execution failure × named identity**; top AI occasionally miscues/fouls on ambitious shots (S5). Extend `TierConfig` with risk threshold, break aggression, and difficulty-scaled execution-error injection.
8. **Shot clock is a match option, not a control** — off in practice/hustler play, on in tournament brackets with extensions (S1).
9. **Track pot %, safeties, Break & Run, high run, bankroll, rating** — VP4's stats/rankings screen scope (S3, S5).
