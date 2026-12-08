---
id: five-venue-art-direction-lighting-spec
title: Five-Venue Art Direction, Backdrops & Lighting Specification
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:prototype
blocked_by:
  - ./01-venue-architecture-and-lighting-benchmarks.md (Billiard Venue Architecture, Lighting Contrast & Ambience Benchmarks)
---

## Question

How should each of the five procedural 3D **Venues** (Classic Walnut Lounge, Urban Skyline Loft, Crucible Broadcast Arena, Retro Brick Pool Hall, Modern Japanese Timber Studio) look, light the table, and frame its background in `LoungeScene.ts` and `ProceduralTextures.ts`?

Build a lightweight interactive Three.js prototype allowing instant switching across all five Venues and all four cloth themes (`FeltTheme`), so we can visually inspect and lock:
1. Room dimensions, architectural geometry, wall/floor materials, overhead lamp fixture silhouette, and signature scenic props/backdrops (including skyline window, arena stands, brick neon sign, and shoji daylight wall) within the 100% procedural budget.
2. Per-venue lighting rigs (hemisphere fill, overhead key light, pendant spots, perimeter accents), fog/exposure tuning, and per-venue procedural PMREM environment maps so cue-ball contrast, aim-assist readability, and glossy ball reflections stay crisp across dark arena, neon night, and bright studio lighting.
3. Clean geometry/material disposal and fast room rebuild bounds when switching Venues live in the Lobby or mid-match.

## Resolution

Validated interactive 3D prototype archived on throwaway branch `prototype/five-venue-art-direction` (`prototype-venues.html` + `src/render/PROTOTYPE-venues.ts`, removed from `main`).

### Locked Specification

1. **Five Procedural 3D Venues (`VenueId`) & L-Corner Hero Backdrop Composition**
   - Prototype validation showed players look primarily along `+X` (foot wall behind rack) and obliquely across `-Z` (far side wall). Every Venue frames its signature backdrop across this **L-corner (`+X` and `-Z`)** while keeping background luminance at `<= 25%` of the playing bed so the white cue ball never silhouettes or washes out.
   - **`walnut_parlor` (经典胡桃木私人球房 / Classic Walnut Lounge)**: `9.8 x 7.8 m`, `ceilY = 2.75 m`. Walnut wainscoting (`1.18 m`), olive-charcoal upper walls (`#1e221e`), hardwood floor + burgundy rug, wall cue rack, **2 framed procedural billiard artworks**, warm brass wall sconces with shade geometry, and 3-shade emerald-glass + brass pendant bar (`y = 1.62 m`).
   - **`skyline_loft` (高空夜景露台 Loft / Urban Skyline Loft)**: `10.8 x 8.4 m`, `ceilY = 3.15 m`. Dark polished concrete floor + charcoal wool rug, charcoal accent walls with warm indirect cove LED strip, **L-shaped floor-to-ceiling black steel window mullions with faint reflective glass pane framing a procedural night city skyline (`<= 0.65 sRGB`)**, and slim matte-black + brushed-steel linear LED bar (`y = 1.74 m`).
   - **`crucible_arena` (克鲁斯堡电视转播赛场 / Crucible Broadcast Arena)**: `14.5 x 12.0 m`, `ceilY = 4.5 m`. Dark stage carpet, `0.92 m` perimeter illuminated sponsor barriers with accent trim at `>= 1.9 m` cueing clearance, **3-sided steep tiered velvet-crimson/charcoal spectator bowl**, elevated broadcast scoreboards on `-Z` and `+X`, and a black steel overhead box-truss LED gantry (`y = 2.38 m`) with subtle soft light beam accents.
   - **`brick_pool_hall` (复古红砖街头球吧 / Retro Brick Pool Hall)**: `11.2 x 8.6 m`, `ceilY = 3.4 m`. Procedural weathered red-brown brick walls, exposed heavy timber ceiling beams, worn timber floor, wooden pub bar counter silhouette on `-X`, off-axis procedural vintage neon signs (`8-BALL CLUB`, `BILLIARDS`) on `-Z` and `+X`, and 3 industrial dark-iron + copper-interior dome shades (`y = 1.66 m`).
   - **`timber_studio` (现代日式原木静室 / Modern Japanese Timber Studio)**: `10.2 x 8.0 m`, `ceilY = 2.95 m`. Pale oak floor + tatami-toned area mat, warm neutral lime plaster walls, **translucent washi shoji diffused daylight screens on `-Z` and `+X`** flanked by vertical cedar slats (`kumiko` rhythm), minimalist low timber bench + tokonoma accent spot, and slim black/hinoki linear LED bar (`y = 1.78 m`).

2. **Lighting, Exposure, Fog & Per-Venue PMREM Contract**
   - Keep ball material `clearcoat: 1.0, clearcoatRoughness: 0.04, roughness: 0.075, envMapIntensity: 1.35`; generate a dedicated procedural equirectangular PMREM per Venue with compact zenith lamp hotspots (`4:1–10:1` peak-to-floor contrast) and venue-matched horizon bounce/reflections.
   - Locked per-venue rendering parameters:
     - `walnut_parlor`: key `0xfff3df` (`1.35`), spot `0xfff0d6` (`3.1`), hemi `0xfff0d6` (`0.72`), `toneMappingExposure = 1.08`, `FogExp2(0x18110c, 0.020)`.
     - `skyline_loft`: key `0xfff5e8` (`1.42`), spot `0xfff4e2` (`3.0`), hemi `0xb9d6ff` (`0.64`), `toneMappingExposure = 1.05`, `FogExp2(0x0a1322, 0.017)`.
     - `crucible_arena`: key `0xf6faff` (`1.58`), spot `0xf4f9ff` (`3.4`), hemi `0xdbe8ff` (`0.44`), `toneMappingExposure = 1.15`, `FogExp2(0x080a0f, 0.025)`.
     - `brick_pool_hall`: key `0xffebd0` (`1.38`), spot `0xffe4bc` (`3.15`), hemi `0xffd7b0` (`0.68`), `toneMappingExposure = 1.08`, `FogExp2(0x1a100c, 0.018)`.
     - `timber_studio`: key `0xfffaf0` (`1.32`), spot `0xfff8eb` (`2.75`), hemi `0xf4ede0` (`0.88`), `toneMappingExposure = 0.93`, `FogExp2(0x2b2620, 0.010)`.

3. **Venue-Matched Table Cabinet & Hardware Pairing (Resolves Fog)**
   - Table rail woodwork, cabinet apron, legs, and pocket hardware automatically adapt to the active Venue while **`FeltTheme` (cloth color) remains 100% independently user-selectable**:
     - `walnut_parlor`: Classic Walnut (`0xffffff` tint, rough `0.42`) + Polished Brass (`0xcba04e`).
     - `skyline_loft`: Ebonized Charcoal Oak (`0x4b4f58`, rough `0.34`) + Brushed Steel (`0xc8d2de`).
     - `crucible_arena`: Tournament Mahogany (`0x804634`, rough `0.36`) + Satin Brass (`0xd4ad5c`).
     - `brick_pool_hall`: Aged Oak (`0xb08a6d`, rough `0.48`) + Antique Bronze (`0x997448`).
     - `timber_studio`: Pale Natural Hinoki/Oak (`0xdeb98a`, rough `0.46`) + Matte Black (`0x262523`).

4. **Hot-Swap Disposal Invariant**
   - Switching Venue disposes prior `roomRoot`, `lampFixtureRoot`, `lightingRoot` geometries/materials, disposes prior `envTexture` PMREM render target, caches reusable procedural canvas textures per venue on `LoungeScene`, and updates table wood/hardware materials cleanly in `< 50 ms`.
