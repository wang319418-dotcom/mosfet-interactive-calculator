import { describe, expect, it } from 'vitest';
import {
  calculateOperatingPoint,
  drainCurrentAtDrain,
  drainCurrentAtDrive,
  formatSI,
  sweepValues,
  validateParams,
  type MosfetParams,
} from './mosfet';

const nmos = (over: Partial<MosfetParams> = {}): MosfetParams => ({
  type: 'NMOS',
  vth: 0.7,
  k: 1e-3, // 1 mA/V²
  vgs: 2.0,
  vds: 3.0,
  lambda: 0,
  ...over,
});

describe('NMOS square-law model', () => {
  it('cutoff when VGS < VTH', () => {
    const op = calculateOperatingPoint(nmos({ vgs: 0.5 }));
    expect(op.region).toBe('cutoff');
    expect(op.id).toBe(0);
    expect(op.gm).toBe(0);
    expect(op.ro).toBeNull();
  });

  it('cutoff at the boundary VGS = VTH (VOV = 0)', () => {
    const op = calculateOperatingPoint(nmos({ vgs: 0.7 }));
    expect(op.region).toBe('cutoff');
    expect(op.id).toBe(0);
    expect(op.vov).toBeCloseTo(0);
  });

  it('saturation current: ID = (Kn/2)·VOV²', () => {
    // Kn=1mA/V², VOV=1.3V → ID = 0.5e-3 · 1.69 = 0.845 mA
    const op = calculateOperatingPoint(nmos());
    expect(op.region).toBe('saturation');
    expect(op.vov).toBeCloseTo(1.3);
    expect(op.id).toBeCloseTo(0.845e-3, 12);
    expect(op.gm).toBeCloseTo(1.3e-3, 12); // gm = Kn·VOV
    expect(op.ro).toBeNull(); // λ = 0 → ro = ∞
  });

  it('linear current: ID = Kn[VOV·VDS − VDS²/2]', () => {
    // VOV=1.3, VDS=0.5 → 1e-3·(0.65 − 0.125) = 0.525 mA
    const op = calculateOperatingPoint(nmos({ vds: 0.5 }));
    expect(op.region).toBe('linear');
    expect(op.id).toBeCloseTo(0.525e-3, 12);
    expect(op.gm).toBeCloseTo(0.5e-3, 12); // gm = Kn·VDS
  });

  it('boundary VDS = VOV is saturation and continuous with linear', () => {
    const atBoundary = calculateOperatingPoint(nmos({ vds: 1.3 }));
    expect(atBoundary.region).toBe('saturation');
    expect(atBoundary.id).toBeCloseTo(0.845e-3, 12);
    const justBelow = calculateOperatingPoint(nmos({ vds: 1.3 - 1e-9 }));
    expect(justBelow.region).toBe('linear');
    expect(justBelow.id).toBeCloseTo(atBoundary.id, 9);
  });

  it('VDS = 0 gives ID = 0 in linear region', () => {
    const op = calculateOperatingPoint(nmos({ vds: 0 }));
    expect(op.region).toBe('linear');
    expect(op.id).toBe(0);
  });

  it('channel-length modulation scales saturation current by (1+λVDS)', () => {
    const op = calculateOperatingPoint(nmos({ lambda: 0.02 }));
    expect(op.id).toBeCloseTo(0.845e-3 * (1 + 0.02 * 3), 12);
    expect(op.gm).toBeCloseTo(1.3e-3 * 1.06, 12);
  });

  it('ro = 1/(λ·ID_ideal) in saturation with λ > 0', () => {
    const op = calculateOperatingPoint(nmos({ lambda: 0.02 }));
    expect(op.ro).not.toBeNull();
    expect(op.ro!).toBeCloseTo(1 / (0.02 * 0.845e-3), 6);
    // Equivalent form (1+λVDS)/(λ·ID)
    expect(op.ro!).toBeCloseTo((1 + 0.02 * 3) / (0.02 * op.id), 6);
  });

  it('λ does not affect the linear region (per specification)', () => {
    const withLambda = calculateOperatingPoint(nmos({ vds: 0.5, lambda: 0.1 }));
    const without = calculateOperatingPoint(nmos({ vds: 0.5, lambda: 0 }));
    expect(withLambda.id).toBeCloseTo(without.id, 15);
  });

  it('reverse drain bias returns ID = 0, never negative or NaN', () => {
    const op = calculateOperatingPoint(nmos({ vds: -1 }));
    expect(op.id).toBe(0);
    expect(Number.isFinite(op.id)).toBe(true);
  });

  it('invalid Kn never produces NaN/Infinity', () => {
    for (const k of [0, -1e-3, NaN, Infinity]) {
      const op = calculateOperatingPoint(nmos({ k }));
      expect(Number.isFinite(op.id)).toBe(true);
      expect(op.id).toBe(0);
    }
  });
});

describe('PMOS magnitude convention', () => {
  const pmos = (over: Partial<MosfetParams> = {}): MosfetParams => ({
    type: 'PMOS',
    vth: -0.8, // VTP
    k: 0.5e-3, // Kp = 0.5 mA/V²
    vgs: -2.5, // VSG = 2.5
    vds: -3.0, // VSD = 3.0
    lambda: 0,
    ...over,
  });

  it('saturation: ID = (Kp/2)(VSG−|VTP|)² as positive magnitude', () => {
    const op = calculateOperatingPoint(pmos());
    expect(op.region).toBe('saturation');
    expect(op.vov).toBeCloseTo(1.7);
    expect(op.id).toBeCloseTo(0.25e-3 * 1.7 * 1.7, 12); // 0.7225 mA
    expect(op.vDrive).toBeCloseTo(2.5); // VSG
    expect(op.vDrain).toBeCloseTo(3.0); // VSD
  });

  it('cutoff when VSG ≤ |VTP|', () => {
    expect(calculateOperatingPoint(pmos({ vgs: -0.5 })).region).toBe('cutoff');
    expect(calculateOperatingPoint(pmos({ vgs: -0.8 })).id).toBe(0);
    // Positive VGS on PMOS is definitely off.
    expect(calculateOperatingPoint(pmos({ vgs: 1 })).region).toBe('cutoff');
  });

  it('linear region with VSD < VOV', () => {
    // VOV=1.7, VSD=1.0 → 0.5e-3·(1.7 − 0.5) = 0.6 mA
    const op = calculateOperatingPoint(pmos({ vds: -1.0 }));
    expect(op.region).toBe('linear');
    expect(op.id).toBeCloseTo(0.6e-3, 12);
  });

  it('PMOS with λ: ro and gm consistent', () => {
    const op = calculateOperatingPoint(pmos({ lambda: 0.05 }));
    const idIdeal = 0.25e-3 * 1.7 * 1.7;
    expect(op.id).toBeCloseTo(idIdeal * (1 + 0.05 * 3), 12);
    expect(op.ro!).toBeCloseTo(1 / (0.05 * idIdeal), 6);
    expect(op.gm).toBeCloseTo(0.5e-3 * 1.7 * 1.15, 12);
  });

  it('NMOS/PMOS symmetry: same magnitudes give same ID', () => {
    const n = calculateOperatingPoint(nmos({ vth: 0.8, k: 0.5e-3, vgs: 2.5, vds: 3 }));
    const p = calculateOperatingPoint(pmos());
    expect(p.id).toBeCloseTo(n.id, 15);
    expect(p.region).toBe(n.region);
  });
});

describe('sweeps and helpers', () => {
  it('transfer sweep is zero below VTH and quadratic above (saturation)', () => {
    expect(drainCurrentAtDrive(1e-3, 0.7, 0.5, 3, 0)).toBe(0);
    expect(drainCurrentAtDrive(1e-3, 0.7, 1.7, 3, 0)).toBeCloseTo(0.5e-3, 12);
    expect(drainCurrentAtDrive(1e-3, 0.7, 2.7, 3, 0)).toBeCloseTo(2e-3, 12);
  });

  it('output sweep saturates and flattens when λ = 0', () => {
    const a = drainCurrentAtDrain(1e-3, 0.7, 2.0, 2.0, 0);
    const b = drainCurrentAtDrain(1e-3, 0.7, 2.0, 5.0, 0);
    expect(a).toBeCloseTo(b, 15);
    const withLambda = drainCurrentAtDrain(1e-3, 0.7, 2.0, 5.0, 0.02);
    expect(withLambda).toBeGreaterThan(b);
  });

  it('sweepValues handles steps and bad input', () => {
    expect(sweepValues(0, 1, 0.25)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(sweepValues(0, 1, 0)).toEqual([]);
    expect(sweepValues(1, 0, 0.1)).toEqual([]);
    expect(sweepValues(0, 1, NaN)).toEqual([]);
  });

  it('formatSI uses SI prefixes', () => {
    expect(formatSI(0.845e-3, 'A')).toBe('845 µA');
    expect(formatSI(1.3e-3, 'S')).toBe('1.3 mS');
    expect(formatSI(59171, 'Ω')).toBe('59.17 kΩ');
    expect(formatSI(0, 'A')).toBe('0 A');
  });

  it('unit conversion: 1 mA/V² = 0.001 A/V² gives identical results', () => {
    const inA = calculateOperatingPoint(nmos({ k: 0.001 }));
    const inMA = calculateOperatingPoint(nmos({ k: 1 * 1e-3 }));
    expect(inA.id).toBe(inMA.id);
  });

  it('validation flags bad inputs', () => {
    const issues = validateParams({ ...nmos({ k: -1, lambda: -0.1 }), w: 0, l: 1 });
    const fields = issues.filter((i) => i.severity === 'error').map((i) => i.field);
    expect(fields).toContain('k');
    expect(fields).toContain('lambda');
    expect(fields).toContain('w');
    expect(validateParams({ ...nmos(), w: 10, l: 1 })).toEqual([]);
  });
});
