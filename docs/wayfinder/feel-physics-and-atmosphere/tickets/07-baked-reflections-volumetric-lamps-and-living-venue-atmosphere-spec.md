---
id: baked-reflections-volumetric-lamps-and-living-venues-spec
title: Scene-Baked Reflections, Volumetric Lamps & Living Venue Atmosphere Spec
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:prototype
blocked_by:
  - ./02-stroke-acoustics-and-living-venues-benchmarks.md (Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks)
---

## Question

Using the WebGL2 probe and shader benchmarks from [Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks](./02-stroke-acoustics-and-living-venues-benchmarks.md), how should `LoungeScene.ts` and `ProceduralTextures.ts` transform the five static 3D **Venues** into tactile, living billiard rooms within our zero-external-asset, zero-heavy-post-pass budget?

Build an interactive 3D visual prototype across all five Venues to inspect and lock:
1. **One-Shot Scene-Baked Cubemap/PMREM & Table Pool-of-Light Contrast**: Capturing an actual offscreen `CubeCamera` → `PMREMGenerator` environment probe from each built 3D room at table center on venue switch (replacing the flat painted 2D gradient so glossy clearcoat balls and brass hardware reflect real overhead lamps, neon signs, shoji screens, and skyline windows), paired with stronger overhead pool-lamp bed falloff/vignette (`>= 10:1` focal feel without washing out dark rails), soft Fresnel volumetric light-haze cones, and smooth opacity fade instead of the hard `y < 1.28 m` overhead fixture pop-off.
2. **Tactile Table Materials & Match-Accumulated Cloth Burnish**: Procedural wood-grain normal maps and per-rail UV variation on cabinet rails, stitched/pebbled leather normal/roughness maps on pocket hoods and liners, brushed metal micro-grain on hardware, and an incremental offscreen canvas **Cloth Burnish** layer that accumulates subtle chalk specks, high-speed break tracks, and cue-tip skid streaks at real impact coordinates over a match.
3. **Living Room Presence & Authentic Billiard Hall Micro-Props**: GPU-light instanced/shader dust and chalk motes drifting through the overhead light cone, subtle per-venue ambient motion (retro neon hum/flicker, skyline distant window/beacon twinkle, Crucible LED scoreboard live match-score sync, timber shoji/foliage breeze, parlor sconce warmth), and grounded billiard-room props (wall triangle/diamond racks, rest/spider hooks under the rail apron, rail chalk wear, seating/table shadows).

## Resolution

Validated 3-variant live 3D atmosphere prototype (**Variant B: Crisp Living Club** selected over Static A and Smoky Noir C) archived on throwaway branch [`prototype/living-venue-atmosphere`](https://github.com/darlingtld/virtual_pool_lite/tree/prototype/living-venue-atmosphere) (`prototype-living-venues.html` + `src/render/PROTOTYPE-living-venues.ts`).

### Locked Specification

1. **Persistent `PMREMGenerator` + `(venueId, feltTheme)` Cached `128x128` Scene Probes (`LoungeScene.ts`)**
   - **Critical Performance Fix**: instantiating `new THREE.PMREMGenerator(renderer)` per venue switch triggers `1.2–2.2 s` shader compilation stalls; `LoungeScene` must own **one persistent `PMREMGenerator`** (`compileCubemapShader()` once at startup, disposed only on full destroy).
   - **One-Shot Scene Capture (`40–94 ms` cold, `0 ms` cached)**: cache baked PMREM render targets by `${venueId}:${feltTheme}`:
     - Render one warm-up pass if needed, temporarily set `ballsRoot.visible = false`, volumetric cones/motes `visible = false`, `lampFixtureRoot.visible = true` (at full opacity), and `renderer.shadowMap.autoUpdate = false`.
     - Capture `WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter })` via `CubeCamera(0.08, 32)` at `(0, 0.065, 0)`, convert via `sharedPmrem.fromCubemap(cubeRT.texture)`, and immediately `cubeRT.dispose()`.
     - Glossy clearcoat balls and hardware reflect real overhead shade geometry, neon signs, shoji screens, skyline windows, and the active cloth's color bounce at **zero per-frame GPU cost**.

2. **Pool-of-Light Bed Vignette, Fresnel Volumetric Cones & Smooth Overhead Fixture Fade**
   - **24% Focal Bed Falloff**: strengthen `lampFalloff` inside `createExactCushionAoMap` (`ProceduralTextures.ts`) from `4.5%` to **`24%` (`0.24`)** along an oval 3-lamp center profile (`r^2 = nx^2 * 0.42 + nz^2 * 0.88`), preserving crisp pocket readability while giving the slate an unmistakable tournament pool-of-light vignette.
   - **Fresnel + Distance-Faded Volumetric Cones (`uOpacity = 0.095`)**: attach open-ended additive cones beneath the 3-shade / linear LED / Crucible gantry fixtures using a custom `ShaderMaterial` multiplying `pow(|dot(N, V)|, 1.85)` (grazing-edge fade), `pow(vUv.y, 1.35) * smoothstep(0.0, 0.16, 1.0 - vUv.y)` (soft ends), and `smoothstep(0.42, 1.28, camDist)` (zero clipping as the camera glides near the lamp).
   - **Smooth Camera-Height Lamp Fade (`1.18 m -> 1.58 m`)**: replace the hard binary toggle `lampFixtureRoot.visible = camera.position.y < 1.28` in `LoungeScene.render()` with smooth material opacity interpolation `fade = clamp(1 - (camY - 1.18) / 0.40, 0, 1)` (`visible = fade > 0.01`).

3. **Tactile French-Polished Wood, Pebbled Leather & Brushed Hardware Normals + Match Cloth Burnish**
   - **Procedural Sobel Normal Maps** (cached once in `ProceduralTextures.ts`):
     - *Cabinet Wood (`normalScale = 0.065`)*: smooth continuous cathedral-wave + fine micro-pore normal map (`256x256`) so beveled clearcoat rails keep a silky furniture-grade reflection rather than harsh plastic or rough bark.
     - *Pocket Hoods & Baskets (`normalScale = 0.42`)*: cellular full-grain pebbled saddle-leather normal map (`256x256`).
     - *Brass / Steel Hardware (`normalScale = 0.11`)*: directional brushed-metal micro-grain normal map (`128x128`).
   - **Throttled Incremental `Cloth Burnish` (`1024x512` `bedPatinaMap`)**:
     - Record strike origin `(x, z)` (when `chalkLevel > 0`) and high-slip initial skid segments (`v_c > 1.5 m/s`) during a shot; upload **at most once per shot on `finishShotSimulation`** (`patinaTex.needsUpdate = true`) by stamping subtle `rgba(236, 246, 248, 0.06–0.14)` tapered phenolic skid streaks and `rgba(110, 182, 238, 0.05–0.10)` chalk specks onto `bedPatinaMap`.

4. **128-Mote GPU Dust Shader, Mode-Matched Table Props & 5-Venue Signature Life**
   - **Single-Draw-Call Lamp Dust Motes (`128` instances)**: `THREE.InstancedMesh` with static identity matrices and per-instance `aSeed (x, y, z, phase)` attribute; vertex shader drives slow upward thermal curl drift (`uTime`) masked strictly inside the overhead spotlight cone (`0` CPU matrix updates per frame).
   - **Mode-Matched Under-Apron Props**: mount two brushed-metal hooks + an ash rest stick with brass spider head along the `+Z` side skirt (recessed cleanly away from side pocket wells) and hang a wooden **15-ball triangle rack** (`chinese8` / `snooker`) or **9-ball diamond rack** (`nineBall`) on a foot-apron (`+X`) brass peg.
   - **Five-Venue Signature Living Details**:
     - `crucible_arena`: live-sync the two `-Z` / `+X` 3D LED broadcast scoreboards (`createScoreboardTexture` updated only on score/turn/break change, zero per-frame canvas redraw) with actual match player names, frame score, and current break points.
     - `brick_pool_hall`: subtle dual-frequency (`1.7 Hz` + occasional `19 Hz` micro-dip) emissive/point-light hum on the `8-BALL CLUB` / `BILLIARDS` neon signs.
     - `skyline_loft`: slow asynchronous aircraft warning red beacon blink (`0.45 Hz`) and faint distant window twinkle on the night skyline.
     - `walnut_parlor`: gentle `±3.5%` warm wall-sconce candle-filament breathing and real-time minute/second hand rotation on a parlor wall clock.
     - `timber_studio`: subtle slow horizontal shadow sway (`0.18 Hz`) of exterior bamboo silhouettes projected onto the translucent washi shoji screens.
