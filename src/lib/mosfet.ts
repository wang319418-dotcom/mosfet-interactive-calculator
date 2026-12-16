/**
 * Long-channel MOSFET square-law model.
 *
 * Definitions (NMOS):
 *   Kn = μn·Cox·(W/L)            [A/V²]   — W/L is already included in Kn.
 *   VOV = VGS − VTH               overdrive voltage
 *   Cutoff:     VGS ≤ VTH                 → ID = 0
 *   Linear:     VGS > VTH, 0 ≤ VDS < VOV  → ID = Kn·[VOV·VDS − VDS²/2]
 *   Saturation: VGS > VTH, VDS ≥ VOV      → ID = (Kn/2)·VOV²·(1 + λ·VDS)
 *
 * λ (channel-length modulation) is applied in saturation only, per the
 * project specification. λ = 0 recovers the ideal square-law model.
 *
 * PMOS uses the magnitude convention: VSG = −VGS, VSD = −VDS, |VTP|,
 * Kp = μp·Cox·(W/L). ID is reported as a positive magnitude flowing
 * from source to drain. The same three-region equations apply with
 * (VSG, VSD, |VTP|, Kp) substituted for (VGS, VDS, VTH, Kn).
 */

export type MosfetType = 'NMOS' | 'PMOS';
export type Region = 'cutoff' | 'linear' | 'saturation';

export interface MosfetParams {
  type: MosfetType;
  /** Threshold voltage. NMOS: VTH > 0 typically. PMOS: VTP < 0 (signed). */
  vth: number;
  /** Kn (NMOS) or Kp (PMOS) = μCox(W/L), in A/V². W/L already included. */
  k: number;
  /** Gate-source voltage, signed (PMOS: negative in normal operation). */
  vgs: number;
  /** Drain-source voltage, signed (PMOS: negative in normal operation). */
  vds: number;
  /** Channel-length modulation coefficient λ [V⁻¹], ≥ 0. */
  lambda: number;
}

export interface OperatingPoint {
  region: Region;
  /** Drain current magnitude [A], always ≥ 0. Direction: NMOS into drain, PMOS out of drain (source→drain). */
  id: number;
  /** Overdrive voltage magnitude: NMOS VGS−VTH, PMOS VSG−|VTP|. ≤ 0 in cutoff. */
  vov: number;
  /** Transconductance gm = ∂ID/∂VGS (magnitude) [S]. */
  gm: number;
  /** Small-signal output resistance ro [Ω]; null when not applicable (cutoff/linear or λ=0 → ∞). */
  ro: number | null;
  /** Saturation voltage VDS,sat = VOV (magnitude) [V]; null in cutoff. */
  vdsSat: number | null;
  /** Effective drive voltages actually used (magnitudes). */
  vDrive: number; // VGS for NMOS, VSG for PMOS
  vDrain: number; // VDS for NMOS, VSD for PMOS
  vthMag: number; // VTH for NMOS, |VTP| for PMOS
}

const isFiniteNumber = (x: number) => typeof x === 'number' && Number.isFinite(x);

/** Convert signed terminal voltages to the magnitude convention. */
export function toMagnitudes(p: MosfetParams): { vDrive: number; vDrain: number; vthMag: number } {
  if (p.type === 'NMOS') {
    return { vDrive: p.vgs, vDrain: p.vds, vthMag: p.vth };
  }
  // PMOS: VSG = −VGS, VSD = −VDS, threshold magnitude |VTP|.
  return { vDrive: -p.vgs, vDrain: -p.vds, vthMag: Math.abs(p.vth) };
}

/**
 * Core square-law calculation in the magnitude convention.
 * vDrive = VGS (NMOS) or VSG (PMOS); vDrain = VDS or VSD; vthMag = VTH or |VTP|.
 * Negative vDrain (reverse drain bias) is clamped to cutoff-like ID = 0 for
 * this first-order model — the square-law equations are only defined for
 * vDrain ≥ 0; validation in the UI warns about reverse bias.
 */
export function calculateFromMagnitudes(
  k: number,
  vthMag: number,
  vDrive: number,
  vDrain: number,
  lambda: number,
): Omit<OperatingPoint, 'vDrive' | 'vDrain' | 'vthMag'> {
  const safeK = isFiniteNumber(k) && k > 0 ? k : 0;
  const safeLambda = isFiniteNumber(lambda) && lambda > 0 ? lambda : 0;
  const vov = vDrive - vthMag;

  if (!isFiniteNumber(vDrive) || !isFiniteNumber(vDrain) || vov <= 0 || vDrain < 0) {
    return { region: 'cutoff', id: 0, vov, gm: 0, ro: null, vdsSat: null };
  }

  if (vDrain < vov) {
    // Linear / triode. λ intentionally not applied here (see header).
    const id = safeK * (vov * vDrain - (vDrain * vDrain) / 2);
    const gm = safeK * vDrain;
    return { region: 'linear', id: Math.max(id, 0), vov, gm, ro: null, vdsSat: vov };
  }

  // Saturation.
  const idIdeal = (safeK / 2) * vov * vov;
  const id = idIdeal * (1 + safeLambda * vDrain);
  const gm = safeK * vov * (1 + safeLambda * vDrain);
  // ro = 1/(λ·ID_ideal) = (1+λVDS)/(λ·ID). λ=0 → ∞ → null (displayed as ∞).
  const ro = safeLambda > 0 && idIdeal > 0 ? 1 / (safeLambda * idIdeal) : null;
  return { region: 'saturation', id, vov, gm, ro, vdsSat: vov };
}

export function calculateOperatingPoint(p: MosfetParams): OperatingPoint {
  const { vDrive, vDrain, vthMag } = toMagnitudes(p);
  const core = calculateFromMagnitudes(p.k, vthMag, vDrive, vDrain, p.lambda);
  return { ...core, vDrive, vDrain, vthMag };
}

/** ID at a given drive voltage (magnitude convention), other params fixed. */
export function drainCurrentAtDrive(
  k: number,
  vthMag: number,
  vDrive: number,
  vDrain: number,
  lambda: number,
): number {
  return calculateFromMagnitudes(k, vthMag, vDrive, vDrain, lambda).id;
}

/** ID at a given drain voltage (magnitude convention), other params fixed. */
export function drainCurrentAtDrain(
  k: number,
  vthMag: number,
  vDrive: number,
  vDrain: number,
  lambda: number,
): number {
  return calculateFromMagnitudes(k, vthMag, vDrive, vDrain, lambda).id;
}

export interface ValidationIssue {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export function validateParams(p: MosfetParams & { w: number; l: number }): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const check = (field: string, value: number, label: string) => {
    if (!isFiniteNumber(value)) issues.push({ field, message: `${label} must be a finite number.`, severity: 'error' });
  };
  check('vth', p.vth, 'Threshold voltage');
  check('k', p.k, 'Kn/Kp');
  check('vgs', p.vgs, 'VGS');
  check('vds', p.vds, 'VDS');
  check('lambda', p.lambda, 'λ');
  check('w', p.w, 'W');
  check('l', p.l, 'L');
  if (isFiniteNumber(p.k) && p.k <= 0) issues.push({ field: 'k', message: 'Kn/Kp must be greater than 0.', severity: 'error' });
  if (isFiniteNumber(p.lambda) && p.lambda < 0) issues.push({ field: 'lambda', message: 'λ must be ≥ 0.', severity: 'error' });
  if (isFiniteNumber(p.w) && p.w <= 0) issues.push({ field: 'w', message: 'W must be greater than 0.', severity: 'error' });
  if (isFiniteNumber(p.l) && p.l <= 0) issues.push({ field: 'l', message: 'L must be greater than 0.', severity: 'error' });
  if (p.type === 'NMOS' && isFiniteNumber(p.vth) && p.vth < 0)
    issues.push({ field: 'vth', message: 'NMOS VTH is normally positive (enhancement mode).', severity: 'warning' });
  if (p.type === 'PMOS' && isFiniteNumber(p.vth) && p.vth > 0)
    issues.push({ field: 'vth', message: 'PMOS VTP is normally negative; the magnitude |VTP| is used.', severity: 'warning' });
  const { vDrain } = toMagnitudes(p);
  if (isFiniteNumber(vDrain) && vDrain < 0)
    issues.push({
      field: 'vds',
      message: p.type === 'NMOS' ? 'VDS < 0 is reverse drain bias; this model returns ID = 0.' : 'VSD < 0 (VDS > 0) is reverse drain bias; this model returns ID = 0.',
      severity: 'warning',
    });
  return issues;
}

/** Sweep helper: inclusive start..stop by step, guarded against bad input. */
export function sweepValues(start: number, stop: number, step: number, maxPoints = 2001): number[] {
  if (![start, stop, step].every(isFiniteNumber) || step <= 0 || stop < start) return [];
  const count = Math.min(Math.floor((stop - start) / step) + 1, maxPoints);
  const values: number[] = [];
  for (let i = 0; i < count; i++) {
    // Round to avoid 0.30000000000000004 artifacts.
    values.push(Math.round((start + i * step) * 1e10) / 1e10);
  }
  if (values.length > 0 && values[values.length - 1] < stop && values.length < maxPoints) {
    values.push(stop);
  }
  return values;
}

/** Format an engineering value with SI prefix. */
export function formatSI(value: number, unit: string, digits = 4): string {
  if (!isFiniteNumber(value)) return '—';
  if (value === 0) return `0 ${unit}`;
  const prefixes: Array<[number, string]> = [
    [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'],
  ];
  const abs = Math.abs(value);
  for (const [factor, prefix] of prefixes) {
    if (abs >= factor) {
      const scaled = value / factor;
      return `${parseFloat(scaled.toPrecision(digits))} ${prefix}${unit}`;
    }
  }
  return `${value.toExponential(2)} ${unit}`;
}

export function formatNumber(value: number, digits = 4): string {
  if (!isFiniteNumber(value)) return '—';
  if (value === 0) return '0';
  return parseFloat(value.toPrecision(digits)).toString();
}
