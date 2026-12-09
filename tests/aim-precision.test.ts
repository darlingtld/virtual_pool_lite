import { describe, expect, it } from 'vitest';
import { computeAimKeyYawRate, computeAimMouseDeltaRad } from '../src/input/CueController';

describe('Aiming Precision Curves (Mouse & Keyboard)', () => {
  it('delivers sub-millimeter precision on slow mouse nudges while ramping smoothly on fast sweeps', () => {
    // 1 px nudge at 2m distance should move < 0.15 mm (< 0.000075 rad)
    const micro = computeAimMouseDeltaRad(1, 1.0, 'normal');
    expect(micro).toBeGreaterThan(0);
    expect(micro).toBeLessThan(0.000075);

    // 8 px gentle adjustment should stay fine (< 0.035 deg = 0.00061 rad -> ~1.2mm at 2m)
    const gentle = computeAimMouseDeltaRad(8, 1.0, 'normal');
    expect(gentle).toBeLessThan(0.00061);

    // Shift fine modifier cuts mouse speed to microscopic 12%
    const shiftMicro = computeAimMouseDeltaRad(10, 1.0, 'fine');
    expect(shiftMicro).toBeCloseTo(computeAimMouseDeltaRad(10, 1.0, 'normal') * 0.12, 8);

    // Fast wrist sweep (40 px) ramps well above linear base so turning across table stays responsive
    const fastSweep = computeAimMouseDeltaRad(40, 1.0, 'normal');
    expect(fastSweep).toBeGreaterThan(micro * 40 * 3);
  });

  it('starts keyboard A/D/Arrow taps finely and ramps smoothly only on sustained hold', () => {
    const tapRate = computeAimKeyYawRate(0.05, 1.0, 'normal');
    // 100ms tap moves < 0.005 rad (< 0.29 deg, ~10mm max vs previous 36mm!)
    expect(tapRate * 0.1).toBeLessThan(0.005);

    const midHoldRate = computeAimKeyYawRate(0.7, 1.0, 'normal');
    const fullHoldRate = computeAimKeyYawRate(1.5, 1.0, 'normal');
    expect(midHoldRate).toBeGreaterThan(tapRate);
    expect(fullHoldRate).toBeGreaterThan(midHoldRate);

    // Shift sniper precision: < 0.0005 rad per 100ms (~1mm at 2m)
    const fineRate = computeAimKeyYawRate(1.0, 1.0, 'fine');
    expect(fineRate * 0.1).toBeLessThan(0.0005);
  });
});
