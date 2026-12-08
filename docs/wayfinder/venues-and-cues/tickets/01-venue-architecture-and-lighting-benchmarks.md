---
id: venue-architecture-lighting-benchmarks
title: Billiard Venue Architecture, Lighting Contrast & Ambience Benchmarks
parent: ../map.md
status: closed
assignee: ResearchVenueLighting
label: wayfinder:research
blocked_by: []
---

## Question

What are the authoritative real-world lighting, architectural, visual contrast, and acoustic benchmarks for designing five distinct 3D billiard venues in Three.js without washing out the playing bed or white cue ball?

Specifically investigate:
1. **Tournament and club billiard lighting standards**: overhead fixture height, color temperature (Kelvin), CRI, illuminance (lux) on the cloth bed vs surrounding room luminance ratio (key-to-ambient contrast so balls pop clearly even in bright daylight or neon rooms), and anti-glare strategies for glossy phenolic balls.
2. **Signature architectural and scenic cues** for five concrete venue archetypes:
   - Classic Walnut Private Parlor (traditional wainscoting, green glass shades, warm sconces)
   - High-Rise Urban Skyline Loft (floor-to-ceiling night skyline glazing, cool-blue exterior vs warm table pool of light)
   - Crucible-Style Broadcast Snooker Arena (dark tiered spectator bowl, overhead lighting gantry/truss, illuminated perimeter barriers and scoreboards)
   - Retro Brick Neighborhood Pool Hall (exposed brick, warm vintage neon signage, timber beams, industrial pendant lamps)
   - Modern Japanese / Nordic Minimalist Timber Studio (slatted cedar/oak walls, translucent shoji daylight diffusion, soft neutral plaster)
3. **Procedural WebGL/Three.js environment and acoustic guidance**: PMREM environment map contrast ranges for specular highlights on billiard balls, fog/depth separation for scenic backdrops inside a compact room shell, and subtle ambient noise spectral profiles (pink/brown noise + gentle distant chatter/wind/room tone) per venue type.

Capture primary-source citations in `docs/research/venue-architecture-and-lighting-benchmarks.md`.

## Resolution

Full report: [Billiard Venue Architecture, Lighting Contrast & Ambience Benchmarks](../../../research/venue-architecture-and-lighting-benchmarks.md) (archived on branch `research/venue-architecture-and-lighting`).

- **Bed illuminance & contrast ratios**: WPA §15 mandates `>= 520 lx` on bed (`750 lx` EN 12193 Class I tournament), `Emin/Eave >= 0.8`, `CRI >= 80`, and **bed-to-surround contrast `>= 10:1`** (`520 lx` bed vs `<= 50 lx` surround); broadcast caps spectator spill at `< 25%` (`>= 4:1`) so glossy balls stay razor-sharp.
- **Fixture geometry & color temperature**: overhead fixture height `>= 1.016 m` movable / `>= 1.65 m` fixed (`>= 2.2 m` for Crucible gantry truss), glare cap `5000 lx`; bed key `3500–5000 K` (`5000–6000 K` broadcast, `CRI > 90`, `TLCI > 85`), while perimeter accents push warm (`2200–3000 K`) or cool skyline (`7000 K+`) capped at `<= 25%` of bed luminance.
- **Crucible & daylight studio anchors**: Crucible holds 980 seats on 3 sides (`<= 20 m` from stage, near-black spectator bowl, ~`1.83 m` WPA cueing clearance); shoji washi transmits `40–60%` as a soft Lambertian emitter.
- **Three.js PMREM & exposure calibration**: per-venue PMREM canvases need `4:1–10:1` peak-to-floor contrast with compact zenith lamp hotspots (`clearcoatRoughness 0.04`, `envMapIntensity 1.35`); `toneMappingExposure` spans `0.85–1.0` (bright timber studio), `1.0–1.1` (parlor/loft/retro), `1.1–1.25` (dark Crucible arena).
- **Procedural Web Audio room tone**: pink/brown noise beds at `-30 to -42 dBFS` plus short procedural IR tails (`0.25 s` timber studio to `1.2 s` arena), preserving sharp ball-click transient clarity.
