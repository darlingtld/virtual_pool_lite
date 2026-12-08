---
id: cue-rack-preview-venue-selection-ux
title: Venue Selector & 3D Cue Rack Preview UX Specification
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:prototype
blocked_by:
  - ./03-five-venue-art-direction-and-lighting-spec.md (Five-Venue Art Direction, Backdrops & Lighting Specification)
  - ./04-cue-model-catalog-physics-craft-spec.md (Eight-Cue Model Catalog, Craft Visuals & Physics Spec)
---

## Question

How should players browse, preview, and equip **Venues** and **Cue Models** across the Mode Entry Lobby (`LOBBY`), the in-game Settings Menu (`MenuModal`), and the live HUD without overcrowding existing screens?

Build a focused interactive prototype to judge layout and ergonomics, then lock:
1. **Venue picker placement & live preview**: compact Venue selector strip inside the Mode Entry Lobby (switching the live orbiting 3D lounge immediately behind the translucent lobby) plus in-game hot-swap selector inside Settings.
2. **Cue Rack / Equipment gallery UX**: dedicated Cue Rack view reachable from both the Lobby header and Settings Menu, featuring slot tabs (Pool Play / Snooker / Break / Jump), a live 3D close-up cue preview canvas (inspecting shaft/ferrule/inlays/wrap), readable comparative stat bars (Deflection, Safe Spin, Chalk Hold, Power), and one-click equip.
3. Bilingual ZH/EN labeling, keyboard/Escape navigation behavior, and responsive layout down to laptop (`1280x768`) and narrow (`<760px`) viewports.

## Resolution

Validated 3-variant interactive prototype archived on throwaway branch `prototype/venue-cue-rack-ux` (`prototype-cue-rack.html` + `src/ui/PROTOTYPE-cue-rack.ts`, removed from `main`).

### Locked Specification

1. **Primary Layout Architecture (Winner: Variant A Split Showcase + Translucent Lobby Venue Strip)**
   - **Mode Entry Lobby (`LOBBY`)**:
     - Embed a compact 5-column **Venue Quick-Switch Strip** (`.lobby-venue-strip`) directly above the mode cards (swatch thumbnail + concise bilingual name). Clicking any Venue immediately rebuilds the live orbiting 3D room behind the translucent lobby (`rgba(10, 7, 5, 0.44)`).
     - Add a gold **`球杆房` / `Cue Rack`** button (`#lobby-cue-rack`) in the Lobby top-right action cluster next to `⚙ 高级设置` and language toggle.
   - **Dedicated 3D Cue Rack Modal (`MenuModal.showCueRack`)**:
     - Centered `width: min(940px, 95vw)` glass showcase (fits zero-scroll on `1365x768` viewports, vertically scrollable on smaller screens).
     - Header shows active Venue badge + `← 返回开局大厅` / `← 返回对局` button, plus an embedded 5-Venue strip at top so players can verify venue/cue coordination in one place.
     - **4 Slot Tabs**: `美式/中八打杆 (4)` (`poolPlay`), `斯诺克专杆 (2)` (`snookerPlay`), `冲球杆 (1)` (`breakCue`), `跳球杆 (1)` (`jumpCue`).
     - **Split Stage (`1.45fr / 1fr`)**:
       - Left: Live interactive Three.js 3D Cue Preview Stage (`215px` tall) reusing the shared hybrid procedural `CueStickMesh` builder, supporting horizontal mouse drag 360° rotation, gentle idle spin, and 3 quick focus presets: `全杆视角` (`full`), `皮头与先角` (`tip`), and `后把镶嵌` (`butt`).
       - Right: Active cue title, bilingual craft description, 4 comparative stat bars (`低偏转控线` / Deflection, `加塞容错` / Safe Spin, `巧粉保持` / Chalk Hold, `击球传导` / Power), strike timbre label, and one-click `装备到此槽位` (`Equip to Slot`) CTA.
     - Bottom: 4-column cue selector card grid for the active slot highlighting both currently inspected (gold border) and currently equipped (emerald `● 装备中` indicator) models.
   - **In-Game Settings (`MenuModal.showMenu`)**:
     - Add a compact 5-Venue picker row in the `Quick Match` and `Practice` tabs (hot-swapping live when confirmed) and a `球杆房 / Cue Rack` shortcut button in the modal header alongside `← 模式大厅`.

2. **Navigation, Keyboard & Responsive Invariants**
   - Context-aware `Escape` and back-button handling in Cue Rack: returns to `LOBBY` when opened from the Lobby, or resumes the active session / returns to `MENU` when opened in-game; never drops a cold-boot user into an unstarted table.
   - Closing `showCueRack` immediately disposes the temporary WebGL preview renderer (`cancelAnimationFrame` + `renderer.dispose()` + geometry/material disposal) to avoid leaking WebGL contexts on macOS WKWebView.
   - Responsive `< 760px`: 5-venue strip wraps to 2 columns, split 3D stage + spec panel stacks vertically (`1fr`), and cue cards fold to 2 columns.
