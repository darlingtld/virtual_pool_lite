# Billiard Venue Architecture, Lighting Contrast & Ambience Benchmarks (WF-V01)

Authoritative real-world lighting, architectural, visual-contrast and acoustic benchmarks for building **five distinct 3D billiard venues** in Three.js (`LoungeScene.ts`) without washing out the playing bed or the white cue ball.

Every numeric claim cites its primary source. Where a LeaffishPool constant already exists in `src/render/LoungeScene.ts` / `src/render/ProceduralTextures.ts`, it is compared in **§8 Gap Analysis**.

---

## 1. Tournament & Club Billiard Lighting Standards

### 1.1 WPA — World Pool-Billiard Association (primary spec for pool)

Source: **WPA Recommended Equipment Specifications**, §2, §15, §19 (effective Nov 2001, current edition hosted Jan 2024).
<https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf>

| Parameter | WPA value | Metric |
|---|---|---|
| Illuminance on **bed AND rails** | **≥ 520 lux at every point** (48 foot-candles) | ≥ 520 lx |
| Fixture height above bed — **movable** fixture (can be swung aside for referee) | ≥ 40 in above bed | **≥ 1.016 m** |
| Fixture height above bed — **non-movable** fixture | ≥ 65 in above bed | **≥ 1.65 m** |
| Disability-glare ceiling for players | "Blinding light starts at **5000 lux** (465 fc) direct view" | 5000 lx max directed at players |
| Rest of venue (bleachers, walkways) | **≥ 50 lux** (5 fc) | ≥ 50 lx |
| Table bed height (floor → playing surface) | 29¼ in – 31 in | 0.743 – 0.787 m |
| Min. clearance around table (rail edge → obstacle) | 6 ft in every horizontal direction | **1.83 m cueing clearance** |
| Uniformity strategy | "A screen or reflector configuration is advised so that the **center of the table does not receive noticeably more lighting than the rails and the corners**" | flat Emin/Emax across bed |
| Balls | cast phenolic resin, "**should be unpolished**, and should also **not be waxed**" | matte-leaning specular by rule |

Derived **table:venue illuminance ratio ≥ 520:50 ≈ 10:1** — the WPA itself mandates a bright island of light over the bed against a dim surround. This is the single most important contrast anchor for making balls pop.

### 1.2 EN 12193 / CIBSE — European sports-lighting classes (primary spec for snooker & billiards)

Source: **Sport England, *Artificial Sports Lighting* Design Guidance Note** (2012 rev 002), indoor summary tables, which tabulate **BS EN 12193:2007 Table A.11 (Billiards) and the Snooker entry**, plus CIBSE Lighting Guide 4 (LG4) cross-references.
<https://sportengland-production-files.s3.eu-west-2.amazonaws.com/s3fs-public/artificial-sports-lighting-design-guide-2012-051112.pdf>
Standard home: **BS EN 12193:2018** preview <https://webstore.ansi.org/preview-pages/BSI/preview_30392205.pdf>; class system (I = international/national, II = regional/club, III = training/school) confirmed in <https://www.nen.nl/en/nen-en-12193-2018-en-253703>

| Cue sport | Class | Horizontal Eave (lux) | Uniformity Emin/Eave | Min CRI Ra | Notes |
|---|---|---|---|---|---|
| **Billiards** | I | **750** | **0.8** | 80 | TA:PA ratio may be relaxed to 0.5 |
| | II | 500 | 0.8 | 80 | |
| | III | 500 | 0.8 | 80 | training level keeps club illuminance |
| **Snooker** | I | **750** | **0.8** | 80 | TA:PA ratio may be relaxed to 0.5 |
| | II | 500 | 0.8 | 80 | |
| | III | 500 | 0.8 | 80 | |

Cue sports demand **the tightest uniformity in the indoor tables (0.8)** and **CRI Ra ≥ 80 even at training class** — because red/brown ball discrimination on green/blue cloth is the core visual task. Note EN 12193 Class I (750 lx) is ~44 % above the WPA floor (520 lx); LeaffishPool should target the **500–750 lx band** as "club → tournament".

Australian government sports-dimensions guide mirrors the WPA numbers verbatim ("at least 520 lux … at every point"), confirming these are the globally cited floor values: <https://www.cits.wa.gov.au/sport-and-recreation/sports-dimensions-guide/billiards-pool-and-snooker>

### 1.3 Broadcast / televised venue lighting (Crucible-class)

Source: **ILP (Institution of Lighting Professionals) Guidance Note 2/18, *Guidance for Lighting of Televised Sporting Events***.
<https://theilp.org.uk/static/54c3269e-48a0-4f80-aa466e0ff3c90d89/GN02-ilp-guidance-note-2-guidance-for-lighting-of-televised-sporting-events-2018.pdf>

Broadcast-grade targets (ILP GN 2/18 summary recommendations):

| Parameter | Broadcast target |
|---|---|
| Colour rendering | **Ra > 90 with R9 > 50**; **TLCI > 85** |
| Colour temperature | **5000 – 6000 K**, fixtures within **10 mired** of each other |
| Spectator spill on first 12 rows | **< 25 % of average illuminance on field of play** (FOP:spectator ≥ 4:1) |
| Daylight control for indoor events | "usually require **full daylight blackout** to remove variability" |
| Colour consistency | same lamp type across a series of venues (crucial for cut-away camera matching) |

Source: **CIE 083:2019, *Guide for the Lighting of Sports Events for Colour Television and Film Systems*, 3rd ed.** — the international broadcast companion standard behind TLCI/vertical-illuminance requirements. <https://cie.co.at/publications/guide-lighting-sports-events-colour-television-and-film-systems-3rd-edition>

**Heritage/canonical mounting heights** (fixture bottom above bed): classic trough "non-shadow" shades hang low (~0.8–1.0 m, matching the WPA movable-fixture 1.016 m floor), while modern slim LED tournament luminaires "are **hung higher off the table** allow[ing] clear views across the Snooker room" — Billiard & Snooker Heritage Collection / Thurston (manufacturer of WPBSA-era lighting). <https://snookerheritage.co.uk/articles/billiard-table-lighting/>. The current tournament LED reference product is the **Peradon S5802 slim LED luminaire** (2021, twin-unit, hung well above head height): <https://www.worldcuesports.com.au/wp-content/uploads/2014/01/timesafe-PDF-S5802-LED-Snooker-Luminaire-Guide.pdf>

### 1.4 Colour temperature & CRI for cue sports

| Context | CCT | CRI | Source |
|---|---|---|---|
| Club/tournament play (EN 12193) | n/s (luminaire choice) | **Ra ≥ 80** | Sport England/EN 12193 table above |
| Broadcast (ILP GN 2/18) | **5000–6000 K** (daylight-matched for camera white balance) | **Ra > 90, R9 > 50, TLCI > 85** | ILP GN 2/18 §Summary |
| Heritage observation | tungsten ~2700–3000 K "give a much better colour rendering than most fluorescent … obviously very important when playing snooker" | (tungsten CRI ≈ 100) | Snooker Heritage (Clare, 1983/2021) |
| Modern club LED practice | **4000 K neutral white is the common vendor recommendation** for play clarity; 2700–3000 K reserved for ambience layers | CRI ≥ 90 preferred | e.g. HL LED billiard lighting guide <https://hlled.com/billiard-table-lighting/> |

**Design rule for LeaffishPool:** keep the *playing bed* source in the **3500–5000 K, CRI ≥ 90** band (crisp ball/line discrimination) and push *ambience* layers (sconces, neon, skyline) warm (2200–3000 K) or cool (7000 K+ window night) for mood. Never let the ambience layer's colour cast swamp the bed: WPA 10:1 ratio applies to luminance, and the ambience hue should sit ≥ ~50 % desaturated relative to bed key.

### 1.5 Anti-glare strategy for glossy phenolic balls

- **Uniformity, not raw power**: WPA mandates center ≈ rails ≈ corners via screens/reflectors; EN 12193 demands Emin/Eave ≥ 0.8. A flat field kills the "hot spot under the middle lamp" that makes a cue ball blow out at aim-camera angles.
- **Disability glare cap**: directed light on players < 5000 lx (WPA §15). In Three.js terms: no bare `PointLight`/`SpotLight` cones intersecting the player's eye line to the bed; keep emissive bulb meshes small and shaded (our green cone shades do this physically).
- **Veiling reflections on balls**: phenolic balls are near-mirror clearcoat; the fix at source level is **large, diffused emitters** (trough shades / LED panels) rather than point sources, so speculars are wide soft bands instead of blinding pinpoints — and the rule-level mitigation that balls stay **unpolished/unwaxed** (WPA §16) to keep gloss spread. In-engine: `clearcoatRoughness ≥ ~0.04`, `roughness ≈ 0.07` matches "clean but unpolished phenolic".
- **Spectator/background luminance discipline**: broadcast guidance caps front spectator rows at < 25 % of FOP illuminance (ILP) and WPA floors the venue at 50 lx vs 520 lx bed — i.e. **background luminance ≈ 5–25 % of bed luminance**. This dark-surround ratio is what keeps a 100 %-white cue ball from value-merging with anything behind it.

---

## 2. Venue Archetype Architecture & Scenic Cues

### 2.1 Classic Walnut Private Parlor  *(≈ current `LoungeScene` default)*

- **Room shell**:绅士俱乐部 proportions — generous cueing clearance ≥ 1.83 m around the table (WPA §19) → for a 12 ft snooker outer ~3.9 × 2.1 m the comfortable room is **≈ 7.5 × 5.7 m minimum; 9.8 × 7.8 m** (our current shell) is a luxury-parlor size with seating zone. Ceiling **≥ 2.7 m** to clear the lamp bar at 1.62 m + suspension.
- **Signature elements**: walnut wainscoting (~1.1–1.2 m chair rail), deep olive/charcoal upper walls (reflectance ρ ≈ 0.08–0.15 — keep surround dark), timber ceiling, hardwood floor + dark rug under table, wall cue rack, brass + emerald-glass 3-shade lamp bar over the bed center-line, warm wall sconces at ~1.3–1.4 m (≈ eye height, outside sightlines to the bed).
- **Light recipe**: tungsten-warm key **2700–3000 K**, dim sconces ≈ 15–25 % of bed luminance, bed key ≈ 500 lx equivalent. Reference: heritage trough shades + club practice (Snooker Heritage, above); WPA §15.
- **Palette anchors**: walnut `#6B4A33→#3A241A`, wainscot olive `#1E221E`, emerald shade glass `#0E4F2D`, brass `#C59A47`, rug burgundy `#3B171B`.

### 2.2 High-Rise Urban Skyline Loft

- **Composition**: one full wall = floor-to-ceiling glazing with a **night city skyline emissive backdrop** (texture/quad, not geometry); mullion grid every 0.9–1.2 m to break reflections. Ceiling 2.8–3.2 m; polished concrete or dark oak floor.
- **Lighting thesis**: **warm pool of table light vs cool blue exterior**. Interior key stays 2700–3500 K over the bed only; the skyline quad carries **7000–12000 K** blue-cyan window/building emission. Real-world reference for warm-cool cozy contrast and 41st-floor loft glazing: Henkin Shavit *Skyline Loft TLV* <https://homeworlddesign.com/skyline-loft-tlv-henkin-shavit-design-studio>; warm-cool layering technique: <https://alici.ai/formulas/media/dreamyrooms-ai/1dbf6720-4469-567b-b949-00fcff3f319e-dreamy-rainy-night-cozy-loft-apartment>.
- **Contrast control**: the window wall is the hazard — daylight or bright skyline behind the far rail can silhouette balls. Broadcast rule of thumb applies: keep backdrop luminance **≤ 25 % of bed luminance** (ILP 25 % spill rule applied visually); night skyline emissive intensities should peak ~0.5–0.8 (sRGB) with the bed key driving bed luminance to ~2.5–4× that. If a daylight variant is added: sheer blinds + bed key raised to the EN Class I 750 lx equivalent so the **10:1 → ~4:1** ratio still holds.
- **Scenic depth**: skyline quad should sit **behind** a fog-tinted glass pane (double-glazed sheen) so `FogExp2` and glass reflection separate it from the room shell.

### 2.3 Crucible-Style Broadcast Snooker Arena

- **The real venue**: Crucible Theatre, Sheffield (opened 1971, RHWL architects; thrust stage by Tanya Moiseiwitsch). Auditorium seats **980**; audience wraps the stage on **three sides**; "**no spectator is more than 22 yards (20 metres)** from the performance". <https://en.wikipedia.org/wiki/Crucible_Theatre> · Refurbished 2007–2010 by Burrell Foley Fischer, capacity confirmed 980: <https://theatreplan.com/projects/crucible-theatre> · Grade II listed (NHLE 1392311). Sheffield Council is studying expansion 964 → ~1,480 seats: <http://democracy.sheffield.gov.uk/documents/s86426/Crucible%20Investment%20and%20Upgrade%20Policy%20Committee%20Report%20updated.pdf>
- **Bowl geometry to fake it in a compact shell**: steep single rake on three sides starting ~1 m behind the barriers; rows rising at ~30–34° sightline rake; lowest row ≈ eye level with the rail top so heads never cross the bed sightline; seat rows can be **instanced dark boxes** — the bowl is lit at < 25 % FOP so detail is wasted (ILP spill rule).
- **Broadcast signature**: "Down go the lights inside Sheffield's Crucible Theatre, **an overhead galaxy replaced by darkness**" — the audience sits in near-black while the table blazes under the gantry. <https://www.bbc.com/sport/snooker/articles/c3dll4mzpdjo>
- **Lighting gantry**: black box truss ~5–6 m above floor (i.e. ≥ 1.65 m non-movable clearance over bed per WPA §15, here far higher) carrying the table luminaires + audience blinders; overhead rig replaced in 2010 with **OSRAM COINlight-OSTAR LED modules** — the venue has been LED-lit for broadcast since 2010: <https://www.installation-international.com/technology/osram-goes-snooker-loopy-for-the-crucible> · <https://www.fxdesign.co.uk/osram-s-led-modules-illuminate-the-crucible-theatre-in-sheffield>
- **Perimeter dressing**: illuminated sponsor **barriers ~0.9–1.0 m high** ringing the table at ≈ 1.83–2.0 m clearance (WPA §19 cueing space), dark baize-skirted table surround, glowing scoreboards high on the two short walls. Acoustics: the bowl is famously **near-silent** during play — "suffocating silence in the auditorium" <https://www.nytimes.com/athletic/6330888/2025/05/04/world-snooker-championship-2025-sheffield-crucible-saudi-arabia>; d&b Soundscape spatial system installed 2022 for reinforcement: <https://www.lsionline.com/soundscape-in-the-frame-at-sheffield-crucible>
- **Colour recipe**: broadcast 5000–6000 K key on bed (ILP), cool-neutral bowl, warm-white barrier LEDs as the only mid-field bright line.

### 2.4 Retro Brick Neighborhood Pool Hall

- **Architecture**: converted commercial/warehouse bay — **exposed brick** (ρ ≈ 0.25–0.35, warm red-brown), **timber or steel beam ceiling 3.5–5 m**, columns between table bays, concrete/wood floor. Multiple table bays each with their own pendant set: industrial spun-steel or green-glass shades, or heritage brass rails of 3–6 shades for snooker tables (Home Leisure Direct install guidance: <https://www.homeleisuredirect.com/blog/pool/pool-table-lighting-heights.html>; shade sets: <http://www.fcsnooker.co.uk/acatalog/Online_Catalogue_Table_Lighting_99.html>).
- **Spacing**: table-to-table/table-to-column **≥ 1.83 m** (WPA §19) — the "packed but playable" neighborhood density.
- **Neon**: warm vintage neon signage (beer-brand style, ~2200–2700 K effective warm glow + saturated red/blue script) on the brick, kept **off-axis from the bed sightlines** and dim enough that neon reflections on rails stay < bed key. Reference atmosphere: classic Chicago tavern pool halls <https://chibarproject.com/reviews/citypoolhall>; neon-as-ambience layering <https://www.firehouseneon.com/blogs/neon-sign-articles-and-faq/how-to-create-a-pool-hall-vibe-in-your-home-bar>.
- **Light recipe**: per-table pendants 2700–3000 K, bed ≈ 500 lx (EN Class II/club), ambient hall 50–150 lx (WPA ≥ 50 lx floor), neon purely decorative at ≤ ambient luminance. Dimming zones per table for league-night vs quiet-afternoon scenes <https://poolhallpros.com/business-guides/pool-room-decor-style-and-atmosphere-ideas>.

### 2.5 Modern Japanese / Nordic Minimalist Timber Studio

- **Materials**: slatted cedar/hinoki or pale oak wall screens (kumiko rhythm ~30–60 mm slats), soft neutral lime/clay plaster (ρ ≈ 0.55–0.7), tatami or pale timber floor, shoji sliding panels as the daylight source. Reference material/light palettes: <https://awedeco.com/contemporary-japanese-style> (off-white, charcoal, warm wood, **diffused — not direct — light**); shoji lookbook: <https://www.dezeen.com/2026/01/25/interiors-translucent-shoji-screens-light-in-lookbooks/>; washi/earthen light shaping: <https://www.yoshinowisdom.com/japanese-interior-design-natural-materials>.
- **Shoji daylight diffusion (the glare engine)**: washi transmits **≈ 40–60 %** of incident daylight and scatters almost all of it — screening performance is measured by **haze = diffuse/total transmittance × 100 %** (J-STAGE *Study on Optical Property of Shoji Papers*: <https://www.jstage.jst.go.jp/article/transjtmsj1972/56/7/56_7_T35/_article/-char/en>); hand-made kozo washi diffuses more and reflects less specularly than machine-made (same study). In-engine: a shoji wall = large **emissive area-light quad** (perfect Lambertian diffuser, zero specular) behind a slat-grid occluder — a naturally glare-free source that cannot blow out the cue ball at any angle.
- **Glare discipline**: Tanizaki's "In Praise of Shadows" aesthetic — let the bed sit at the **bright end of a dim room**: ambient 100–200 lx diffuse from shoji, bed key 500 lx 3500–4000 K → ~3–5:1, softer than the WPA 10:1 club ratio but still well inside broadcast 4:1. Early-20th-century Japanese lighting design pursued exactly this "delicate, indistinct light" through washi diffusion: <https://journal.eahn.org/article/id/7620/>.
- **Table fixture**: slim linear LED (Peradon S5802-style, 4000 K, CRI ≥ 90) hung high (≥ 1.65 m, WPA non-movable rule) or a minimal 3-shade black/brass bar; **no** warm sconce clutter — one ikebana/tokonoma accent spot at most.

---

## 3. Procedural WebGL / Three.js Rendering Benchmarks

### 3.1 PMREM environment for clearcoat balls

- Mechanism: `PMREMGenerator.fromEquirectangular()` (or `fromScene` with `RoomEnvironment`) pre-filters the env map into roughness-mipped radiance so `MeshPhysicalMaterial.clearcoat` gets correct glossy IBL. Docs: <https://threejs.org/docs/pages/PMREMGenerator.html> · <https://threejs.org/docs/pages/RoomEnvironment.html> (source: <https://github.com/mrdoob/three.js/blob/dev/examples/jsm/environments/RoomEnvironment.js>).
- **The balls' speculars are 90 % environment map**: our ball material is `clearcoat: 1.0, clearcoatRoughness: 0.04, roughness: 0.075, envMapIntensity: 1.35` — with roughness that low, direct lights contribute almost nothing to shape; the equirect canvas **is** the look. Per-venue env canvases must preserve:
  1. **Bright zenith lamp trio** at ~16 % of canvas height (matches real pendant positions, gives the signature 3-dot highlight),
  2. **Horizon felt-bounce band** (subtle green ≈ 0.18 alpha) for lower-hemisphere tint,
  3. **Venue-specific mid/lower hemisphere**: warm sconce pair (parlor), cool skyline band on one azimuth only (loft), near-black lower hemisphere + one bright barrier ring (Crucible), warm brick horizon with one saturated neon smear (retro), bright diffuse shoji wall band (studio).
  4. **Peak:floor luminance ratio inside the env canvas ≈ 4–10:1** (mirrors §1 ratios). Keep the canvas peak at pure/near-white `rgba(255,248,224,1.0)` only in tiny lamp cores; large white areas flatten ball shading.
- `envMapIntensity` budget: balls 1.2–1.4 (hero), walnut rail clearcoat 0.6–0.75, felt 0.3–0.35 (kills cloth sheen, keeps it matte wool), floor 0.4–0.5.

### 3.2 Tone-mapping exposure per venue (ACESFilmic)

`renderer.toneMapping = ACESFilmicToneMapping` (Stephen Hill fit) <https://threejs.org/docs/pages/module-ACESFilmicToneMappingShader.html>. ACES rolls off highlights smoothly — the safety net under a white cue ball — but exposure must be tuned per room brightness so the **bed lands at ~65–80 % of display white** (never 100 %: the cue ball needs headroom):

| Venue | Ambient target | `toneMappingExposure` | Fog (FogExp2 density) | Notes |
|---|---|---|---|---|
| Walnut Parlor | 50–100 lx equiv. | **1.0–1.1** (current 1.08 ✓) | 0.022 warm `#18110c` | current tuning is on-benchmark |
| Skyline Loft (night) | 30–80 lx + cool window | **0.95–1.1** | 0.02 cool-navy tinted | window quad emissive ≤ 0.8 sRGB |
| Crucible Arena | bowl ≈ 5–15 lx | **1.1–1.25** | 0.03 neutral-dark, short | punch the bed; bowl falls to black — BBC "overhead galaxy replaced by darkness" |
| Retro Pool Hall | 100–150 lx | **1.0–1.15** | 0.018 warm-brown | neon smears stay < key |
| Timber Studio (day) | 150–250 lx | **0.85–1.0** | 0.012 warm-white | brightest room; exposure down so shoji doesn't clip |

Depth separation in a compact shell: keep `FogExp2` subtle (0.012–0.03) and **colour-matched to each venue's ambient** so the backdrop quad/walls recede without a visible fog wall; camera far plane 30 m already brackets all rooms.

### 3.3 Web Audio ambience profiles

Mechanics (all standard Web Audio): `AudioContext` → noise `AudioBufferSourceNode` (looping generated buffer) → `BiquadFilterNode` shaping → `GainNode` (bed level −30…−42 dBFS ≈ 0.01–0.03 gain) → optional `ConvolverNode` room tail → destination. Convolver: <https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode>; parametric impulse-response synthesis (exponentially decaying noise burst per channel): <https://webaudio.github.io/web-audio-api/convolution.html>; pink-noise filter bank (Paul Kellet's −3 dB/octave approximation): <https://noisehack.com/custom-audio-effects-javascript-web-audio-api/>.

Spectral recipe per venue (generate procedurally, no assets):

| Venue | Base noise | Filter shape | Room tail (Convolver IR) | Occasional events |
|---|---|---|---|---|
| Walnut Parlor | brown noise, lowpass ~250 Hz, gain ~0.02 | + faint 50/60 Hz mains hum at −50 dB | RT ≈ 0.4–0.6 s, warm (lowpass IR) | clock tick loop ~1 Hz at −45 dB, rare wood creak |
| Skyline Loft | pink noise, bandpass 200–800 Hz, gain ~0.012 | highpass 120 Hz (no rumble) | RT ≈ 0.3 s (glass+concrete, bright) | distant wind gusts (slow LFO on gain ±20 %), faint traffic swell |
| Crucible Arena | pink noise, lowpass 500 Hz, gain ~0.008 | presence bump 1–2 kHz | RT ≈ 0.8–1.2 s, large-hall IR decay | **near-silence by design** (BBC/NYT "suffocating silence"); rare single cough, applause swell on century breaks |
| Retro Pool Hall | pink noise, lowpass 800 Hz, gain ~0.02 | jukebox bleed band 200 Hz–4 kHz at −35 dB | RT ≈ 0.6–0.9 s (brick, lively) | murmured chatter bed (bandpassed pink noise bursts 300 Hz–3 kHz), glass clink, distant ball-break crack |
| Timber Studio | brown noise, lowpass 400 Hz, gain ~0.015 | notch at 1 kHz (calm) | RT ≈ 0.25–0.4 s (tatted + wood, dry) | birdsong/water-particle one-shots very rare, shoji slide |

Room-tone realism anchor: BB93/sports-hall acoustics practice puts big reverberant halls in the **1.5–2.5 s** band and small treated rooms under **0.8 s** — use short IRs (0.25–1.2 s) per table above; never let the tail mask the *click* of ball contact, which is the game's core feedback sound. (Sport-hall RT context: <https://dael.euracoustics.org/confs/fa2023/data/articles/000571.pdf>; small-room targets: <https://www.woodcoustics.com/download.php?src=files%2Ftechnisch%2Fbijlageen%2Fnagalmtijdeneng.pdf>)

---

## 4. Master Benchmark Table (copy-paste for venue configs)

| Benchmark | Value | Source |
|---|---|---|
| Bed illuminance — club floor | **≥ 520 lx everywhere on bed+rails** | WPA §15 |
| Bed illuminance — tournament (EN I) | **750 lx** (uniformity ≥ 0.8, CRI ≥ 80) | EN 12193 via Sport England |
| Bed:surround illuminance | **≥ 10:1** (520 lx : 50 lx) | WPA §15 |
| Broadcast FOP:spectator rows | **≥ 4:1** (spill < 25 %) | ILP GN 2/18 |
| Fixture height above bed | movable **≥ 1.016 m**; fixed **≥ 1.65 m** | WPA §15 |
| Player glare cap | < 5000 lx directed view | WPA §15 |
| Broadcast CCT / CRI | **5000–6000 K / Ra>90, R9>50, TLCI>85** | ILP GN 2/18 |
| Play CCT / CRI (engine target) | **3500–5000 K bed key, CRI ≥ 90**; ambience 2200–3000 K or ≥ 7000 K | §1.4 synthesis |
| Cueing clearance | **≥ 1.83 m** rail edge → obstacle | WPA §19 |
| Table bed height | 0.743–0.787 m | WPA §2 |
| Ball surface | phenolic, unpolished/unwaxed → `clearcoatRoughness ≈ 0.04` | WPA §16 |
| `toneMappingExposure` range | 0.85 (bright studio) – 1.25 (dark arena) | §3.2 |
| Env-map peak:floor ratio | 4–10:1, tiny lamp cores only | §3.1 |
| Ambience bed level | −30…−42 dBFS; IR 0.25–1.2 s | §3.3 |

---

## 5. Gap Analysis vs current `LoungeScene.ts`

| Current value | Benchmark | Verdict |
|---|---|---|
| Room 9.8 × 7.8 m, ceil 2.75 m | ≥ 1.83 m clearance → min ~7.5 × 5.7 m (12 ft) | ✓ comfortable luxury size |
| Lamp bar y = 1.62 above bed(0) | movable-style ≥ 1.016 m / fixed ≥ 1.65 m | ✓ matches traditional low movable shade (parlor archetype); a Crucible gantry variant should raise rig to ≥ 2.2 m |
| `toneMappingExposure = 1.08` | 1.0–1.1 parlor | ✓ |
| Key light 0xfff5e4 + spots 0xfff2dc ≈ 3800–4200 K | play band 3500–5000 K | ✓ |
| Sconces 0xffcb8a ≈ 3000 K | ambience 2200–3000 K | ✓ |
| Ball `clearcoatRoughness 0.04, roughness 0.075, envMapIntensity 1.35` | unpolished phenolic model | ✓ |
| Env canvas: 3 zenith lamps + felt band + 2 sconces | parlor spec ✓; needs 4 new per-venue canvases (§3.1) | extend `createLoungeEnvironment` |
| Single fixed room/lighting rig | five archetypes | refactor `buildLoungeRoom`/`rebuildLighting` into per-venue configs driven by this table |
| `scene.fog = FogExp2(0x18110c, 0.022)` | per-venue fog colour/density (§3.2) | parameterize |
| No ambience audio | §3.3 profiles | add Web Audio room-tone module |

---

## 6. Source List

1. WPA Recommended Equipment Specifications — <https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf>
2. Sport England, Artificial Sports Lighting (EN 12193 tables) — <https://sportengland-production-files.s3.eu-west-2.amazonaws.com/s3fs-public/artificial-sports-lighting-design-guide-2012-051112.pdf>
3. BS EN 12193:2018 — <https://webstore.ansi.org/preview-pages/BSI/preview_30392205.pdf>
4. ILP GN 2/18 Televised Sporting Events — <https://theilp.org.uk/static/54c3269e-48a0-4f80-aa466e0ff3c90d89/GN02-ilp-guidance-note-2-guidance-for-lighting-of-televised-sporting-events-2018.pdf>
5. CIE 083:2019 TV/film sports lighting — <https://cie.co.at/publications/guide-lighting-sports-events-colour-television-and-film-systems-3rd-edition>
6. ANSI/IES RP-6 sports lighting — <https://ies.org/products/recommended-practice-lighting-sports-and-recreational-areas>
7. Billiard & Snooker Heritage: table lighting history/heights — <https://snookerheritage.co.uk/articles/billiard-table-lighting/>
8. Peradon S5802 LED luminaire guide — <https://www.worldcuesports.com.au/wp-content/uploads/2014/01/timesafe-PDF-S5802-LED-Snooker-Luminaire-Guide.pdf>
9. CITS (Gov. of Western Australia) billiards dimensions/lighting — <https://www.cits.wa.gov.au/sport-and-recreation/sports-dimensions-guide/billiards-pool-and-snooker>
10. Crucible Theatre facts — <https://en.wikipedia.org/wiki/Crucible_Theatre> · <https://theatreplan.com/projects/crucible-theatre> · <https://www.bbc.com/sport/snooker/articles/c3dll4mzpdjo> · OSRAM LED rig: <https://www.installation-international.com/technology/osram-goes-snooker-loopy-for-the-crucible>
11. Shoji/washi optics — <https://www.jstage.jst.go.jp/article/transjtmsj1972/56/7/56_7_T35/_article/-char/en> · <https://journal.eahn.org/article/id/7620/> · <https://www.dezeen.com/2026/01/25/interiors-translucent-shoji-screens-light-in-lookbooks/>
12. Loft/interior references — <https://homeworlddesign.com/skyline-loft-tlv-henkin-shavit-design-studio> · <https://chibarproject.com/reviews/citypoolhall>
13. Three.js PMREM/RoomEnvironment/ACES — <https://threejs.org/docs/pages/PMREMGenerator.html> · <https://threejs.org/docs/pages/RoomEnvironment.html> · <https://threejs.org/docs/pages/module-ACESFilmicToneMappingShader.html>
14. Web Audio convolution/noise — <https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode> · <https://webaudio.github.io/web-audio-api/convolution.html> · <https://noisehack.com/custom-audio-effects-javascript-web-audio-api/>
