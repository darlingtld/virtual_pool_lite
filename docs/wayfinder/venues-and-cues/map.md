---
id: venues-and-cues-map
title: Billiard Venues, Scenic Backdrops & Cue Model Catalog Roadmap
label: wayfinder:map
tracker: local-markdown
tickets_dir: ./tickets
---

# Billiard Venues, Scenic Backdrops & Cue Model Catalog Roadmap

## Destination

Produce a complete, decision-locked product, visual, acoustic, and technical specification for adding five procedural 3D **Venues** (Classic Walnut Lounge, Urban Skyline Loft, Crucible Broadcast Arena, Retro Brick Pool Hall, Modern Japanese Timber Studio) and an eight-piece **Cue Model** catalog across Play, Snooker, Break, and Jump slots with live Lobby/Cue Rack preview and procedural venue soundscapes, ready for phased implementation handoff.

## Notes

- **Domain**: 3D billiards simulation (`LeaffishPool`: TypeScript + Three.js 240Hz 6-DOF engine + procedural Web Audio + macOS Swift 6 WKWebView shell). See `GLOSSARY.md` for canonical terminology (**Venue**, **Cue Kit**, **Cue Model**, **Table Condition**, **Chalk Wear**).
- **Mode**: Plan, don't do. Each ticket resolves a decision and records its specification; implementation happens only after the frontier clears and hands off.
- **Skills to consult**: `grilling` and `domain-modeling` for decision tickets; `prototype` for 3D look-and-feel and preview UI tickets; `research` for external architecture, lighting, and cue craftsmanship benchmarks.
- **Standing preferences**:
  - Stay 100% procedural (Three.js geometry, Canvas 2D PBR textures, runtime PMREM environment maps, procedural Web Audio) to keep offline packaging compact and frame rates smooth.
  - All five Venues and eight Cue Models are unlocked by default in Quick Match, Local 2P, and Practice Sandbox; the four Career Tour stops bind automatically to thematic Venues.
  - Cloth color (`FeltTheme`) remains independently selectable inside any Venue.
  - Cue Model physics differences stay subtle and authentic (no pay-to-win power creep), and Snooker strictly enforces ash Snooker cues only.
  - Bilingual ZH/EN UI and macOS native WKWebView ergonomics remain mandatory invariants.

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [Billiard Venue Architecture, Lighting Contrast & Ambience Benchmarks](./tickets/01-venue-architecture-and-lighting-benchmarks.md): Benchmarked WPA/EN 12193 bed illuminance (`520–750 lx`) and `>= 10:1` bed-to-surround contrast, fixture heights (`1.62–2.2 m`), Kelvin palettes, per-venue PMREM/exposure ranges (`0.85–1.25`), and `-30 to -42 dBFS` room tones (`research/venue-architecture-and-lighting`).
- [Cue Shaft Materials, Craftsmanship & Playability Benchmarks](./tickets/02-cue-materials-craft-and-feel-benchmarks.md): Benchmarked shaft squirt bands (`2.0–2.5°` solid maple, `1.6–1.9°` laminated LD, `1.3–1.8°` carbon), Shore D tip/chalk retention ladder, WPBSA ash+brass snooker craft, and material strike timbres (`research/cue-materials-craft-and-feel`).
- [Five-Venue Art Direction, Backdrops & Lighting Specification](./tickets/03-five-venue-art-direction-and-lighting-spec.md): Locked 5 procedural 3D Venues with L-corner (`+X`/`-Z`) hero backdrops, per-venue lighting/exposure (`0.93–1.15`)/PMREM contrast recipes, venue-matched table cabinet & hardware finishes (with independent cloth color), and room detail polish (`prototype/five-venue-art-direction`).
- [Eight-Cue Model Catalog, Craft Visuals & Physics Spec](./tickets/04-cue-model-catalog-physics-craft-spec.md): Locked 8 Cue Models across 4 independent slots (`poolPlay`, `snookerPlay`, `breakCue`, `jumpCue`), realistic deflection/safe-spin/chalk trade-offs (`1.45°–2.80°`), WPBSA Snooker ash-only enforcement, and hybrid Canvas cylindrical PBR + 3D segmented ring rendering.
- [Venue Selector & 3D Cue Rack Preview UX Specification](./tickets/05-cue-rack-preview-and-venue-selection-ux.md): Locked compact 5-Venue quick-switch strip in Lobby & Settings, dedicated Variant A split-pane 3D Cue Rack showcase (4 slot tabs, 360° drag + `full/tip/butt` focus cameras, 4 stat bars, one-click equip), context-aware `Esc` return, and strict WebGL preview disposal (`prototype/venue-cue-rack-ux`).
- [Venue Soundscapes & Cue Material Strike Timbre Spec](./tickets/06-venue-ambience-and-cue-timbre-audio-spec.md): Locked 5 cached procedural venue IRs (`0.26–0.92 s`) + filtered ambience beds (`0.45 s` smooth switch), 5-family `CueTimbreFamily` strike synthesis (`maple_crisp`, `soft_thud`, `carbon_thock`, `ash_brass`, `phenolic_crack`), and Cue Rack `previewCueStrike` audition button.
- [Career Tour Venue Binding, Persistence & Hot-Swap Contract](./tickets/07-career-venue-binding-and-persistence-schema.md): Locked 4-stop Career Venue progression (`walnut_parlor → brick_pool_hall → skyline_loft → crucible_arena`) via non-destructive `activeVenueOverride`, lossless `leaffish_settings_v2` validation, zero-disruption mid-frame Venue/Cue hot-swaps, and live Lobby Venue switching.
- [Phased Implementation & GPU/Visual Verification Handoff](./tickets/08-phased-implementation-and-verification-handoff.md): Locked 3-phase build order (catalogs/persistence → 3D venues/hybrid cues/audio → Lobby strip, 3D Cue Rack & `GameApp` hot-swap), `tests/venues-and-cues.test.ts` unit suite, and live browser visual + WebGL disposal leak gates.

## Not yet specified

<!-- All fog graduated into live ticket: Phased Implementation & GPU/Visual Verification Handoff. -->

## Out of scope

- **External binary 3D models (GLB/FBX) or HDRI panorama assets**: Keeps offline bundle size small and avoids third-party asset licensing and load latency.
- **Virtual currency shops, paywalls, or mandatory unlock grinds**: All Venues and Cue Models are immediately usable in free play; progression-gated cosmetics are outside this effort.
- **Separate mix-and-match room interiors vs weather or time-of-day skyboxes**: Each Venue ships as one cohesive architectural, lighting, and scenic backdrop unit; only cloth color overrides independently.
- **Animated NPC spectators, bartenders, or 3D human avatars**: Venues use static architectural and scenic staging only.
