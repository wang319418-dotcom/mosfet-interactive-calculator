import { describe, expect, it } from 'vitest';
import { channelStrength, currentIntensity, pinchOffFactor } from './visual';

describe('currentIntensity (log-scale ID → glow)', () => {
  it('cutoff and invalid input are exactly dark', () => {
    expect(currentIntensity(0)).toBe(0);
    expect(currentIntensity(-1e-3)).toBe(0);
    expect(currentIntensity(Number.NaN)).toBe(0);
    expect(currentIntensity(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('maps decades monotonically between 1 nA and 100 mA', () => {
    expect(currentIntensity(1e-9)).toBeCloseTo(0);
    expect(currentIntensity(1e-6)).toBeCloseTo(0.375); // 1 µA still visible
    expect(currentIntensity(1e-3)).toBeCloseTo(0.75); // 1 mA
    expect(currentIntensity(1e-2)).toBeCloseTo(0.875); // 10 mA
    expect(currentIntensity(0.1)).toBeCloseTo(1);
    expect(currentIntensity(1)).toBe(1); // clamped above range
    expect(currentIntensity(1e-12)).toBe(0); // clamped below range
  });
});

describe('channelStrength (VOV → inversion glow)', () => {
  it('no channel at or below threshold', () => {
    expect(channelStrength(0)).toBe(0);
    expect(channelStrength(-0.5)).toBe(0);
    expect(channelStrength(Number.NaN)).toBe(0);
  });

  it('grows with overdrive and saturates near 2.5 V', () => {
    expect(channelStrength(0.625)).toBeCloseTo(0.5);
    expect(channelStrength(2.5)).toBeCloseTo(1);
    expect(channelStrength(5)).toBe(1);
    expect(channelStrength(1.3)).toBeGreaterThan(channelStrength(0.3));
  });
});

describe('pinchOffFactor (channel taper at drain)', () => {
  it('uniform channel outside saturation', () => {
    expect(pinchOffFactor('cutoff', 3, 1)).toBe(0);
    expect(pinchOffFactor('linear', 0.5, 1)).toBe(0);
  });

  it('zero at pinch-off point, full at VDS = 3·VOV', () => {
    expect(pinchOffFactor('saturation', 1, 1)).toBeCloseTo(0);
    expect(pinchOffFactor('saturation', 2, 1)).toBeCloseTo(0.5);
    expect(pinchOffFactor('saturation', 3, 1)).toBeCloseTo(1);
    expect(pinchOffFactor('saturation', 10, 1)).toBe(1);
    expect(pinchOffFactor('saturation', 3, 0)).toBe(0);
  });
});
