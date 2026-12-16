/**
 * Pure helpers mapping electrical quantities to visualization intensity.
 *
 * Drain current spans many decades (nA…100 mA), so a linear scale would make
 * small currents invisible. `currentIntensity` uses a log scale between
 * 1 nA (→ 0) and 100 mA (→ 1): e.g. 1 µA ≈ 0.38, 1 mA ≈ 0.75, 10 mA ≈ 0.88.
 * Cutoff (ID = 0) and invalid input map to exactly 0 so the device renders
 * completely dark with no particle flow.
 */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Normalized current intensity in [0, 1] for glow / particle speed & size. */
export function currentIntensity(idAmps: number): number {
  if (!Number.isFinite(idAmps) || idAmps <= 0) return 0;
  const LOG_MIN = -9; // 1 nA
  const LOG_MAX = -1; // 100 mA
  return clamp01((Math.log10(idAmps) - LOG_MIN) / (LOG_MAX - LOG_MIN));
}

/**
 * Normalized inversion-channel strength in [0, 1] from overdrive voltage.
 * Square-root response so the channel appears promptly above threshold and
 * saturates visually around VOV ≈ 2.5 V. VOV ≤ 0 (cutoff) → 0.
 */
export function channelStrength(vov: number): number {
  if (!Number.isFinite(vov) || vov <= 0) return 0;
  return clamp01(Math.sqrt(vov / 2.5));
}

/**
 * How pinched-off the channel is at the drain end, in [0, 1].
 * 0 in cutoff/linear (uniform channel); in saturation it grows with
 * VDS/VOV beyond the pinch-off point, reaching 1 at VDS = 3·VOV.
 */
export function pinchOffFactor(region: 'cutoff' | 'linear' | 'saturation', vDrain: number, vov: number): number {
  if (region !== 'saturation' || !Number.isFinite(vDrain) || !Number.isFinite(vov) || vov <= 0) return 0;
  return clamp01((vDrain / vov - 1) / 2);
}
