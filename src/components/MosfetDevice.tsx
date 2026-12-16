import { useEffect, useState } from 'react';
import { formatNumber, formatSI, type MosfetType, type OperatingPoint, type Region } from '../lib/mosfet';
import { channelStrength, currentIntensity, pinchOffFactor } from '../lib/visual';

/**
 * Interactive cross-section visualization of the MOSFET.
 *
 * Visual mapping (all driven live by the operating point):
 * - Channel glow / thickness  ← overdrive VOV (inversion strength)
 * - Channel taper at drain    ← pinch-off in saturation (uniform in linear,
 *                               absent in cutoff)
 * - Particle speed / size / count and wire glow ← ID on a log scale
 *   (1 nA → dark, 100 mA → full), so small currents stay visible but weaker
 * - Particle direction        ← conventional current: NMOS drain → source,
 *                               PMOS source → drain
 * - Color                     ← region (cutoff grey, linear amber,
 *                               saturation green), matching the badges
 */

const REGION_COLOR: Record<Region, string> = {
  cutoff: '#64748b',
  linear: '#f59e0b',
  saturation: '#10b981',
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

export default function MosfetDevice({
  type,
  op,
  vgs,
  vds,
}: {
  type: MosfetType;
  op: OperatingPoint;
  vgs: number;
  vds: number;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const isPmos = type === 'PMOS';
  const color = REGION_COLOR[op.region];
  const intensity = currentIntensity(op.id);
  const strength = channelStrength(op.vov);
  const pinch = pinchOffFactor(op.region, op.vDrain, op.vov);
  const conducting = op.id > 0 && op.region !== 'cutoff';

  // Channel shape: thickness at source end grows with inversion strength;
  // drain end tapers as pinch-off develops (smooth across the boundary).
  const tSource = 3 + 19 * strength;
  const taper =
    op.region === 'saturation'
      ? 0.45 + 0.5 * pinch
      : op.region === 'linear' && op.vov > 0
        ? 0.45 * Math.min(1, op.vDrain / op.vov) ** 2
        : 0;
  const tDrain = Math.max(1.2, tSource * (1 - taper));
  const channelPath = `M 220 150 L 440 150 L 440 ${150 + tDrain} Q 330 ${150 + Math.max(tSource, tDrain) + 4} 220 ${150 + tSource} Z`;

  // Conventional-current path through the terminals and channel.
  const flowPath = isPmos
    ? 'M 165 52 L 165 172 L 495 172 L 495 52' // PMOS: source → drain
    : 'M 495 52 L 495 172 L 165 172 L 165 52'; // NMOS: drain → source
  const particleCount = conducting ? 3 + Math.round(9 * intensity) : 0;
  const particleRadius = 2.6 + 3 * intensity;
  const particleDur = 3.4 - 2.5 * intensity; // seconds per loop: faster = more current
  const wireWidth = 2 + 4.5 * intensity;

  const driveLabel = isPmos ? 'VSG' : 'VGS';
  const drainLabel = isPmos ? 'VSD' : 'VDS';
  const doping = isPmos ? 'p+' : 'n+';
  const substrate = isPmos ? 'n-substrate (body)' : 'p-substrate (body)';

  return (
    <div>
      <svg
        viewBox="0 0 660 322"
        className="mx-auto w-full max-w-2xl"
        role="img"
        aria-label={`${type} cross-section, ${op.region} region, drain current ${formatSI(op.id, 'A')}`}
      >
        <defs>
          <filter id="mos-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="mos-channel" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={color} stopOpacity={0.95} />
            <stop offset="100%" stopColor={color} stopOpacity={op.region === 'saturation' ? 0.45 : 0.95} />
          </linearGradient>
        </defs>

        {/* Substrate / body */}
        <rect x="70" y="150" width="520" height="118" rx="10" className="fill-slate-200 dark:fill-slate-800" />
        <text x="330" y="252" textAnchor="middle" className="fill-slate-500 text-[13px] dark:fill-slate-400">
          {substrate}
        </text>

        {/* Source / drain diffusions */}
        <rect x="110" y="150" width="110" height="56" rx="6" className="fill-sky-300/70 dark:fill-sky-700/60" />
        <rect x="440" y="150" width="110" height="56" rx="6" className="fill-sky-300/70 dark:fill-sky-700/60" />
        <text x="165" y="196" textAnchor="middle" className="fill-sky-900 text-[13px] font-semibold dark:fill-sky-100">
          {doping}
        </text>
        <text x="495" y="196" textAnchor="middle" className="fill-sky-900 text-[13px] font-semibold dark:fill-sky-100">
          {doping}
        </text>

        {/* Inversion channel (absent in cutoff) */}
        {op.region === 'cutoff' ? (
          <>
            <line x1="220" y1="154" x2="440" y2="154" stroke="#94a3b8" strokeWidth="2" strokeDasharray="5 6" opacity="0.7" />
            <text x="330" y="182" textAnchor="middle" className="fill-slate-400 text-[12px] italic">
              no inversion channel
            </text>
          </>
        ) : (
          <>
            <path
              d={channelPath}
              fill="url(#mos-channel)"
              opacity={0.35 + 0.65 * strength}
              filter={strength > 0.15 ? 'url(#mos-glow)' : undefined}
              className="transition-all duration-300"
            />
            <text x="330" y="196" textAnchor="middle" className="fill-slate-500 text-[12px] italic dark:fill-slate-400">
              {op.region === 'saturation' ? 'inversion channel — pinched off at drain' : 'inversion channel'}
            </text>
          </>
        )}

        {/* Gate oxide + electrode */}
        <rect x="235" y="136" width="190" height="14" className="fill-amber-200 dark:fill-amber-800/70" />
        <rect x="235" y="102" width="190" height="34" rx="5" className="fill-slate-500 dark:fill-slate-400" />
        <text x="330" y="124" textAnchor="middle" className="fill-white text-[13px] font-semibold dark:fill-slate-900">
          Gate
        </text>
        <text x="330" y="147" textAnchor="middle" className="fill-amber-800 text-[10px] dark:fill-amber-200">
          oxide
        </text>

        {/* Gate field lines, strength ∝ overdrive */}
        {strength > 0 &&
          [275, 330, 385].map((x) => (
            <line
              key={x}
              x1={x}
              y1="138"
              x2={x}
              y2="152"
              stroke={color}
              strokeWidth="2"
              opacity={0.25 + 0.75 * strength}
              markerEnd="url(#mos-arrow)"
            />
          ))}
        <defs>
          <marker id="mos-arrow" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 Z" fill={color} />
          </marker>
        </defs>

        {/* Terminal wires */}
        <g strokeLinecap="round">
          <line x1="165" y1="150" x2="165" y2="52" className="stroke-slate-400 dark:stroke-slate-500" strokeWidth="3" />
          <line x1="330" y1="102" x2="330" y2="52" className="stroke-slate-400 dark:stroke-slate-500" strokeWidth="3" />
          <line x1="495" y1="150" x2="495" y2="52" className="stroke-slate-400 dark:stroke-slate-500" strokeWidth="3" />
        </g>

        {/* Current glow path + animated dashes */}
        {conducting && (
          <path
            d={flowPath}
            fill="none"
            stroke={color}
            strokeWidth={wireWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.35 + 0.55 * intensity}
            filter="url(#mos-glow)"
            className={reducedMotion ? undefined : 'mos-flow-dashes'}
            strokeDasharray="10 14"
          />
        )}

        {/* Current particles */}
        {conducting &&
          (reducedMotion
            ? [0.08, 0.3, 0.5, 0.7, 0.92].map((f, i) => {
                // Static dots spread along the horizontal channel run.
                const x = isPmos ? 165 + f * 330 : 495 - f * 330;
                return <circle key={i} cx={x} cy="172" r={particleRadius} fill={color} opacity="0.9" />;
              })
            : Array.from({ length: particleCount }, (_, i) => (
                <circle key={i} r={particleRadius} fill={color} opacity={0.55 + 0.45 * intensity} filter="url(#mos-glow)">
                  <animateMotion
                    dur={`${particleDur.toFixed(2)}s`}
                    begin={`${(-particleDur * (i / particleCount)).toFixed(2)}s`}
                    repeatCount="indefinite"
                    path={flowPath}
                  />
                </circle>
              )))}

        {/* Terminals */}
        {[
          { x: 165, label: 'S', sub: 'Source' },
          { x: 330, label: 'G', sub: 'Gate' },
          { x: 495, label: 'D', sub: 'Drain' },
        ].map(({ x, label, sub }) => (
          <g key={label}>
            <circle cx={x} cy="46" r="13" className="fill-white stroke-slate-400 dark:fill-slate-900 dark:stroke-slate-500" strokeWidth="2.5" />
            <text x={x} y="51" textAnchor="middle" className="fill-slate-700 text-[14px] font-bold dark:fill-slate-200">
              {label}
            </text>
            <text x={x} y="22" textAnchor="middle" className="fill-slate-500 text-[12px] font-medium dark:fill-slate-400">
              {sub}
            </text>
          </g>
        ))}

        {/* Bias + current labels */}
        <text x="352" y="82" className="fill-slate-600 font-mono text-[13px] dark:fill-slate-300">
          {driveLabel} = {formatNumber(op.vDrive)} V
        </text>
        <text x="517" y="82" className="fill-slate-600 font-mono text-[13px] dark:fill-slate-300">
          {drainLabel} = {formatNumber(op.vDrain)} V
        </text>
        <text x="143" y="82" textAnchor="end" className="fill-slate-400 font-mono text-[12px]">
          VGS = {formatNumber(vgs)} V
        </text>
        <text x="330" y="302" textAnchor="middle" fontSize="16" fontWeight="700" fill={conducting ? color : '#94a3b8'}>
          {conducting
            ? `ID = ${formatSI(op.id, 'A')}  ${isPmos ? 'S → D' : 'D → S'}`
            : 'ID = 0 — transistor OFF'}
        </text>
        <text x="330" y="318" textAnchor="middle" className="fill-slate-400 text-[11px]">
          {conducting
            ? `conventional current · particle speed/brightness ∝ log ID · VDS = ${formatNumber(vds)} V`
            : `${driveLabel} ≤ ${isPmos ? '|VTP|' : 'VTH'} — raise ${driveLabel} past threshold to turn on`}
        </text>
      </svg>
    </div>
  );
}
