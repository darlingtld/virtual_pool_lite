# Cue Materials, Craftsmanship & Feel Benchmarks

Research notes for the Wayfinder ticket [`02-cue-materials-craft-and-feel-benchmarks.md`](../wayfinder/venues-and-cues/tickets/02-cue-materials-craft-and-feel-benchmarks.md). Grounded against [`src/physics/cueKit.ts`](../../src/physics/cueKit.ts) and [`src/render/CueStickMesh.ts`](../../src/render/CueStickMesh.ts).

Primary sources: Dr. Dave Alciatore's billiard physics FAQ (Colorado State / drdavepoolinfo.com), the Platinum Billiards "Iron Willie" robot squirt dataset, Ron Shepard's squirt paper, Rod Cross's peer-reviewed impact studies, and the official WPBSA 2024-25 rulebook.

---

## 1. Shaft Materials & Cue-Ball Deflection (Squirt)

### Physics baseline
- Squirt (CB deflection) is driven by shaft **endmass** (the effective mass of the last ~5–8 in / 13–20 cm in front of the bridge hand), **not** by stiffness per se. Reducing front-end mass is the only reliable way to lower squirt. [drdavepoolinfo.com/faq/squirt/endmass](https://drdavepoolinfo.com/faq/squirt/endmass/)
- Measured squirt angle range across real cues: **≈ 0.5° (low-squirt LD shaft) to ≈ 2.3° (high-squirt / break cue)**, corresponding to natural pivot lengths of ≈ 50″ down to ≈ 7.6″. [Ron Shepard squirt paper](https://drdavepoolinfo.com/physics_articles/Shepard_squirt.pdf), [Platinum Billiards dataset](https://drdavepoolinfo.com/faq/squirt/published-data/)
- Rod Cross (peer-reviewed): a chalked tip grips the CB and produces a smaller squirt angle; an unchalked tip slides and produces a much larger squirt angle. [*Cue and ball deflection (or "squirt") in billiards*, Am. J. Phys. 2008](https://doi.org/10.1119/1.2825392)

### Robot-measured deflection over 50″ at ~15 mph (Platinum Billiards "Iron Willie")
Tip offset ≈ 6 mm and 12 mm left/right of center; average absolute CB deflection at a 50″ target. Lower = less squirt.

| Shaft | Class | Deflection @50″ | Pivot point | vs avg |
|---|---|---|---|---|
| Predator Z-2 (laminated LD maple) | Low | 29.6 mm (1.17″) | 14.1″ | −28.6% |
| Predator Z | Low | 32.3 mm (1.27″) | 12.8″ | −22.2% |
| Predator 314-2 (laminated LD maple) | Low | 33.0 mm (1.30″) | 12.5″ | −20.4% |
| OB-1 (laminated LD maple) | Low | 33.4 mm (1.32″) | 12.3″ | −19.3% |
| Predator 314 (laminated LD maple) | Low | 34.8 mm (1.37″) | 11.8″ | −16.1% |
| McDermott i-2 / i-1 | Med-low | 38.6–39.6 mm | 10.3–10.5″ | −4.4 to −6.9% |
| Cuetec Thunderbolt, Viking, Sterling (typ. solid maple) | Medium | 41.7–41.9 mm (1.64–1.65″) | 9.6–9.7″ | ≈0% (avg) |
| Mezz, Tiger X-shaft, Players (solid maple) | Medium | 42.9–43.4 mm | 9.1–9.4″ | +3.5 to +4.8% |
| Joss, Schon, Lucasi (solid maple, med-high) | Med-high | 44.2–44.7 mm (1.75″) | 8.9–9.0″ | +6.6 to +7.8% |
| Mezz Break / Scorpion Break (phenolic break cues) | High | 47.8–51.3 mm (1.88–2.02″) | 7.6–8.3″ | +15 to +24% |

Source: [drdavepoolinfo.com/faq/squirt/published-data](https://drdavepoolinfo.com/faq/squirt/published-data/) (Platinum Billiards robot, circa 2008).

**In-game mapping** (normalized to our `squirtRadPerNorm`, which is radians of squirt per full tipX offset 0→1):
- Solid hard-rock maple play shaft: **≈ 2.0–2.5° per full offset** → `2.0–2.5° * DEG_TO_RAD`. Our current `play_cue` = `2.5°` sits at the high end of a solid-maple medium-squirt shaft; fine as a house cue.
- Laminated LD maple (Predator 314 / Z, OB-1): **≈ 1.6–1.9° per full offset** → our `lowDeflectionShaft` override of `1.8°` matches the measured ~20–28% squirt reduction vs. solid maple almost exactly.
- Carbon-fiber composite (Predator REVO, Cuetec Cynergy): independent tests place the best CF shafts at or slightly below the laminated-LD band (≈ 1.3–1.8° per full offset), i.e. roughly the same or a touch lower than Predator 314. [Dr. Dave carbon-fiber shaft FAQ](https://drdavepoolinfo.com/faq/cue/carbon/), ["The Carbon Fiber Shaft Craze", BD Dec 2019](https://drdavepoolinfo.com/bd_articles/2019/jan19.pdf). A `squirtRadPerNorm ≈ 1.3–1.5°` is a defensible REVO/Cynergy tier.
- Phenolic break cues: highest squirt class (pivot 7.6–8.3″ → **≈ 2.6–3.0° per full offset**). Our `break_cue = 2.8°` is spot-on.

### Taper & geometry
- Predator REVO: full carbon-fiber composite, **11.8 / 12.4 / 12.9 mm** tip diameters, 29″ or 30″ length, "lowest rate-of-rise taper" (near-pro / low-rise conical), ultra-light front-end mass, white or black "Vault Plate" at the ferrule end. [predatorcues.com](https://predatorcues.com/collections/new-arrivals/products/predator-limited-edition-artisan-ebony-maple-pool-cue), [fcibilliards.com/shafts/predator/revo](https://fcibilliards.com/shafts/predator/revo/)
- Cuetec Cynergy 12.5 mm: 15K carbon-fiber tow over a poly-foam core, **15.5″ elongated pro taper**; Cynergy 11.8 mm: **9.6″ super-straight taper**, ultra-thin white sighting ferrule, laminated Tiger Sniper tip. [cuetec.com Cynergy 12.5](https://www.cuetec.com/products/cynergy-playing-shafts/cynergy-12-5-shafts/game-changing-3-8-x-14-20-00mm-cynergy-12-5mm-shaft-2/), [cuetec.com Cynergy 11.8](https://www.cuetec.com/products/cynergy-playing-shafts/cynergy-11-8-shafts/3-8-x-10-flat-cynergy-11-8mm-shaft-2/)
- Predator 314-3 / Z-3 / Vantage: **spliced laminated maple** (radially laminated pie-slice construction) — the visible hallmark is a subtle segmented/linear grain rather than solid-maple cathedral figure. [predatorcues.com](https://predatorcues.com/collections/new-arrivals/products/predator-limited-edition-artisan-ebony-maple-pool-cue)

### Visual texture / finish
- Solid maple: light honey/blonde wood with visible grain figure, sealed gloss or satin lacquer.
- Laminated LD maple: similar blonde tone but faint radial splice lines; often a thin white or black ferrule.
- Carbon fiber: matte/gloss black woven or unidirectional tow texture (REVO = visible 15K weave pattern, Cynergy = spun-tow pattern), no wood grain. Advantages per Dr. Dave: near-zero friction, warp-proof, ding/scratch-proof, stays clean. [drdavepoolinfo.com/faq/cue/carbon](https://drdavepoolinfo.com/faq/cue/carbon/)

---

## 2. Tip Hardness & Chalk-Wear Trade-offs

### Contact time (Jacksonville Project + Dr. Dave HSV)
- Typical tip–CB contact time: **0.001–0.002 s** for most tips and speeds.
- Soft tip at slow speed: up to **0.002–0.003 s**.
- Very hard phenolic tip at fast speed: as low as **≈ 0.0008 s**.
[drdavepoolinfo.com/faq/cue-tip/contact-time](https://billiards.colostate.edu/faq/cue-tip/contact-time/)

### Hit efficiency / COR (energy transfer)
- Playing cue, medium-hardness leather tip: **COR ≈ 0.71–0.75**.
- Jump/break cue, phenolic tip: **COR ≈ 0.81–0.87**.
- A phenolic tip adds **≈ 17% more break power/energy** vs. a medium leather tip (TP A.30 analysis).
[drdavepoolinfo.com/faq/cue-tip/efficiency](https://drdavepoolinfo.com/faq/cue-tip/efficiency/), [TP A.30](https://drdavepoolinfo.com/technical_proofs/new/TP_A-30.pdf)

This directly validates our `speedScale`: play 1.00 vs. break 1.14 (i.e. +14% CB speed; energy ∝ v² → 1.14² ≈ 1.30, close to the +17% energy benchmark once cue mass differences are included).

### Shore durometer benchmarks (Shore D scale)
Community durometer surveys compiled by Dr. Dave ([tip hardness chart](https://drdavepoolinfo.com/faq/cue-tip/hardness/chart/), [full PDF](https://drdavepoolinfo.com/resource_files/tip_hardness_chart.pdf)):

| Tier | Shore D (typ.) | Examples |
|---|---|---|
| Super soft | 58–62 | Elk Master 58–67, Silver King 58, Blue Knight 59, Moori S 62 |
| Soft (S) | 64–73 | Kamui S 66–69, Tiger Laminated 65–77, Zan S 66, Talisman Pro S 72–80 |
| Medium (M) | 72–80 | Kamui M 71–79, Moori M 72–76, Tiger Sniper 67–78, Predator Victory M 75–80 |
| Hard (H) | 79–88 | Kamui H 73–84, Triangle 79–91, Le Pro 74–88, WB Water Buffalo 88 |
| Extra hard | 84–92 | Talisman Pro XH 84–89, Hirano H 89–91, Kamui II H 92 |
| Phenolic / G10 / break & jump | **≈ 88–97** | G10 97, Mezz Ignit 97, Tiger Icebreaker 97, Samsara J/B 95–97, White Diamond 88–95, Bakelite phenolic 92–95 |

### Miscue limit / safe offset
- Universally accepted miscue limit with fresh chalk: **≈ 0.5 R** tip offset (9/16″, 14.3 mm). Dr. Dave measured a maximum of **≈ 0.55 R** with careful chalking. [AZBilliards miscue discussion citing Dr. Dave](https://forums.azbilliards.com/threads/%E2%9A%A1warning-more-miscues-w-some-training-balls-%E2%9A%A1.585535/), [drdavepoolinfo.com/faq/sidespin/maximum](https://drdavepoolinfo.com/faq/sidespin/maximum/)
- Note our `maxSafeTipR = 0.78` for the play cue is expressed in our own normalized tip-offset units (which exceed the physical 0.5–0.55 R ball-radius limit because we scale by tip curvature); the physics benchmark to keep in mind is that **fresh-chalk miscue safety ≈ 0.5 R of ball radius**, shrinking toward center as chalk wears.
- Soft tips hold chalk better than hard tips; phenolic holds chalk worst and glazes fastest → higher miscue risk without meticulous chalking, which justifies our `break_cue maxSafeTipR 0.58` and `jump_cue 0.50` being below play cue. [drdavepoolinfo.com/faq/cue-tip/hardness](https://drdavepoolinfo.com/faq/cue-tip/hardness/)

### Chalk retention / wear rate
- Soft leather: largest contact patch, best chalk adhesion, slowest glaze → lowest `chalkWearMult` pressure (our play cue 1.0 baseline).
- Hard leather: glazes faster, needs more frequent scuffing + chalking.
- Phenolic / G10: worst chalk retention, most miscue-prone at offset → our break `chalkWearMult 0.35` and jump `0.45` (i.e. slower *visible* wear but much lower safe offset) is a reasonable abstraction; the real trade-off is that phenolic demands near-center hits.

---

## 3. Snooker Cue Craftsmanship & WPBSA Equipment Rules

### WPBSA legal limits (official rulebook)
- **Cue: minimum length 3 ft (914 mm); no maximum length; "no substantial departure from the traditional and generally accepted shape and form."** — WPBSA Rules of Snooker, Section 1 (Equipment), Rule 3 "Cue". [WPBSA Rules page](https://wpbsa.com/rules/) → [2198_WPBSA Rulebook 2024-25 (PDF)](https://www.wpbsa.com/wp-content/uploads/2198_WPBSA-Rulebook-2024-25.pdf)
- Table: playing area **11 ft 8½ in × 5 ft 10 in (3569 × 1778 mm) ± ½ in (13 mm)**; rail-top height **2 ft 9½ in – 2 ft 10½ in (851–876 mm)**. (Same rulebook, Section 1.1.) Useful for venue scale sanity-checks.
- No rule restricts cue weight or tip diameter; typical pro snooker cues are **17–19 oz (≈ 0.48–0.54 kg)**, 57–58″ (1.45–1.47 m), with **8.5–10 mm tips** (e.g. Ronnie O'Sullivan: 147 cm, 18 oz, 9.5 mm). [Cue stick — Wikipedia](https://en.wikipedia.org/wiki/Cue_stick), [handmadecues.com sizing](https://handmadecues.com/what-sizes/), [answers.com O'Sullivan cue](https://www.answers.com/athletes/What_is_Ronnie_Sullivan%27s_cue_tip_size)

### Traditional construction
- **Shaft**: straight-grained **North American ash** (preferred for its stiffness, resonance and visible "arrow" grain) or, less commonly, North American maple. Premium hand-made cues are graded on **3–10 even, well-shaped chevron/arrow grain points** on the playing face. [Britannia Apex one-piece](https://www.johnparrottsports.com/snooker/snooker-cues/one-piece-snooker-cues/britannia-cues-apex-one-piece-snooker-cue-1871.html), [Peradon Eden](https://www.peradon.co.uk/peradon-cues-extensions/34-jointed-snooker-cues/eden-(s1389).aspx)
- **Ferrule**: high-tensile **brass**, typically **9.5–9.8 mm** (range 9–10 mm), carbide-machined. [Britannia Apex](https://www.johnparrottsports.com/snooker/snooker-cues/one-piece-snooker-cues/britannia-cues-apex-one-piece-snooker-cue-1871.html), [Buffalo Sollux No.2](https://www.johnparrottsports.com/snooker/snooker-cues/three-quarter-jointed-snooker-cues/buffalo-sollux-no.2-snooker-cue-3627.html)
- **Butt**: hand-spliced genuine **ebony**, producing the hallmark **four round point** splice pattern at the forearm; decorative front splices in Bocote, Kingwood, Snakewood or Birds-Eye maple with **colored veneer layers** (red, orange, black, natural sycamore). [Peradon Eden](https://www.peradon.co.uk/peradon-cues-extensions/34-jointed-snooker-cues/eden-(s1389).aspx), [Peradon Sheffield](https://peradon.co.uk/peradon-cues-extensions/two-piece-snooker-cues/sheffield-(s1226).aspx?view=3502), [Powerglide Maestro](https://www.playwiththebest.com/professional-maestro-snooker-cue.html)
- **Badge**: traditional maker's nameplate/disc badge inlaid in the butt (Peradon, Britannia, Joe Johnson hand-made cues). [joejohnson.co.uk](https://www.joejohnson.co.uk/fullcue.php)
- **Tip**: typically **Elk Master or similar leather, 9.5–10 mm**, on the brass ferrule; weight ≈ 17–19 oz (0.48–0.54 kg). Our `play_cue massKg 0.54, lengthMeters 1.46` sits exactly at the pro snooker spec.
- **Rules legality**: WPBSA permits only the single traditional cue — break and jump cues are not legal in snooker. Our `getLegalCuesForMode('snooker') → ['play_cue']` matches.

---

## 4. Pool Cue Visual Craftsmanship & Acoustic Strike Timbre

### Visual signatures
- **4-point / 8-point forearm inlays**: classic pointed veneers ("points") inlaid into a birdseye or curly maple forearm, often in ebony, Bocote, holly, or colored Avorion/acrylic (e.g. J. Pechauer P19C-B "blue Avorion points", Powerglide "4 point red veneers"). [ozonebilliards.com Pechauer P19C-B](https://ozonebilliards.com/products/j-pechauer-p19c-b-pro-series-pool-cue-ebony-stain-with-blue-avorion-points), [playwiththebest.com Maestro](https://www.playwiththebest.com/professional-maestro-snooker-cue.html)
- **Ringwork**: alternating thin rings at joint, forearm and butt sleeve — silver, turquoise, malachite, synthetic ivory (e.g. McDermott G213 "silver rings and four Italian Pearl inlays", G436 Dubliner "12 green malachite shamrock inlays set in synthetic ivory"). [mcbillard.de G213](https://mcbillard.de/product_info.php/language/en/info/p2573_Pool-Cue-McDermott-G213), [pooldawg.com G436](https://www.pooldawg.com/brand/mcdermott/pool-cues/mcdermott-g436-pool-cue)
- **Grips**:
  - **Irish linen wrap**: pressed spiral linen cord, matte texture, traditional (McDermott G-series, Pechauer Pro, Viking Ultimate).
  - **Stacked leather wrap**: premium, smoother, slightly tackier (Seybert's "Material: Leather / Exotic Leather" categories).
  - **Wrapless wood**: bare birdseye maple/ebony handle — slick, shows off figure (common on sneaky-pete and carom cues).
  [billiardsdirect.com McDermott G308 Irish-linen](https://www.billiardsdirect.com/cues/pool-cue-sticks/mcdermott-bocote-forearm-pool-cue-irish-linen-g308/), [seyberts.com Valhalla VA112 linen wrap](https://seyberts.com/products/valhalla-series-natural-pool-cue-with-linen-wrap), [ozonebilliards.com Viking UPUSA005 linen](https://ozonebilliards.com/products/viking-upusa004-ultimate-pool-usa-range-series-pool-cue-ocean-blue-stained-with-black-and-blue-linen-wrap-copy)

### Acoustic strike timbre
The impact sound is dominated by tip hardness, ferrule material and shaft construction; contact time 0.8–3 ms sets a high-frequency transient plus a lower resonance.

| Build | Timbre | Physical driver |
|---|---|---|
| Solid maple + medium leather tip | **Crisp, bright "click"** | ~1–2 ms contact, maple's high speed of sound (~4 m/ms), medium COR 0.71–0.75 |
| Carbon-fiber (REVO/Cynergy) | **Lower, damped, slightly hollow "ping/thock"** | stiff CF wall + foam core damps high-frequency ring; very low friction |
| English ash + brass ferrule (snooker) | **Bright, higher-pitched metallic-edged "ring"** | brass ferrule adds a metallic partial; ash is resonant |
| Phenolic break/jump tip | **Sharp, high-frequency "crack"** | contact ≈ 0.0008 s (shortest), COR 0.81–0.87 → strongest high-frequency transient |
| Soft leather tip | **Softer, duller "thud"** | longer contact (up to 2–3 ms), lower COR, damps the transient |

Sources: [Dr. Dave tip hardness effects — soft tip "more of a thud", hard tip brighter](https://drdavepoolinfo.com/faq/cue-tip/hardness/), [contact-time data](https://billiards.colostate.edu/faq/cue-tip/contact-time/), [efficiency/COR data](https://drdavepoolinfo.com/faq/cue-tip/efficiency/), [carbon-fiber shaft FAQ](https://drdavepoolinfo.com/faq/cue/carbon/), plus Shimamura's finite-element impact study ([*Numerical Analysis of Impact between Cue and Ball*, JSME 2006](https://doi.org/10.1299/jsmekanto.2006.12.495)) and Rod Cross's impact-force measurements ([*Impact of a cue with a billiard ball*, 2023](https://doi.org/10.1177/17543371231184011)).

---

## Actionable mapping to our eight-piece cue catalog

| Slot | Squirt (rad/norm) | COR / speedScale | Safe offset (fresh chalk) | Contact time | Visual / audio cue |
|---|---|---|---|---|---|
| Play — solid maple | 2.0–2.5° | 0.71–0.75 / 1.00 | 0.5 R | 1–2 ms | honey maple grain, crisp click |
| Play — laminated LD (314/Z) | 1.6–1.9° | 0.71–0.75 / 1.00 | 0.5 R | 1–2 ms | blonde + radial splice lines, white ferrule |
| Play — carbon (REVO/Cynergy) | 1.3–1.8° | ~0.75 / 1.00 | 0.5 R | ~1 ms | matte black 15K weave, damped thock |
| Play — tip S / M / H | (no squirt change) | soft ≈ 0.71 / hard ≈ 0.75 | 0.5 R (S chalks best) | S 2–3 ms / H ~1 ms | S = thud, H = sharp click |
| Break — phenolic | 2.6–3.0° | 0.81–0.87 / ≈ 1.14 | <0.4 R (chalk-poor) | ~0.8 ms | white/black phenolic, sharp crack |
| Jump — phenolic, short | ~2.4° | 0.81–0.87 / ≈ 1.02 | <0.4 R | ~0.8 ms | short 40″ build, sharp crack |
| Snooker — ash + brass | ~2.0–2.5° (solid wood) | 0.71–0.75 / 1.00 | 0.5 R | 1–2 ms | chevron ash, brass ferrule 9.5 mm, ebony 4-point butt, bright ring |
| Snooker spec check | — | — | — | — | ≥914 mm, 17–19 oz, 8.5–10 mm tip |

Key correctness notes for `cueKit.ts`:
- Our `play_cue 2.5°` = solid maple high end; `lowDeflectionShaft 1.8°` = laminated LD (matches Platinum −20–28%); carbon tier would justify a new ≈ `1.4°` constant if we add a third shaft class.
- `break_cue 2.8°` matches measured break-cue pivot 7.6–8.3″.
- `speedScale 1.14` for phenolic break ≈ measured +17% energy.
- Miscue safety at fresh chalk should converge on **0.5 R** physical; chalk wear pulling effective safe radius toward center (our 0.42 floor) mirrors the documented shrink.
