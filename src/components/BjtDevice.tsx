import { useEffect, useState } from 'react';
import { formatNumber, formatSI } from '../lib/mosfet';
import type { BjtOperatingPoint, BjtRegion, BjtType } from '../lib/bjt';
import { currentIntensity } from '../lib/visual';

/**
 * Animated BJT symbol. Conventional current particles:
 * - IC path C→E (NPN) or E→C (PNP), speed/brightness ∝ log IC
 * - IB path into base (NPN) or out of base (PNP), smaller, ∝ log IB
 * Region colors: cutoff grey, active green, saturation amber.
 * Emitter arrow points out for NPN, in for PNP.
 */

const REGION_COLOR: Record<BjtRegion, string> = {
  cutoff: '#64748b',
  active: '#10b981',
  saturation: '#f59e0b',
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

export default function BjtDevice({ type, op }: { type: BjtType; op: BjtOperatingPoint }) {
  const reducedMotion = usePrefersReducedMotion();
  const isPnp = type === 'PNP';
  const color = REGION_COLOR[op.region];
  const icI = currentIntensity(op.ic);
  const ibI = currentIntensity(op.ib);
  const conducting = op.ic > 0 && op.region !== 'cutoff';

  const icPath = isPnp
    ? 'M 440 292 L 440 252 L 318 198 L 318 122 L 440 68 L 440 40' // E → C
    : 'M 440 40 L 440 68 L 318 122 L 318 198 L 440 252 L 440 292'; // C → E
  const ibPath = isPnp ? 'M 300 160 L 176 160' : 'M 176 160 L 300 160';
  const icCount = conducting ? 3 + Math.round(9 * icI) : 0;
  const ibCount = conducting && op.ib > 0 ? 2 + Math.round(4 * ibI) : 0;

  const particles = (path: string, count: number, radius: number, intensity: number, fill: string, keyPrefix: string) => {
    if (count === 0) return null;
    const dur = 3.2 - 2.3 * intensity;
    if (reducedMotion) {
      return (
        <path d={path} fill="none" stroke={fill} strokeWidth={radius} strokeLinecap="round" strokeDasharray="0.1 26" opacity="0.9" />
      );
    }
    return Array.from({ length: count }, (_, i) => (
      <circle key={`${keyPrefix}-${i}`} r={radius} fill={fill} opacity={0.55 + 0.45 * intensity} filter="url(#bjt-glow)">
        <animateMotion dur={`${dur.toFixed(2)}s`} begin={`${(-dur * (i / count)).toFixed(2)}s`} repeatCount="indefinite" path={path} />
      </circle>
    ));
  };

  return (
    <svg
      viewBox="0 0 660 330"
      className="mx-auto w-full max-w-2xl"
      role="img"
      aria-label={`${type} transistor symbol, ${op.region} region, collector current ${formatSI(op.ic, 'A')}`}
    >
      <defs>
        <filter id="bjt-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <marker id="bjt-emitter-arrow" markerWidth="9" markerHeight="9" refX="4.5" refY="4.5" orient="auto">
          <path d="M0,0 L9,4.5 L0,9 Z" fill={color} />
        </marker>
      </defs>

      {/* Device circle */}
      <circle cx="330" cy="160" r="118" className="fill-slate-50 stroke-slate-300 dark:fill-slate-800/50 dark:stroke-slate-700" strokeWidth="2" />

      {/* Wires */}
      <g className="stroke-slate-400 dark:stroke-slate-500" strokeWidth="3" strokeLinecap="round">
        <line x1="176" y1="160" x2="300" y2="160" />
        <line x1="440" y1="40" x2="440" y2="68" />
        <line x1="440" y1="252" x2="440" y2="292" />
      </g>
      {/* Collector / emitter slanted leads */}
      <line x1="308" y1="118" x2="440" y2="68" stroke={conducting ? color : '#94a3b8'} strokeWidth={2.5 + 3.5 * icI} strokeLinecap="round" opacity={conducting ? 0.45 + 0.55 * icI : 0.8} />
      <line
        x1="308"
        y1="202"
        x2="440"
        y2="252"
        stroke={conducting ? color : '#94a3b8'}
        strokeWidth={2.5 + 3.5 * icI}
        strokeLinecap="round"
        opacity={conducting ? 0.45 + 0.55 * icI : 0.8}
        markerMid="url(#bjt-emitter-arrow)"
      />
      {/* Emitter arrow head placed along the lead (direction by type) */}
      <g transform={isPnp ? 'translate(356 224) rotate(180)' : 'translate(392 234)'} fill={color}>
        <path d="M0,0 L-16,-7 L-16,7 Z" transform={isPnp ? '' : 'rotate(21)'} />
      </g>

      {/* Base bar */}
      <rect x="296" y="92" width="12" height="136" rx="4" fill={conducting ? color : '#64748b'} opacity={conducting ? 0.55 + 0.45 * ibI : 0.85} />

      {/* Current particles */}
      {particles(icPath, icCount, 2.6 + 3 * icI, icI, color, 'ic')}
      {particles(ibPath, ibCount, 2 + 1.8 * ibI, ibI, '#38bdf8', 'ib')}

      {/* Terminals */}
      {[
        { x: 163, y: 160, label: 'B', sub: 'Base', anchor: 'middle' as const },
        { x: 440, y: 40, label: 'C', sub: 'Collector', anchor: 'middle' as const },
        { x: 440, y: 292, label: 'E', sub: 'Emitter', anchor: 'middle' as const },
      ].map(({ x, y, label, sub }) => (
        <g key={label}>
          <circle cx={x} cy={y} r="13" className="fill-white stroke-slate-400 dark:fill-slate-900 dark:stroke-slate-500" strokeWidth="2.5" />
          <text x={x} y={y + 5} textAnchor="middle" className="fill-slate-700 text-[14px] font-bold dark:fill-slate-200">
            {label}
          </text>
          <text x={x} y={label === 'E' ? y + 30 : y - 20} textAnchor="middle" className="fill-slate-500 text-[12px] font-medium dark:fill-slate-400">
            {sub}
          </text>
        </g>
      ))}

      {/* Labels */}
      <text x="238" y="140" textAnchor="middle" className="fill-sky-600 font-mono text-[13px] dark:fill-sky-400">
        IB = {formatSI(op.ib, 'A')}
      </text>
      <text x="470" y="120" className="font-mono text-[13px]" fill={conducting ? color : '#94a3b8'}>
        IC = {formatSI(op.ic, 'A')}
      </text>
      <text x="470" y="222" className="fill-slate-600 font-mono text-[13px] dark:fill-slate-300">
        IE = {formatSI(op.ie, 'A')}
      </text>
      <text x="120" y="196" textAnchor="middle" className="fill-slate-600 font-mono text-[12px] dark:fill-slate-300">
        {isPnp ? 'VEB' : 'VBE'} = {formatNumber(op.vbeMag)} V
      </text>
      <text x="330" y="306" textAnchor="middle" fontSize="16" fontWeight="700" fill={conducting ? color : '#94a3b8'}>
        {conducting
          ? `${op.region === 'saturation' ? 'Saturation' : 'Active'} · IC ${isPnp ? 'E → C' : 'C → E'} · ${isPnp ? 'VEC' : 'VCE'} = ${formatNumber(op.vceMag)} V`
          : 'Cutoff — transistor OFF'}
      </text>
    </svg>
  );
}
