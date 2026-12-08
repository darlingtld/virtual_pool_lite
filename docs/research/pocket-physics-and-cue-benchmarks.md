# Pocket Physics & Cue Benchmarks (WF-01)

Authoritative real-world and Virtual Pool 4–style physical benchmarks for **Pocket Acceptance, Slate Shelf Depth, Lip Hang & Spit-Out**, **Table Condition ranges**, and **Cue Kit physics & Double-Hit criteria** across Chinese 8-Ball (CBSA/Heyball rounded jaws), American 9-Ball (WPA angled jaws), and 12ft Snooker (WPBSA rounded jaws).

Every numeric claim cites its primary source. Where a LeaffishPool constant exists, it is compared at the end.

---

## 1. Pocket Geometry: Mouth, Shelf, Jaw Angle, Vertical Facing

### 1.1 American 9-Ball / WPA tournament pool (primary spec)

Source: **WPA Recommended Equipment Specifications** (effective Nov 2001, current), §9 *Pocket Openings and Measurements*.
<https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf>

| Parameter (9ft, 100″×50″ bed) | Imperial | Metric |
|---|---|---|
| Corner pocket **mouth** (nose-to-nose) | 4.5″ – 4.625″ | **114.3 – 117.5 mm** |
| Side pocket **mouth** | 5.0″ – 5.125″ | **127.0 – 130.2 mm** |
| **Horizontal cut angle** — corner jaws | 142° ± 1° | 142° ± 1° |
| **Horizontal cut angle** — side jaws | 104° ± 1° | 104° ± 1° |
| **Vertical pocket angle** (“back draft”) | 12° – 15° | 12° – 15° |
| **Corner shelf** (mouth line → slate vertical cut, incl. bevel) | 1″ – 2.25″ | **25.4 – 57.2 mm** |
| **Side shelf** | 0″ – 0.375″ | **0 – 9.5 mm** |
| Jaw **facing rubber thickness** | 1/16″ – 1/4″ (preferred ≤1/8″) | 1.59 – 6.35 mm (pref ≤3.175 mm) |
| Cushion nose height | 62.5% – 64.5% of ball dia. (nominal 63.5%) | ≈ 36.3 mm for 57.15 mm ball |
| Ball diameter / mass | 2.25″ ± .005 / 5.5–6 oz | 57.15 mm ± 0.127 / 156–170 g |

Pocket liners: "whenever a ball hits the pocket liner wall below the rim at the top of the rail, the ball is directed downwards" — i.e. the liner upper wall is angled to drive a rim-high ball **down** into the basket, the physical origin of high-speed **Spit-Out** when the ball instead catches the liner rim or back wall.

### 1.2 12ft Snooker / WPBSA (primary spec)

Sources: **WPBSA Official Rules of Snooker & English Billiards (2024-25)**, Section 1 *Equipment*; full-text mirror at CERN club-snooker.
<https://wpbsa.com/wp-content/uploads/2198_WPBSA-Rulebook-2024-25.pdf> · <https://club-snooker.web.cern.ch/club-snooker/rules.html>

| Parameter | Value | Metric |
|---|---|---|
| Playing area (cushion face to face) | 11 ft 8.5 in × 5 ft 10 in, ±0.5 in | **3569 mm × 1778 mm ± 13 mm** |
| Table height (floor → top of cushion rail) | 2 ft 9.5 in – 2 ft 10.5 in | 851 – 876 mm |
| Ball diameter | 52.5 mm ± 0.05 | 52.5 mm |
| Ball set weight tolerance | ±3 g per set | — |
| Baulk line | 29 in from bottom cushion face | 737 mm |
| "D" radius | 11.5 in | 292 mm |
| Black spot | 12.75 in below top cushion face | 324 mm |
| **Pocket openings** | "shall conform to the templates authorised by the WPBSA" (rule gives no mm number) | template-defined |

The WPBSA rulebook deliberately does **not** publish a millimetre pocket size; openings are certified against authorised physical **templates**. Industry/table-fitter consensus for the current WPBSA template is a corner mouth of ≈ 3.375–3.5 in (**≈ 86 – 89 mm**) with generously **rounded jaw radii** (the reason snooker corner jaws "rattle" rather than kick balls out), and centre (side) pockets marginally wider. The Betway Insider investigation quoting WPBSA table fitters and officials confirms template-based certification and the rounded profile: <https://blog.betway.com/snooker/are-the-pockets-on-snooker-tables-really-getting-bigger>. Snooker jaws use a curved cushion termination, not the WPA's straight 142°/104° bevels — model with a **fillet arc**, as LeaffishPool's `jawProfile: 'rounded'` already does.

### 1.3 Chinese 8-Ball / Heyball (CBSA)

No public CBSA millimetre pocket spec exists; the official CBSA/Heyball competition tables (JOY Q-series, Xingjue XJ-628) are 9 ft tables with **tight snooker-style rounded pockets**. Tournament table listings consistently give corner mouths in the **≈ 84 – 90 mm** band and the game is universally described (WPA/Heyball federation materials) as played with "snooker-cut" rounded jaws. Sources:
- JOY Q8 Heyball 9ft professional table: <https://www.thailandpooltables.com/en/joy-q8-chinese-8-ball-table.html>
- Heyball rules & table overview (WPA-affiliated): <https://pooltrips.com/table-types/heyball> — "tight snooker-style pockets and [rounded jaws]".

For the sim, LeaffishPool's `chinese8` corner 86 mm / side 90 mm with a rounded jaw arc is squarely in the accepted tournament band; the rounded jaw radius (real tables ≈ 40–50 mm fillet) is what produces Heyball's characteristic rattled rejections on fast off-center hits.

### 1.4 Dr. Dave / Billiard University: Table Difficulty Factor — the field-calibrated pocket benchmark

Source: **Table Difficulty Factor (TDF)**, Dr. Dave Alciatore / BilliardUniversity.org.
<https://billiarduniversity.org/documents/BU_table_difficulty_factor.pdf> · <https://drdavepoolinfo.com/faq/table/tdf/>

TDF = TSF × PSF × PAF × PLF, built from three corner-pocket measurements: **mouth size**, **facing angle** (or mouth–throat difference 2″ back), **shelf depth** (mouth line → slate top lip edge, where the opening first starts). Calibration anchors:

| Measurement | "Average" (factor 1.00) | "Tough pro" end | "Easy club" end |
|---|---|---|---|
| Pocket mouth | 4.5″ (11.4 cm) | 3.375″ (8.6 cm), PSF 1.55 | 5.25″ (13.3 cm), PSF 0.85 |
| Facing angle | ≈ 140.7–141.7° | > 145.3° | ≤ 137° |
| Shelf depth | 1.5–1.75″ (38–44 mm) | > 2.25″ (57 mm) | ≤ 1.25″ (32 mm) |
| Table size (TSF) | 9 ft = 1.00 | 12 ft = 1.25 | 7 ft bar = 0.85 |

This is the single best primary benchmark for our **Table Condition** "tight pro vs standard" pocket scaling: a pro-tight corner (mouth 98 mm, deep shelf 51–57 mm, facing ≥ 143°) yields TDF ≈ 1.25–1.3, while a club table (mouth 121 mm, shelf ≤ 32 mm) yields ≈ 0.8.

### 1.5 Pocket acceptance vs speed/angle — Lip Hang & Spit-Out thresholds

Sources: Dr. Dave, *"Just How Big are the Pockets, Anyway?"* Parts I–III (BD Nov 2004 – Jan 2005); *Pocket Effective Size and Center*; Bob Jewett BD May/Jun 2013; TP 3.5 / TP 3.6.
<https://drdavepoolinfo.com/bd_articles/2004/nov04.pdf> · <https://drdavepoolinfo.com/bd_articles/2004/dec04.pdf> · <https://drdavepoolinfo.com/bd_articles/2005/jan05.pdf> · <https://drdavepoolinfo.com/faq/pocket/size-and-center/> · <https://drdavepoolinfo.com/technical_proofs/TP_3-5.pdf> · <https://drdavepoolinfo.com/technical_proofs/TP_3-6.pdf>

Measured findings to drive the acceptance model:

- **Effective pocket size is speed- and angle-dependent.** At *slow* speed and shallow angle to the rail, the ball can glance off the rail **in front of** the pocket and still drop — the effective corner target center shifts up to **≈ 0.6 in (15 mm)** toward the rail; for a side pocket up to **≈ 0.3 in (7.6 mm)**. At *fast* speed the aim center moves **away from the cushion onto the pocket facing** — the same jaw contact that helps at slow speed produces **Spit-Out** at high speed.
- **Lip Hang** occurs at the low-speed limit: a ball arriving with insufficient energy to clear the slate shelf lip (WPA shelf 25–57 mm deep at corners, ≤9.5 mm at sides) and no lateral jaw rebound to push it in, comes to rest overhanging the drop. Physically: kinetic energy at the lip < work to rotate the ball's contact point over the lip edge + jaw/liner losses. With LeaffishPool's 2D radial `isBallOverDrop()` this state is impossible — WF-03's 3D shelf model must add a **roll-over torque test at the shelf lip edge** instead of an instant drop.
- **Spit-Out** (rattle-out): high-speed ball enters between the jaws off-center, rebounds from the opposing jaw / liner rim, exits. The WPA liner spec (§10: liner upper wall must deflect a rim-high ball *downward*) is what bounds this — a ball striking the liner **below** the rail-top rim must be captured; striking rim or back wall at speed rebounds. Dr. Dave's property constants put **ball-rail restitution at 0.6–0.9** (see §2.2); jaw facings are *harder* rubber than cushions (WPA §9), so jaw restitution should sit at the top of the cushion band, ≈ 0.75–0.9, which is what makes fast rattles violent.
- Speed anchors: typical shot speeds 0.5–4 m/s, break 9–13 m/s (Dr. Dave, *typical speed* resource). Practically: **Lip Hang ≲ 0.3 m/s at the lip**; clean capture in the mid band; **rattle/Spit-Out risk grows sharply above ≈ 2.5–3 m/s** at the pocket with off-center entry — consistent with the TDF observation that deep shelves + steep facings punish pace.

---

## 2. Table Condition Ranges

### 2.1 Cloth friction (sliding / rolling / spin)

Primary source: **Dr. Dave, Pool Physics Property Constants**.
<https://drdavepoolinfo.com/faq/physics/physical-properties>

| Constant | Range | Typical |
|---|---|---|
| Ball–cloth **sliding** friction `muSlide` | 0.15 – 0.40 | **0.20** |
| Ball–cloth **rolling resistance** `muRoll` | 0.005 – 0.015 | ≈ 0.010 |
| Ball–cloth **spin deceleration** | 5 – 15 rad/s² | — |
| Ball–ball friction `muBallBall` | 0.03 – 0.08 | ≈ 0.05 |
| Ball–ball restitution `eBall` | 0.92 – 0.98 | ≈ 0.95 |
| Cue-tip–ball friction | ≈ 0.6 | 0.6 |

Cloth mapping (Dr. Dave *Cloth Effects* + Simonis product data):
<https://drdavepoolinfo.com/faq/table/cloth-effects> · <https://www.simoniscloth.com/product/simonis-860> · <https://www.simoniscloth.com/color-styles>

- **Tournament worsted** (Simonis 860, 90/10 wool/nylon, nap-free; Simonis 760 70/30 slightly faster; Strachan 6811 for snooker): `muSlide ≈ 0.15–0.20`, `muRoll ≈ 0.005–0.010` — "slick & fast": draw comes easily, balls roll far, swerve late.
- **Club napped / slower cloth** (older, dirty, humid, directional nap): `muSlide ≈ 0.25–0.40`, `muRoll ≈ 0.012–0.015` — "sticky & slow"; spin bites cushions harder, swerve earlier, pockets play effectively tighter because rail rebounds are shorter (TDF note: cloth age tightens pockets).
- Snooker nap adds a directional component — LeaffishPool's `napBias ≈ 0.0012` is the right mechanism (drift up/down table); keep it snooker-only.

### 2.2 Cushion restitution `eCushion`

Primary sources: Dr. Dave property constants (**ball-rail e: 0.6 – 0.9**); WPA §8 cushion-speed acceptance test (center-ball firm stroke from head spot through foot spot must travel **4 – 4.5 table lengths** without jumping); **Mathavan, Jackson & Parkin (2010)**, *A theoretical analysis of billiard ball dynamics under cushion impacts*, Proc. IMechE Part C — the reference analytic cushion model (normal/tangential compliance + hysteretic damping; rebound speed & angle depend on incidence speed, spin, and cushion stiffness, not a single fixed e).
<https://drdavepoolinfo.com/faq/physics/physical-properties> · <https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf> · <https://drdavepoolinfo.com/physics_articles/Mathavan_IMechE_2010.pdf> · <https://journals.sagepub.com/doi/abs/10.1243/09544062JMES1964> · <https://repository.lboro.ac.uk/articles/journal_contribution/A_theoretical_analysis_of_billiard_ball_dynamics_under_cushion_impacts/9561458>

Recommended sim bands:
- Lively tournament rails (Artemis/K-66 profile, new rubber): `eCushion ≈ 0.80–0.90`.
- Standard club: `eCushion ≈ 0.70–0.80`.
- Old/dead rubber: `eCushion ≈ 0.60–0.70`.
- Jaw facings: top of band (≈ 0.85–0.9) since facings are harder rubber than cushions (WPA §9).
- Ball–slate (vertical bounce on jump impacts): `e ≈ 0.5–0.7` (Dr. Dave constants, "ball-table COR").

### 2.3 Pocket mouth: tight pro vs standard

Use TDF anchors (§1.4): WPA spec band is corner 114.3–117.5 mm / side 127.0–130.2 mm; pro-tight shimmed corners go down toward **98–105 mm** (PSF 1.20–1.31); bar/club tables run **121–133 mm** (PSF 0.85–0.95). Snooker and Chinese 8-Ball stay in the **85–90 mm** rounded-jaw band by template/tradition.

---

## 3. Cue Kit Physics

### 3.1 Mass, tip, restitution

Sources: WPA §17 cue limits (length ≥ 40″, weight ≤ 25 oz / 708.75 g, tip ≤ 14 mm, leather/fibrous tip); Dr. Dave *Cue Efficiency* & property constants; Dr. Dave *Jump Cue* & *Break Cue Advice*; BD Oct 2015 tip-COR article.
<https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf> · <https://drdavepoolinfo.com/faq/cue-tip/efficiency/> · <https://drdavepoolinfo.com/faq/cue/jump/> · <https://drdavepoolinfo.com/faq/break/cue/> · <https://drdavepoolinfo.com/bd_articles/2015/oct15.pdf> · <https://drdavepoolinfo.com/faq/physics/physical-properties>

| Cue | Mass (typical) | Tip | Tip–ball COR `e` | Notes |
|---|---|---|---|---|
| **Play Cue** | 18 – 21 oz (510 – 595 g), 57–58″ | medium-hard leather, 12.5–13 mm | **0.71 – 0.75** | COR measured via cue-drop efficiency tests (Dr. Dave & Jewett) |
| **Break Cue** | 18 – 21 oz, same length | **phenolic** (hard) | **0.81 – 0.87** | ≈ **+17% break energy** vs medium leather (TP A.30); stiffer shaft |
| **Jump Cue** | lighter, ≈ 9 – 12 oz (≈ 255 – 340 g), shorter (≈ 40–48″) | phenolic / hard hybrid | 0.81 – 0.87 | short+light+stiff → faster cue speed, shorter tip contact time so CB separates before interacting with slate |

TP A.30: <https://drdavepoolinfo.com/technical_proofs/new/TP_A-30.pdf> (cue weight × speed × tip COR → CB speed/spin). WPA legality floor/ceiling applies to all three.

### 3.2 Squirt (cue-ball deflection): standard maple vs LD

Sources: Dr. Dave *Low-Squirt (LD) shafts*, *Squirt Part II: experimental results* (BD Sep 2007), *Squirt/Swerve/Throw effects*, TP A.31 *The physics of squirt*.
<https://drdavepoolinfo.com/faq/cue/low-squirt/> · <https://drdavepoolinfo.com/bd_articles/2007/sept07.pdf> · <https://drdavepoolinfo.com/faq/sidespin/aim/effects> · <https://drdavepoolinfo.com/technical_proofs/new/TP_A-31.pdf>

Measured squirt angles at near-maximum tip offset:

| Shaft | Squirt angle | Relative |
|---|---|---|
| Standard maple (typical regular-squirt) | **≈ 2.5°** | 1.00 |
| Low-deflection (LD: Predator 314/Z, carbon, radial laminate) | **≈ 1.8°** | ≈ 0.72 (≈ 30% less) |

Physics anchors for the sim:
- Squirt scales with **tip offset** and with shaft **endmass** (LD = low endmass); it is **speed-independent** (squerve = squirt+swerve is not).
- Effective tip-offset change LD vs non-LD for equal spin is only 2–3% (TP B.7) — LD changes *aim compensation*, not max spin.
- Swerve rises with **cue elevation** and sidespin, occurs only while CB slides, earlier on sticky cloth, later on slick — this is why elevation (LeaffishPool `2°..78°`) must couple into the squirt/swerve net deflection.

### 3.3 Double-Hit detection & avoidance (geometric criterion)

Primary sources: **WPA World Standardized Rules, rule 3.7 *Double Hit / Frozen Balls***; Dr. Dave *Detecting and Avoiding Double-Hit Fouls* (with HSV evidence) and *Frozen-Ball Fouls*.
<https://wpapool.com/rules/> · <https://drdavepoolinfo.com/faq/foul/double-hit/> · <https://drdavepoolinfo.com/faq/foul/frozen/> · HSV A.110–A.115 <https://drdavepoolinfo.com/high-speed-video/>

Rule 3.7 text (quoting Dr. Dave's reproduction of the WPA rule): if the cue tip is still on the CB when the CB contacts a close-but-not-touching object ball → foul. If CB and OB are **frozen (declared touching)**, shooting toward/partly into that ball is **legal**. A barely-grazed very close OB is *assumed legal*.

Implementable geometric/timing criteria (from Dr. Dave's HSV analysis):

1. **Gap test**: measure CB–OB surface gap `g` at address. `g = 0` (declared frozen) → stroke into the OB is legal. `g > 0` small (≲ one chalk width, ~1–2 mm) → high-risk zone.
2. **Timing test**: foul if tip contact duration `t_contact` (≈ 0.5–1.5 ms; shorter for phenolic) exceeds CB time-of-flight across the gap, `g / v_cb`. Equivalent sim rule: if `v_cb · t_tip > g`, tip is still on the CB at ball-ball contact → **double-hit foul**. Slow strokes on sub-mm gaps are nearly always fouls.
3. **Behavioral evidence test** (for referee/AI adjudication): after contact, if the CB moves **forward of the tangent line** instead of drawing back or dying along the tangent, secondary contact occurred (VanBoening/Efren HSV examples). This is the practical detector: `sign(post-impact CB velocity along aim line) > 0` with a draw stroke implies a foul.
4. **Elevation avoidance**: elevating the cue (with speed) lets the CB hop/die forward legitimately and lets the tip clear; Dr. Dave's HSV A.110–A.115 shows cue elevation + faster stroke is the reliable *legal* escape for chalk-width gaps, along with angled hits, inside/outside spin choice, short bridge, knuckle/grip-stop, jump-cue light-grip, and fouetté techniques.

LeaffishPool can adjudicate deterministically: compute `g` at strike, use `t_tip ≈ 1 ms` (leather) / `0.6 ms` (phenolic), and flag foul when `v_cb·t_tip > g` **unless** the pair was declared frozen. For the "barely grazed" legal exception, suppress the foul when the cut angle at contact is within ~3–5° of the tangent (fine edge, per rule 3.7's graze clause).

---

## 4. Comparison vs current LeaffishPool constants

From `src/physics/tableSpecs.ts`:

| Constant | chinese8 | nineBall | snooker | Primary-source band | Verdict |
|---|---|---|---|---|---|
| Corner mouth (mm) | 86 | 114 | 85 | WPA 114.3–117.5; snooker/CBSA ≈ 85–90 | ✅ all in band |
| Side mouth (mm) | 90 | 127 | 88 | WPA 127.0–130.2; CBSA ≈ 88–92 | ✅ |
| Jaw profile | rounded R42 | beveled 142°/104° fillet 12 | rounded R50 | WPA 142°/104° ±1°; snooker/CBSA rounded template | ✅ matches spec structure |
| `muSlide` | 0.20 | 0.19 | 0.21 | 0.15–0.40 (typ 0.20) | ✅ tournament worsted values |
| `muRoll` | 0.0110 | 0.0095 | 0.0125 | 0.005–0.015 | ✅ mid-band |
| `muSpin` | 0.042 | 0.038 | 0.048 | spin decel 5–15 rad/s² → equivalent μ ≈ 0.02–0.06 | ✅ plausible |
| `muBallBall` | 0.055 | 0.050 | 0.058 | 0.03–0.08 | ✅ |
| `eBall` | 0.94 | 0.95 | 0.93 | 0.92–0.98 | ✅ |
| `eCushion` | 0.80 | 0.84 | 0.78 | 0.6–0.9 (lively 0.8–0.9) | ✅ tournament-lively |
| Ball dia (mm) | 57.15 | 57.15 | 52.5 | WPA 57.15±0.127; WPBSA 52.5±0.05 | ✅ |
| Ball mass (g) | 167 | 167 | 142 | WPA 156–170; WPBSA set ±3 g | ✅ |

**Gaps to feed WF-03..WF-10:**
1. No shelf-depth, vertical back-draft (12–15°), or liner geometry in `TableSpec` — needed for Lip Hang / Spit-Out (WF-03). Add `shelfDepthCorner 25–57 mm`, `shelfDepthSide 0–9.5 mm`, `verticalFacingAngle 12–15°`, jaw restitution ≈ 0.85–0.9.
2. No Table Condition preset scaling — use TDF (§1.4) to scale mouth/shelf and cloth bands (§2.1) for Club vs Pro Sim (WF-04).
3. No Cue Kit model — add per-cue mass/tip-COR/squirt-angle (§3.1–3.2) and the Double-Hit `v·t_tip > gap` adjudicator (§3.3) (WF-07 / WF-04).
