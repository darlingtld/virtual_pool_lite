---
id: venue-ambience-cue-timbre-audio-spec
title: Venue Soundscapes & Cue Material Strike Timbre Spec
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:grilling
blocked_by:
  - ./03-five-venue-art-direction-and-lighting-spec.md (Five-Venue Art Direction, Backdrops & Lighting Specification)
  - ./04-cue-model-catalog-physics-craft-spec.md (Eight-Cue Model Catalog, Craft Visuals & Physics Spec)
---

## Question

How should `SoundEngine.ts` extend its 100% procedural Web Audio synthesis to give each **Venue** a recognizable ambient soundscape and each **Cue Model** material family a subtle, realistic strike timbre?

Specifically decide:
1. Per-venue procedural ambience synthesis recipe (spectral shaping, gentle modulation, subtle venue texture accents) across all five Venues, respecting the existing opt-in `ambienceEnabled` toggle and smooth gain crossfade on room changes.
2. Strike sound timbre differentiation across shaft/tip families (maple + leather, carbon fiber LD + leather, English ash + brass ferrule, phenolic break/jump) without overpowering the core ball-on-ball click clarity.
3. Optional lightweight room acoustic coloration (early reflection / tail feel for arena vs cozy walnut lounge) within safe Web Audio CPU budget.

## Resolution

### Locked Specification

1. **Per-Venue Procedural Ambience & Cached Room Impulse Response (`SoundEngine.setVenue(venueId)`)**
   - Keep `ambienceEnabled` opt-in (default `false`); changing Venues smoothly crossfades filter cutoffs and ambience gain over `0.45 s` (`setTargetAtTime`) and swaps the `ConvolverNode` buffer to a deterministic cached procedural IR per `VenueId`:

| `VenueId` | Ambience Band & Modulation | Target Gain | Convolver IR (`RT` / character) | `wetGain` |
|---|---|---:|---|---:|
| `walnut_parlor` | Warm brown/lowpass `55–260 Hz` | `0.022` | `0.36 s` warm wood absorption | `0.22` |
| `skyline_loft` | Soft high-rise wind bandpass `140–620 Hz` + `0.11 Hz` slow LFO (`±18%`) | `0.014` | `0.30 s` glass/concrete bright | `0.20` |
| `crucible_arena` | Hushed auditorium floor `80–420 Hz` | `0.009` | `0.92 s` large-hall subtle tail | `0.24` |
| `brick_pool_hall` | Warm hall murmur band `160–1100 Hz` + dual slow modulation | `0.024` | `0.62 s` lively brick mid-band | `0.25` |
| `timber_studio` | Calm cedar air `90–380 Hz` (`1 kHz` notch) | `0.012` | `0.26 s` dry tatami/wood | `0.16` |

   - Random crowd cough/applause one-shots are intentionally omitted to avoid repetitive synthetic loops; continuous spectral beds plus room IR deliver clean spatial identity without masking ball-on-ball click clarity.

2. **Five-Family Procedural Cue Strike Timbre (`CueTimbreFamily`)**
   - Upgrade `SoundEngine.playCueHit(speed, pan, timbre: CueTimbreFamily)` from a boolean phenolic flag to five material families mapped directly from `CueModel`:
     - `maple_crisp` (`classic_maple`, `pro_ld_maple`): `1480 Hz / 2720 Hz` wood modes + `2600–5800 Hz` transient click.
     - `soft_thud` (`heritage_inlay`): softened transient lowpass `1800–3400 Hz` + `+6 ms` compression pop envelope for warm leather feel.
     - `carbon_thock` (`carbon_revo`): lower damped foam-core shaft modes (`980 Hz / 1820 Hz`, faster decay) for characteristic carbon-fiber thock.
     - `ash_brass` (`ash_heritage`, `master_ebony_ash`): bright ash resonance + crisp `9 ms` `3950 Hz` metallic brass ferrule partial.
     - `phenolic_crack` (`thunder_break`, `aero_jump`): sharp `5800–10000 Hz` click + `3400 Hz` high-energy phenolic crack.

3. **Cue Rack Audio Preview (`SoundEngine.previewCueStrike(timbre)`)**
   - Expose `previewCueStrike(timbre: CueTimbreFamily)` triggered from a compact speaker/audition icon button inside `MenuModal.showCueRack`, playing a clean medium-speed (`~3.4 m/s`, center pan) sample when SFX are enabled.
