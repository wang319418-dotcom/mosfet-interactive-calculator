/**
 * BJT first-order model (educational, not Ebers–Moll/SPICE).
 *
 * Magnitude convention: NPN uses VBE/VCE, PNP uses VEB/VEC; currents
 * IB/IC/IE are positive magnitudes (NPN: into B and C, out of E;
 * PNP: out of B and C, into E). Signed terminal voltages are accepted
 * in the UI and converted here.
 *
 * Active region:   IC = β·IB·(1 + VCE/VA)        (Early effect; VA ≤ 0 → no Early effect)
 *                  IC = IS·(exp(VBE/VT) − 1)·(1 + VCE/VA)   when driven by VBE
 * Saturation:      VCE < VCE,sat (≈0.2 V) → IC falls below β·IB,
 *                  modeled linearly: IC = β·IB·(VCE/VCE,sat)
 * Cutoff:          IB ≤ 0 (or VBE ≤ 0) → IC = 0
 * Small signal:    gm = IC/VT, ro = VA/IC, rπ = β/gm, VT = kT/q
 */

export type BjtType = 'NPN' | 'PNP';
export type BjtRegion = 'cutoff' | 'active' | 'saturation';
export type BjtDriveMode = 'IB' | 'VBE';

export const VCE_SAT = 0.2; // V, approximate saturation voltage used by this model
const K_BOLTZMANN = 1.380649e-23;
const Q_ELECTRON = 1.602176634e-19;

export function thermalVoltage(tempK: number): number {
  const t = Number.isFinite(tempK) && tempK > 0 ? tempK : 300;
  return (K_BOLTZMANN * t) / Q_ELECTRON; // ≈25.85 mV at 300 K
}

export interface BjtParams {
  type: BjtType;
  driveMode: BjtDriveMode;
  /** Base current magnitude [A], used when driveMode = 'IB'. */
  ib: number;
  /** Signed VBE [V] (PNP: negative in normal operation), used when driveMode = 'VBE'. */
  vbe: number;
  beta: number;
  /** Saturation current IS [A]. */
  is: number;
  /** Early voltage VA [V]; ≤ 0 means no Early effect (ro = ∞). */
  va: number;
  /** Signed VCE [V] (PNP: negative in normal operation). */
  vce: number;
  tempK: number;
}

export interface BjtOperatingPoint {
  region: BjtRegion;
  ic: number; // A, magnitude
  ib: number; // A, magnitude (actual base current)
  ie: number; // A, magnitude = IC + IB
  /** β·IB demand before saturation limiting [A]. */
  icDemand: number;
  forcedBeta: number | null; // IC/IB in saturation, else β
  vbeMag: number; // VBE (NPN) or VEB (PNP)
  vceMag: number; // VCE (NPN) or VEC (PNP)
  vt: number;
  gm: number; // S
  ro: number | null; // Ω, null when VA ≤ 0 or cutoff
  rpi: number | null; // Ω
}

const finite = (x: number) => typeof x === 'number' && Number.isFinite(x);

/** Active-region IC demand from base current, before Early/saturation. */
function demandFromIb(beta: number, ib: number): number {
  return finite(beta) && beta > 0 && finite(ib) && ib > 0 ? beta * ib : 0;
}

/** Active-region IC demand from VBE magnitude (exponential law). */
function demandFromVbe(is: number, vbeMag: number, vt: number): number {
  if (!finite(is) || is <= 0 || !finite(vbeMag) || vbeMag <= 0) return 0;
  const exp = Math.exp(Math.min(vbeMag / vt, 100)); // guard overflow
  return is * (exp - 1);
}

/**
 * Collector current magnitude for a given demand (β·IB equivalent),
 * collector voltage magnitude, and Early voltage.
 */
export function collectorCurrent(icDemand: number, vceMag: number, va: number): { ic: number; region: BjtRegion } {
  if (!finite(icDemand) || icDemand <= 0 || !finite(vceMag) || vceMag < 0) {
    return { ic: 0, region: 'cutoff' };
  }
  if (vceMag < VCE_SAT) {
    // Saturation: IC < β·IB, rising roughly linearly with VCE.
    return { ic: icDemand * (vceMag / VCE_SAT), region: 'saturation' };
  }
  const early = finite(va) && va > 0 ? 1 + vceMag / va : 1;
  return { ic: icDemand * early, region: 'active' };
}

export function calculateBjt(p: BjtParams): BjtOperatingPoint {
  const vt = thermalVoltage(p.tempK);
  const vceMag = p.type === 'NPN' ? p.vce : -p.vce;
  const beta = finite(p.beta) && p.beta > 0 ? p.beta : 0;

  let ib: number;
  let vbeMag: number;
  let icDemand: number;
  if (p.driveMode === 'IB') {
    ib = finite(p.ib) && p.ib > 0 ? p.ib : 0;
    icDemand = demandFromIb(beta, ib);
    // Implied VBE from the exponential law: VBE = VT·ln(IC/IS + 1)
    vbeMag = icDemand > 0 && finite(p.is) && p.is > 0 ? vt * Math.log(icDemand / p.is + 1) : 0;
  } else {
    vbeMag = p.type === 'NPN' ? p.vbe : -p.vbe;
    icDemand = demandFromVbe(p.is, vbeMag, vt);
    ib = beta > 0 ? icDemand / beta : 0;
  }

  const { ic, region } = collectorCurrent(icDemand, vceMag, p.va);
  const ie = ic + ib;
  const gm = ic > 0 ? ic / vt : 0;
  const ro = region === 'active' && finite(p.va) && p.va > 0 && ic > 0 ? p.va / ic : null;
  const forcedBeta = ib > 0 ? ic / ib : null;
  const rpi = gm > 0 && forcedBeta !== null ? forcedBeta / gm : null;

  return { region, ic, ib, ie, icDemand, forcedBeta, vbeMag, vceMag, vt, gm, ro, rpi };
}

/** IC at a given VCE magnitude for fixed IB (output curves). */
export function icAtVce(beta: number, ib: number, vceMag: number, va: number): number {
  return collectorCurrent(demandFromIb(beta, ib), vceMag, va).ic;
}

/** IC at a given VBE magnitude for fixed VCE (transfer curve). */
export function icAtVbe(is: number, vbeMag: number, vt: number, vceMag: number, va: number): number {
  return collectorCurrent(demandFromVbe(is, vbeMag, vt), vceMag, va).ic;
}
