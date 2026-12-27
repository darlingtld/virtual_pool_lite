# Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks (WF-F02)

Primary-source biomechanical, physical-acoustics, and zero-post-pass WebGL2/Web Audio benchmarks for elevating tactile stroke feel, break/friction acoustics, and living billiard hall atmosphere in LeaffishPool (`src/input/CueController.ts`, `src/GameApp.ts`, `src/audio/SoundEngine.ts`, `src/render/LoungeScene.ts`, `src/render/ProceduralTextures.ts`) at 60–120 fps with zero external assets.

---

## 1. Cue Stroke Kinematics, Shaft Vibration & Pointer Filtering

### 1.1 Delivery Timeline, Contact Dwell & Follow-Through

Primary sources: Dr. Dave Alciatore — [Cue Tip Contact Time](https://drdavepoolinfo.com/faq/cue-tip/contact-time/), [Pool Stroke Follow Through](https://drdavepoolinfo.com/faq/stroke/follow-through/), [TP A.9 Accelerometer Measurements](https://drdavepoolinfo.com/technical_proofs/new/TP_A-9.pdf), [TP B.20 Break Peak Forces](https://drdavepoolinfo.com/technical_proofs/new/TP_B-20.pdf); [Jacksonville Project (BD 1999)](https://www.sfbilliards.com/Misc/jax_bd150.pdf); [Kong et al., 2021](https://paahjournal.com/articles/10.5334/paah.111).

| Stroke Phase / Metric | Measured Real-World Band | Physics / Biomechanical Basis |
|---|---|---|
| Backswing pause & transition | **100–350 ms** settle at peak pullback | Accelerometer traces (TP A.9) show zero-crossing pause before final forward acceleration |
| Forward delivery acceleration | Monotonic surge peaking just before CB contact (`2–5 g` firm stroke) | TP A.9 (Andreas Efler 3-cushion traces); negative spike at impact + positive grip rebound |
| Tip–CB contact dwell $\Delta t_{\text{tip}}$ | **1.0–2.0 ms** nominal (**0.8 ms** phenolic fast; **2.0–3.0 ms** soft slow) | HSV A.77–A.81 & Jacksonville Project; player cannot alter shot once contact begins |
| Break contact travel $\Delta x_{\text{tip}}$ | **5.36 mm** at $v_b = 30\text{ mph}$ ($13.4\text{ m/s}$), $F_{\text{peak}} \approx 1282\text{ lbf}$ ($3419\,g$) | TP B.20 triangular impulse: $\Delta x = \frac{v_b}{2}\Delta t_{\text{tip}}$ ($\Delta t_{\text{tip}}=0.8\text{ ms}$) |
| Natural **Follow-Through** travel | **10–22 cm** (`4–8.5 in`) past CB address point | Follow-Through FAQ / BD May 2006; proportional to shot speed; unconstrained deceleration |
| Post-strike stance dwell | **280–650 ms** hold on shot line | Allows visual feedback of shaft ringing + ball launch before camera release |

### 1.2 Shaft Transverse Flexural Vibration

Primary sources: [Dr. Dave Cue Vibration FAQ](https://drdavepoolinfo.com/faq/cue/vibration/), [TP A.9](https://drdavepoolinfo.com/technical_proofs/new/TP_A-9.pdf). Longitudinal compression waves traverse the cue at $c_L = \sqrt{E/\rho}$ ($\approx 4240\text{ m/s}$ in maple, $\approx 6720\text{ m/s}$ in carbon fiber), coupling full cue mass within $\Delta t_{\text{tip}}$. Transverse shear/bending waves travel much slower and ring visibly/tactilely after off-center hits:

$$f_1 = \frac{\beta_1^2}{2\pi L^2}\sqrt{\frac{EI}{\rho A}} = \frac{\beta_1^2}{2\pi L^2}\frac{d_{\text{eff}}}{4}\sqrt{\frac{E}{\rho}}$$

For bridge-to-grip span $L = 0.74\text{ m}$ (pinned-pinned $\beta_1 = \pi$) and effective shaft diameter $d_{\text{eff}} = 13.5\text{–}15\text{ mm}$: hard maple ($E \approx 12.6\text{ GPa}, \rho \approx 700\text{ kg/m}^3$) rings at **$f_1 \approx 41\text{–}46\text{ Hz}$**, carbon-fiber composite ($E \approx 70\text{ GPa}, \rho \approx 1550\text{ kg/m}^3$) at **$\approx 68\text{ Hz}$**, and shorter bridge overhangs ($L \approx 0.25\text{–}0.35\text{ m}$) shift effective tip bending up into **$\approx 70\text{–}90+\text{ Hz}$**, matching the `~45–90 Hz` post-impact lateral ringing in TP A.9.

### 1.3 Low-Latency Pointer Filtering (`1€ Filter` + `getCoalescedEvents()`)

Primary sources: Casiez, Roussel & Vogel, *1€ Filter: A Simple Speed-based Low-pass Filter for Noisy Input in Interactive Systems* ([CHI 2012](https://direction.bordeaux.inria.fr/~roussel/publications/2012-CHI-one-euro-filter.pdf)); [MDN `PointerEvent.getCoalescedEvents()`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents).

Casiez et al. show human pointing tolerance requires total latency **$< 60\text{ ms}$** (leaving **$< 10\text{–}20\text{ ms}$** filter lag after $40\text{–}50\text{ ms}$ system latency) and jitter **$< 1\text{ mm}$** mean-to-peak. The 1€ Filter adapts cutoff $f_c$ linearly with low-pass filtered speed $\hat{\dot{X}}_i$ (derivative smoothed at $d_{\text{cutoff}} = 1\text{ Hz}$):

$$\hat{X}_i = \alpha X_i + (1 - \alpha)\hat{X}_{i-1}, \qquad \alpha = \frac{1}{1 + \tau / T_e}, \qquad \tau = \frac{1}{2\pi f_c}, \qquad f_c = f_{c,\min} + \beta |\hat{\dot{X}}_i|$$

| Input Regime | Cutoff $f_c$ | $\tau$ (phase lag) | $\alpha$ @ $60\text{ Hz}$ | $\alpha$ @ $120\text{ Hz}$ | Effect |
|---|---|---|---|---|---|
| Micro-aim / rest ($|\dot{X}| \to 0$) | **$1.0\text{ Hz}$** ($f_{c,\min}$) | `159.2 ms` | `0.095` | `0.050` | Suppresses tremor/quantization (`SEM = 0.004 mm` in CHI '12) |
| Controlled aim sweep | **$5.0\text{–}15\text{ Hz}$** | `10.6–31.8 ms` | `0.344–0.611` | `0.207–0.440` | Smooth tracking without overshoot |
| Fast stroke forward push | **$35\text{–}60\text{ Hz}$** ($\beta = 0.007\text{–}0.025$) | `2.7–4.5 ms` | `0.786–0.863` | `0.647–0.759` | Near-zero perceptual lag on delivery |

Using `pointermove` + `e.getCoalescedEvents()` captures un-coalesced sub-frame samples from `250–1000 Hz` gaming mice vs `60/120 Hz` trackpads, feeding true per-sample $T_e = \Delta t_i$ into the 1€ integrator so velocity estimation is refresh-rate-invariant.

---

## 2. Friction Acoustics & Polyphonic Break Synthesis

### 2.1 Hertzian Phenolic Clack & Tangential Spin Coloration

Primary sources: [Aramith General Specifications](https://aramith.com/general-specifications/); S. C. Crown, [*Near-elastic Collisions of Phenolic Resin Spheres*](https://arxiv.org/pdf/physics/0402008) (2004). Aramith cast high-density phenolic resin has density **$1.69\text{–}1.87\text{ g/cm}^3$**, hardness **$> 73\text{–}80\text{ HRH}$**, surface rugosity **$R_a = 0.03\text{ }\mu\text{m}$**, and $250\,^\circ\text{C}$ burn resistance. From Hertzian contact mechanics (Crown Eq. 2.2–2.4) with reduced mass $M' = M/2$ and stiffness $k = \frac{8}{15}\frac{E}{1-\gamma^2}\sqrt{\frac{r}{2}}$:

$$\tau = 2.94 \left(\frac{M'^2}{k^2 \, v_n}\right)^{1/5}$$

| Ball Spec ($r$, $M$, $\gamma=0.34$) | Modulus $E$ | Normal Speed $v_n$ | Contact Duration $\tau$ | Pulse Bandwidth ($1/2\tau \dots 1.5/\tau$) |
|---|---|---|---|---|
| Pool ($28.575\text{ mm}$, $170.1\text{ g}$) | $3.80\text{ GPa}$ | $0.5\text{–}8.6\text{ m/s}$ | **301–531 µs** | **0.94–4.99 kHz** (+ shell modes `2.9–10.5 kHz`) |
| Pool ($28.575\text{ mm}$, $170.1\text{ g}$) | $5.84\text{ GPa}$ | $0.5\text{–}8.6\text{ m/s}$ | **253–447 µs** | **1.12–5.92 kHz** (+ shell modes `2.9–10.5 kHz`) |
| Snooker ($26.25\text{ mm}$, $142\text{ g}$) | $5.84\text{ GPa}$ | $0.5\text{–}5.0\text{ m/s}$ | **267–423 µs** | **1.18–5.62 kHz** (slightly brighter shell modes) |

Tangential slip during an oblique/spin impact ends at time $T = \frac{\tau}{\pi}\arccos\!\left(1 - \frac{2(v_y + r\beta_{10})}{7\mu\epsilon v_x}\right)$ (Crown Eq. 3.16), or spans full contact $T = \tau$ when $\frac{v_y + r\beta_{10}}{\mu\epsilon v_x} > \frac{7}{2}$. Frictional work $\psi_f = \int_0^T (V_1(t)-V_2(t))\mu F_x(t)\,dt$ injects high-frequency tangential shear/scrape energy (**$3.0\text{–}9.0\text{ kHz}$** bandpass noise transient proportional to slip ratio) layered onto the normal Hertzian click.

### 2.2 Sliding Cloth Skid ($v_c > 0$) vs. Pure Rolling Slate Rumble

Primary sources: Van den Doel, Kry & Pai, [*FoleyAutomatic*](https://www.cs.mcgill.ca/~kry/pubs/foleyautomatic/foleyautomatic.pdf) (SIGGRAPH 2001); Conan et al., [*A Synthesis Model With Intuitive Control Capabilities for Rolling Sounds*](http://kronland.fr/wp-content/uploads/2015/05/2014_IEEE_Conan_et_al.pdf) (IEEE/ACM TASLP 2014); [Iwan Simonis FAQ](https://iwansimonis.com/faq/).

- **Pure rolling ($v_c = \|\mathbf{v} + \boldsymbol{\omega} \times (-R\hat{\mathbf{y}})\| \approx 0$)**: Conan et al. model the interaction force as a correlated micro-impact series $f(t) = \sum_i A_i\,p(t - t_i)$ with raised-cosine pulses $p(t) = \frac{1}{2}(1 - \cos(2\pi t/D))$ of amplitude-dependent duration $D \propto S^{0.23} A_i^{0.23}$ driven by ARMA(1,1)-whitened $(A_i, \Delta t_i)$ and modulated by ball-asymmetry frequency $f_m \propto v / R$. On worsted wool over slate, this yields warm low-mid slate coupling + cloth whisper (**$160\text{–}750\text{ Hz}$**, LP $< 1\text{ kHz}$).
- **Sliding cloth skid ($v_c > 0$)**: Van den Doel's fractal scraping model scales noise playback speed and filter excitation with contact slip velocity $v_c$ over $1/f^\beta$ surface asperities. Simonis notes break impacts accelerate the CB from $0 \to 40\text{ km/h}$ ($11.1\text{ m/s}$) in $\sim 1\text{ ms}$, generating $>250\,^\circ\text{C}$ friction heat; acoustically, sheared wool nap adds a distinct upper-mid/high **skid hiss ($1.4\text{–}5.5\text{ kHz}$)** whose gain scales with $\min(1, v_c / 3.5)$ and vanishes smoothly as the ball transitions to pure roll.

### 2.3 Pocket Signatures & Break Polyphony Without Voice Cutoff

Primary sources: [Web Audio API 1.1](https://webaudio.github.io/web-audio-api/), [MDN Web Audio Best Practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices).
- **Clean center-pocket leather drop** vs. **jaw rattle**: Clean drops produce 3–4 decelerating damped leather-cup thuds (`140–290 Hz → 60 Hz`, intervals `65–100 ms`) plus 1–2 muted chute clacks (`LP ~3.4 kHz`) if balls occupy the pocket. Tight jaw rattles produce rapid `18–45 ms` alternating `1.1–2.4 kHz` rigid facing knocks with a `1.85 kHz` facing transient.
- **15-ball break cluster polyphony**: Avoid hard `activeVoices >= 16` drop-outs (which silence late rack collisions). Route all impacts through a shared `DynamicsCompressorNode` (`threshold: -10 dB`, `knee: 12`, `ratio: 6:1`, `attack: 0.001 s`, `release: 0.08 s`), schedule `AudioParam` envelopes strictly on `ctx.currentTime`, and replace binary voice gating with **priority-sorted / energy-binned cluster synthesis**: allocate full 4-mode synthesis to the top `8–12` highest-speed impacts per frame and fold remaining simultaneous micro-clicks into 1–2 composite broadband Hertzian crack transients.

---

## 3. Zero-Post-Pass Procedural Living Venues in Three.js

### 3.1 One-Shot `CubeCamera` $\to$ `PMREMGenerator.fromCubemap()` Probes

Primary sources: Three.js [`PMREMGenerator.js`](../../node_modules/three/src/extras/PMREMGenerator.js) (`fromCubemap`, `dispose`), [`CubeCamera.js`](../../node_modules/three/src/cameras/CubeCamera.js), [`WebGLCubeRenderTarget.js`](../../node_modules/three/src/renderers/WebGLCubeRenderTarget.js).
- `PMREMGenerator.fromCubemap(cubemap)` (`PMREMGenerator.js:174`) states the ideal input cube size is **`256 × 256`**, matching its `256 × 256` packed octahedral PMREM output.
- One-shot venue probe recipe (zero per-frame cost): instantiate `new THREE.WebGLCubeRenderTarget(256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })` and `new THREE.CubeCamera(0.1, 30, cubeRT)`; hide dynamic table balls (`ballsGroup.visible = false`), position `cubeCamera` at table center `(0, 0.06, 0)`, call `cubeCamera.update(renderer, scene)`, then generate `pmrem.fromCubemap(cubeRT.texture)` and immediately `cubeRT.dispose()` + `pmrem.dispose()` (disposing previous `envRT` on venue switch).

### 3.2 View-Angle Fresnel & Distance-Faded Volumetric Lamp Cones

To eliminate hard cylinder pop-off when the camera rises near fixture height: use a custom `ShaderMaterial` (`transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide`) with three smooth multiplicative attenuators:
- **Vertical falloff**: $\text{pow}(\text{vUv.y}, 1.4) \cdot \text{smoothstep}(0.0, 0.14, 1.0 - \text{vUv.y})$ (no hard top/bottom rim).
- **View-angle Fresnel**: $\text{pow}(|\text{dot}(\hat{\mathbf{n}}_v, \hat{\mathbf{v}})|, 1.8)$ so grazing cylinder edges vanish seamlessly instead of forming bright streaks.
- **Camera distance fade**: $\text{smoothstep}(0.45, 1.35, \|\mathbf{p}_{\text{cam}} - \mathbf{p}_w\|)$ so close overhead cameras glide through the beam with zero pop.

### 3.3 GPU-Light Dust Motes & Incremental Canvas Cloth Burnish

- **Instanced dust/chalk motes**: `96–180` tiny additive quads via `THREE.InstancedMesh` (or `Points`) confined to the lit table volume (`|x| \le 1.45\text{ m}, y \in [0.05, 1.45]\text{ m}, |z| \le 0.85\text{ m}`), driven by a custom vertex-shader curl/sine drift on `uTime` (`1 draw call`, `0` CPU matrix updates per frame) with vertical cone mask so motes glow only under the table lamp.
- **Incremental `Cloth Burnish` canvas**: Maintain a `1024 × 512` offscreen 2D `CanvasTexture` (`bedPatinaMap`) initialized with subtle wear, then stamp: (a) small `2–5 px` chalk flecks at cue-ball strike projection `(x, z)` when `chalkLevel > 0`, (b) faint white phenolic thermal **burn streaks** (`rgba(235, 245, 248, 0.05–0.11)`) along initial break/power-shot skid segments where $v_c > 1.5\text{ m/s}$ (Aramith $250\,^\circ\text{C}$ / Simonis physics), and (c) subtle brushed break-lane sheen. Upload via throttled `needsUpdate = true` (max once per shot settle) or `renderer.copyTextureToTexture` dirty sub-rect.

### 3.4 Stereo Decorrelated Room Presence & Stochastic Micro-Events

Primary source: Gary S. Kendall, [*The Decorrelation of Audio Signals and Its Impact on Spatial Imagery*](https://ptabdata.blob.core.windows.net/files/2017/IPR2017-01433/v10_Ex.%201010%20-%20Decorrelation1995.pdf) (*Computer Music Journal* 19:4, 1995).
- Feeding a single mono `noiseBuffer` to stereo speakers collapses image width and causes comb coloration when summed or delayed. Kendall proves convolving mono noise with paired **all-pass FIR filters** (unity magnitude $|H(f)|=1$, independent uniform random phase $A, B \in [-\pi, \pi]$ via IFFT) yields inter-channel correlation $r \approx 0$ without timbral coloration, producing diffuse natural room spaciousness and headphone externalization.
- Pair the decorrelated bed (`-32…-42 dBFS`) with sparse Poisson-scheduled procedural micro-events (`0.03–0.15 Hz` rate, `-38…-48 dBFS`, panned `±0.75`): distant wood creak / clock tick (Parlor), HVAC gust swell (Loft), soft audience rustle (Crucible), glassware clink / distant break thud (Pool Hall), subtle shoji/water chime (Studio).

---

## 4. Master Benchmark Summary

| Domain | Parameter | Benchmark Target | Primary Source |
|---|---|---|---|
| **Stroke** | Tip–CB contact dwell $\Delta t_{\text{tip}}$ | `1.0–2.0 ms` (`0.8 ms` phenolic, `2–3 ms` soft) | Dr. Dave / Jacksonville Project |
| **Stroke** | Natural Follow-Through travel | `10–22 cm` (`4–8.5 in`) unconstrained | Dr. Dave Follow-Through FAQ |
| **Stroke** | Shaft 1st bending mode $f_1$ | `41–46 Hz` maple; `68–90 Hz` CF / overhang | Dr. Dave TP A.9 / Euler-Bernoulli |
| **Input** | 1€ Filter tuning & lag cap | $f_{c,\min}=1\text{ Hz}, \beta=0.007\text{–}0.025$; filter lag `< 10–20 ms` | Casiez et al. (CHI 2012) |
| **Acoustics** | Phenolic Hertzian $\tau$ | `253–531 µs` (`1.0–5.9 kHz` pulse + `2.9–10.5 kHz` modes) | Crown (2004) / Aramith |
| **Acoustics** | Sliding skid vs. rolling band | Roll `160–750 Hz`; Skid ($v_c > 0$) `1.4–5.5 kHz` | Conan (2014) / Van den Doel (2001) |
| **Acoustics** | Stereo room decorrelation | $r \approx 0$ all-pass paired IR/noise (`|H|=1`, random phase) | Kendall (CMJ 1995) |
| **WebGL2** | One-shot PMREM probe size | `256 × 256` cubemap $\to$ `PMREMGenerator.fromCubemap` | Three.js `PMREMGenerator.js` |

---

## 5. Gap Analysis vs. Current LeaffishPool Codebase

| Module | Current State | Benchmark Gap & Target Fix |
|---|---|---|
| `src/input/CueController.ts` | Uses `window.mousemove` (`e.movementX/Y` or `clientX/Y`) with raw `80 ms` velocity window (`lines 500–520, 713–747`), raw `computeAimMouseDeltaRad` (`lines 92–107`), and binary `strokeFollowThroughHeld` (`line 547`) | Switch pointer capture to `pointermove` + `e.getCoalescedEvents()`, apply 1€ Filter ($f_{c,\min}=1\text{ Hz}, \beta \approx 0.007\text{–}0.025$) to aim/stroke pos-vel, and drive speed-scaled `10–22 cm` follow-through curve |
| `src/GameApp.ts` | Follow-through animates `pullback: -ft.maxFollowMeters * drive` (`lines 2150–2184`) without shaft transverse oscillation | Add damped `45–90 Hz` transverse tip/shaft flexural oscillation proportional to $|\text{tipX}, \text{tipY}| \times \text{speed}$ during post-impact dwell |
| `src/audio/SoundEngine.ts` | `rollFilter` (`340 Hz` BP) tracks speed only (`lines 343–391`), ignores slip $v_c$; `playBallClack` ignores tangential spin/cut slip (`lines 600–673`); `maxVoices = 16` hard-drops late break impacts (`line 395`); `ambienceStarted` uses single mono `noiseBuffer` (`lines 105–138`) | Add $v_c$-driven cloth skid hiss (`1.4–5.5 kHz`) + tangential slip transient on oblique spin hits; energy-prioritized break cluster bus instead of hard `break` cutoff; Kendall-decorrelated stereo ambience buffer + sparse Poisson venue micro-events |
| `src/render/ProceduralTextures.ts` & `LoungeScene.ts` | `createVenueEnvironment` uses synthetic 2D equirect canvas (`ProceduralTextures.ts:619–748`); Crucible `beamCone` uses flat `MeshBasicMaterial` (`LoungeScene.ts:845–880`); `bedPatinaMap` is static once-baked (`ProceduralTextures.ts:451–499`); zero airborne motes | Replace static equirect with one-shot `256×256` `CubeCamera` $\to$ `PMREMGenerator.fromCubemap()` per venue; upgrade `beamCone` to Fresnel + vertical + camera-distance shader; add `1` draw-call instanced dust motes + live incremental `bedPatinaMap` burnish/chalk stamping |

---

## 6. Primary Source List

1. Dr. Dave Alciatore — [Cue Tip Contact Time](https://drdavepoolinfo.com/faq/cue-tip/contact-time/) · [Follow Through](https://drdavepoolinfo.com/faq/stroke/follow-through/) · [Cue Vibration](https://drdavepoolinfo.com/faq/cue/vibration/) · [TP A.9](https://drdavepoolinfo.com/technical_proofs/new/TP_A-9.pdf) · [TP B.20](https://drdavepoolinfo.com/technical_proofs/new/TP_B-20.pdf) · [Jacksonville Project (BD 1999)](https://www.sfbilliards.com/Misc/jax_bd150.pdf)
2. Kong et al. (2021), *Acquiring Expertise in Precision Sport — Snooker Kinematics* — <https://paahjournal.com/articles/10.5334/paah.111>
3. Casiez, Roussel & Vogel (CHI 2012), *1€ Filter* — <https://direction.bordeaux.inria.fr/~roussel/publications/2012-CHI-one-euro-filter.pdf>
4. MDN [`PointerEvent.getCoalescedEvents()`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents) · [Web Audio Best Practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices) · [W3C Web Audio API 1.1](https://webaudio.github.io/web-audio-api/)
5. Aramith General Specifications — <https://aramith.com/general-specifications/> · Iwan Simonis FAQ — <https://iwansimonis.com/faq/>
6. Crown (2004), *Near-elastic Collisions of Phenolic Resin Spheres* — <https://arxiv.org/pdf/physics/0402008>
7. Van den Doel, Kry & Pai (SIGGRAPH 2001), *FoleyAutomatic* — <https://www.cs.mcgill.ca/~kry/pubs/foleyautomatic/foleyautomatic.pdf>
8. Conan et al. (IEEE/ACM TASLP 2014), *Rolling Sound Synthesis* — <http://kronland.fr/wp-content/uploads/2015/05/2014_IEEE_Conan_et_al.pdf>
9. Kendall (CMJ 1995), *The Decorrelation of Audio Signals* — <https://ptabdata.blob.core.windows.net/files/2017/IPR2017-01433/v10_Ex.%201010%20-%20Decorrelation1995.pdf>
10. Three.js source (`node_modules/three/src/`): [`extras/PMREMGenerator.js`](../../node_modules/three/src/extras/PMREMGenerator.js), [`cameras/CubeCamera.js`](../../node_modules/three/src/cameras/CubeCamera.js), [`renderers/WebGLCubeRenderTarget.js`](../../node_modules/three/src/renderers/WebGLCubeRenderTarget.js)
