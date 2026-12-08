---
id: WF-07
title: Cue Kit (Play / Break / Jump) Physics & Switching Flow
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - WF-01 (3D Pocket Acceptance, Shelf Physics & Cue Shaft Benchmarks)
  - WF-05 (Realism Presets, Stroke Straightness & Chalk Wear Contract)
---

## Question

What distinct physical attributes and ergonomic switching rules should govern the **Cue Kit** (`Play Cue`, `Break Cue`, `Jump Cue`) across Chinese 8-Ball, American 9-Ball, and Snooker?
1. **Physics differentiation**: Mass, max strike speed, tip hardness/spin transfer, low-deflection squirt factor, and Jump Cue elevation/launch impulse curve (plus Snooker rule compliance where jump cues are disallowed).
2. **Ergonomics**: Manual hotkey/HUD switching vs smart contextual auto-suggestion (e.g., offering Break Cue on break shots, Jump Cue when elevation exceeds threshold), and visual distinction on the 3D `CueStickMesh`.

## Resolution

### Locked Decision
1. **Cue Kit Physical Profiles & Snooker Rule Compliance**:
   - **Play Cue (`play_cue`)**: `19 oz (0.54 kg)`, `1.46 m`, leather tip (`1.00×` speed efficiency, max safe spin `0.78R`), standard maple squirt `2.5°` (upgradable via Career to Low-Deflection LD/carbon shaft `1.8°` + `-20%` chalk wear), standard jump threshold (`elev >= 28°`), classic maple/ebony visuals (auto-switches to ash small-tip `9.5 mm` cue in Snooker).
   - **Break Cue (`break_cue`)**: `20 oz (0.57 kg)`, `1.46 m`, phenolic tip (**`+14%` break speed transfer**, max safe spin tightened to `0.58R`, squirt `2.8°`, chalk wear `×0.35`), dark carbon/walnut shaft with amber phenolic tip and thicker taper.
   - **Jump Cue (`jump_cue`)**: `10 oz (0.28 kg)`, short **`1.06 m`** shaft, phenolic tip (`0.50R` safe spin, squirt `2.4°`), jump-specialized (`elev >= 20°` launches cleanly with `+45%` vertical jump impulse `vy`, shorter length clears nearby obstacles), compact silver quick-release joint + dark/white phenolic tip visuals.
   - **Snooker compliance**: WPBSA rules prohibit jump/break cues — `break_cue` and `jump_cue` are automatically disabled in Snooker mode, using the dedicated Snooker ash cue throughout.
2. **Ergonomic Smart Switching + Manual Override (`F` Key)**:
   - **Auto-Break**: Chinese 8-Ball and American 9-Ball opening break shots automatically equip `break_cue`, then auto-return to `play_cue` on the next shot (with a subtle HUD toast).
   - **Non-intrusive Jump Prompt**: Elevating `>= 24°` (`B` key) while holding `play_cue` displays a lightweight prompt (`按 F 切换跳球杆` / `Press F for Jump Cue`) without auto-hijacking Massé/swerve shots; if equipped, `jump_cue` auto-returns to `play_cue` after the stroke completes.
   - **Manual cycle**: Pressing **`F`** (or clicking the bottom-right cue badge) cycles legal cues for the current mode (`Play ↔ Break ↔ Jump`).
3. **Starter Access & Grounded Career Upgrades**:
   - All three base cues (`Standard Maple Play`, `Base Break`, `Base Jump`) are unlocked from Frame 1 so core mechanics are never paywalled/gated.
   - Career-unlocked Play Cues evolve strictly along authentic equipment axes — low-deflection shaft (`2.5° → 1.8°`), tip chalk retention (`-20%` wear), and craftsmanship visuals — with zero arcade power-inflation or magnetic pocket assists.
