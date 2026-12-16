import { describe, expect, it } from 'vitest';
import { calculateBjt, icAtVbe, icAtVce, thermalVoltage, VCE_SAT, type BjtParams } from './bjt';

const npn = (over: Partial<BjtParams> = {}): BjtParams => ({
  type: 'NPN',
  driveMode: 'IB',
  ib: 20e-6, // 20 µA
  vbe: 0.75,
  beta: 100,
  is: 1e-14,
  va: 0, // no Early effect unless stated
  vce: 5,
  tempK: 300,
  ...over,
});

describe('BJT model', () => {
  it('VT ≈ 25.85 mV at 300 K', () => {
    expect(thermalVoltage(300)).toBeCloseTo(0.02585, 4);
  });

  it('active region: IC = β·IB, IE = IC + IB', () => {
    const op = calculateBjt(npn());
    expect(op.region).toBe('active');
    expect(op.ic).toBeCloseTo(2e-3); // 100 × 20 µA
    expect(op.ie).toBeCloseTo(2.02e-3);
    expect(op.forcedBeta).toBeCloseTo(100);
  });

  it('Early effect: IC rises with VCE, ro = VA/IC', () => {
    const op = calculateBjt(npn({ va: 100, vce: 5 }));
    expect(op.ic).toBeCloseTo(2e-3 * 1.05);
    expect(op.ro).toBeCloseTo(100 / op.ic);
    expect(icAtVce(100, 20e-6, 10, 100)).toBeGreaterThan(icAtVce(100, 20e-6, 1, 100));
  });

  it('gm = IC/VT and rπ = β/gm', () => {
    const op = calculateBjt(npn());
    expect(op.gm).toBeCloseTo(op.ic / op.vt);
    expect(op.rpi).toBeCloseTo(100 / op.gm);
  });

  it('saturation when VCE < VCE,sat: IC < β·IB, forced β drops', () => {
    const op = calculateBjt(npn({ vce: VCE_SAT / 2 }));
    expect(op.region).toBe('saturation');
    expect(op.ic).toBeLessThan(100 * 20e-6);
    expect(op.ic).toBeCloseTo(1e-3);
    expect(op.forcedBeta).toBeCloseTo(50);
    // Continuity at the boundary
    expect(calculateBjt(npn({ vce: VCE_SAT })).ic).toBeCloseTo(2e-3);
  });

  it('cutoff when IB = 0 or VBE ≤ 0', () => {
    expect(calculateBjt(npn({ ib: 0 })).region).toBe('cutoff');
    expect(calculateBjt(npn({ ib: 0 })).ic).toBe(0);
    const op = calculateBjt(npn({ driveMode: 'VBE', vbe: 0 }));
    expect(op.region).toBe('cutoff');
    expect(op.ic).toBe(0);
    expect(op.gm).toBe(0);
  });

  it('VBE drive follows the exponential law', () => {
    const vt = thermalVoltage(300);
    const vbe = vt * Math.log(2e-3 / 1e-14 + 1); // VBE for IC = 2 mA
    const op = calculateBjt(npn({ driveMode: 'VBE', vbe }));
    expect(op.region).toBe('active');
    expect(op.ic).toBeCloseTo(2e-3, 5);
    expect(op.ib).toBeCloseTo(20e-6, 8);
    // +60 mV ≈ ×10 current
    expect(icAtVbe(1e-14, vbe + 0.06, vt, 5, 0) / op.ic).toBeGreaterThan(9);
  });

  it('PNP symmetry: signed voltages give identical magnitudes', () => {
    const n = calculateBjt(npn({ va: 80 }));
    const p = calculateBjt(npn({ type: 'PNP', vce: -5, va: 80 }));
    expect(p.region).toBe(n.region);
    expect(p.ic).toBeCloseTo(n.ic);
    expect(p.vceMag).toBeCloseTo(5);
    const pVbe = calculateBjt(npn({ type: 'PNP', driveMode: 'VBE', vbe: -0.75, vce: -5 }));
    const nVbe = calculateBjt(npn({ driveMode: 'VBE', vbe: 0.75, vce: 5 }));
    expect(pVbe.ic).toBeCloseTo(nVbe.ic);
    expect(pVbe.vbeMag).toBeCloseTo(0.75);
  });

  it('reverse VCE and invalid input return cutoff, never NaN', () => {
    const op = calculateBjt(npn({ vce: -5 }));
    expect(op.region).toBe('cutoff');
    expect(op.ic).toBe(0);
    expect(Number.isFinite(calculateBjt(npn({ beta: Number.NaN })).ic)).toBe(true);
    expect(Number.isFinite(calculateBjt(npn({ driveMode: 'VBE', vbe: 5 })).ic)).toBe(true);
  });
});
