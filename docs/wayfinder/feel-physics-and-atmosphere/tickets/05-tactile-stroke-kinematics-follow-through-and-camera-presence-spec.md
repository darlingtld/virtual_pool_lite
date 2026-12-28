---
id: tactile-stroke-follow-through-and-camera-spec
title: Tactile Stroke Kinematics, Follow-Through & Camera Presence Specification
parent: ../map.md
status: closed
assignee: Main
label: wayfinder:prototype
blocked_by:
  - ./02-stroke-acoustics-and-living-venues-benchmarks.md (Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks)
---

## Question

Using the biomechanical and filtering benchmarks from [Stroke Kinematics, Friction Acoustics & Procedural Living Venue Benchmarks](./02-stroke-acoustics-and-living-venues-benchmarks.md), how should cue input kinematics, 3D cue **Follow-Through**, camera presence, and contact micro-feedback behave together so every soft touch, power draw, break smash, and miscue feels physically weighted without disturbing sub-millimeter aiming (`0.000055 rad/px`)?

Build an interactive feel prototype in the live 3D table view to tune and lock:
1. **DPI-Normalized Wrist-Damped Stroke Input**: Pointer-delta normalization across high-DPI mice and trackpads, subtle wrist/bridge inertia during backswing and feathering (keeping VP4 push-pull and charge-bar bindings intact), and exact visual-to-physical frame alignment at `strokePosMeters = 0` so the tip visibly meets the cue ball on impact.
2. **Continuous Follow-Through, Shaft Flex & Smooth Retraction**: Replacing the abrupt `0.28 s` `visible = false` pop-off with physical tip dwell, speed-proportional forward travel, subtle transverse shaft micro-vibration on off-center/power hits, and a graceful withdrawal fade before camera transition, plus visible tip-chalk tinting and a brief 3D chalk dust puff on heavy/off-center strikes.
3. **Zero-Perturbation Camera Presence & Post-Shot Settle Beat**: Visual-only idle stance breathing that never alters physical aim yaw and freezes instantly during `Shift` fine aiming, speed-scaled post-contact (`t > 0`) camera micro-impulse on power strikes and rack breaks, and a natural post-rest settle beat (`~0.35–0.65 s`, skippable on input) so shots breathe before snapping back to `AIMING`.

## Resolution

Validated 3-variant live 3D feel prototype (**Variant B: VP4 Balanced Sim** selected over Legacy A and Broadcast Heavy C) archived on throwaway branch [`prototype/tactile-stroke-feel`](https://github.com/darlingtld/virtual_pool_lite/tree/prototype/tactile-stroke-feel) (`prototype-stroke-feel.html` + `src/render/PROTOTYPE-stroke-feel.ts`).

### Locked Specification

1. **Coalesced 1-Euro Input Filtering, Wrist Damping & Contact-Frame Alignment (`CueController.ts`)**
   - **Sub-Frame Pointer Sampling**: switch DOM pointer tracking to `pointermove` + `e.getCoalescedEvents()` normalized in CSS pixels (`metersPerPx = 0.0022 * (0.72 + sens * 0.28)`), while native macOS `WKWebView` (`__vpNativeMouseDelta`) and Windows Tauri pointer-lock deltas feed the exact same timestamped filter pipeline.
   - **1-Euro Filter (`OneEuroFilter1D`, Casiez et al. CHI 2012)**: filter raw pullback stroke position with `f_c_min = 1.2 Hz`, `beta = 0.018`, `d_cutoff = 1.0 Hz` (`< 4.5 ms` phase lag on fast forward strokes while suppressing slow hand micro-jitter). Keep aiming yaw (`computeAimMouseDeltaRad`) raw and immediate (`0.000055 rad/px` fine band untouched).
   - **Wrist Spring Inertia & Contact Alignment**: visually and kinematically smooth pullback during `AIMING` / `STROKE` with `lambda = 42` (`k = 1 - exp(-42 * dt)`), and trigger `executeStrike` on the exact frame the damped cue tip crosses `0.000 m` into the cue ball (`prevDampedPos > 0 && nextDampedPos <= 0`) so the 3D tip visibly meets the ball at impact. Keep all VP4 push-pull and `charge_bar` keybindings unchanged.

2. **Continuous Follow-Through, Material-Scaled Shaft Flex & Graceful Withdrawal (`CueStickMesh.ts` & `GameApp.ts`)**
   - **3-Stage Follow-Through (`0.62 s` total, replaces `0.28 s` pop-off)**:
     - *Drive (`0 <= u < 0.28`)*: cubic ease-out past the struck ball position to `maxFollowMeters = min(0.22, 0.065 + speed * 0.017)` (`6.5–22 cm` natural **Follow-Through**).
     - *Dwell (`0.28 <= u < 0.56`)*: gentle settle hold (`1.0 -> 0.92 * maxFollowMeters`) while shaft vibration rings out.
     - *Graceful Withdrawal (`0.56 <= u <= 1.0`)*: smooth cubic pullback retraction paired with per-material opacity fade (`alpha = 1 - w^1.5`), resetting `transparent = false, opacity = 1` cleanly once complete.
   - **Material-Scaled Transverse Shaft Vibration**: apply damped lateral tip/shaft deflection `flexDisp = flexAmpM * exp(-decay * t) * sin(2 * pi * freqHz * t)` (`flexYaw = ft.yaw + flexDisp / 0.72`) proportional to `(speed / 6.5) * sign(tipX) * max(0.15, hypot(tipX, tipY))` (`2.6 mm` reference peak on maple):
     - Solid Maple (`classic_maple`, `carom_inlay`): `45 Hz`, `decay = 9.5/s`, `ampScale = 1.0`
     - Snooker Ash (`ash_heritage`, `crucible_pro_ash`): `48 Hz`, `decay = 10.5/s`, `ampScale = 0.92`
     - Laminated Low-Deflection (`pro_ld_maple`): `54 Hz`, `decay = 11.5/s`, `ampScale = 0.78`
     - Carbon Fiber & Stiff Break/Jump (`carbon_pro`, `thunder_break`, `aero_jump`): `68 Hz`, `decay = 14.5/s`, `ampScale = 0.52`
   - **Dynamic 3D Tip Chalk Wear & Soft Billboard Chalk Mist**:
     - Lerp `CueStickMesh` leather tip material color dynamically between chalked blue (`0x3b86d1`) at `chalkLevel = 1.0` and worn raw leather (`spec.tipHex`) as `chalkLevel -> 0` (phenolic tips show subtle chalk dusting).
     - Spawn `28` single-draw-call `THREE.InstancedMesh` camera-facing radial-gradient mist sprites (`64x64` procedural `CanvasTexture`, non-additive alpha fade over `0.42 s`, `0.58 s` on miscue) when strike intensity `(speed / 7.5) * (0.35 + 0.85 * hypot(tipX, tipY)) >= 0.14` or on any miscue.

3. **Zero-Perturbation Camera Presence & Context-Scaled Skippable Settle Beat (`CameraRig.ts` & `GameApp.ts`)**
   - **Visual-Only Stance Breathing (`0.0000°` Aim-Ray Lock)**: during idle `AIMING` (when `!shiftHeld && !isStroking && !isCharging`), apply a pure vertical camera eye offset `±1.1 mm` at `0.23 Hz` (`camera.position.y += 0.0011 * sin(2 * pi * 0.23 * t)`) *after* `CameraRig.update`, never modifying `controller.state.yaw` or `AimAssistOverlay`. Holding `Shift` (sniper fine-aim) or starting a stroke freezes breathing immediately.
   - **Post-Contact (`t > 0`) Camera Micro-Impulse**: strictly after physical cue-ball launch (`t > 0`), apply a damped micro-pitch (`max 0.42°`, `14 Hz`, `exp(-18 * t)`) and subtle FOV kick (`+0.55°`, `exp(-16 * t)`) scaled by `clamp((speed - 1.4) / 7.8, 0, 1)`, plus a secondary rack-smash pulse when a `ball_ball` break impact exceeds `5.5 m/s`.
   - **Context-Scaled Skippable Post-Shot Settle Beat**: when `world.isAtRest()` triggers at the end of `SIMULATING`, hold in a lightweight `SETTLE_HOLD` beat before snapping camera/HUD to the next turn:
     - **Quick Match / Local 2P / Career**: `0.45 s` (`0.60 s` if one or more balls were potted on the shot).
     - **Practice Sandbox & Curated Drills**: `0.25 s` (keeps repetition brisk while avoiding jarring `0 ms` teleports).
     - **Zero-Latency Interrupt**: any mouse button press, keyboard action key, or `U` Undo immediately skips the remaining settle beat and executes the next state transition.
