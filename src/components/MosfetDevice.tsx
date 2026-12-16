import { useEffect, useState } from 'react';
import { formatNumber, formatSI, type MosfetType, type OperatingPoint, type Region } from '../lib/mosfet';
import { channelStrength, currentIntensity, pinchOffFactor } from '../lib/visual';

/**
 * Animated vertical MOSFET circuit symbol (same layout as the BJT symbol:
 * control terminal on the left, main terminals top/bottom inside a circle).
 *
 * - Gate plate on the left, vertical channel bar, Drain at top, Source at
 *   bottom, body tied to source with the body arrow (toward channel = NMOS,
 *   away from channel = PMOS).
 * - Channel glow / thickness ∝ overdrive VOV; tapered (pinched off) at the
 *   drain (top) end in saturation, uniform in linear, absent/dashed in cutoff.
 * - Current particles: NMOS drain → source (downward), PMOS source → drain
 *   (upward); speed / size / count ∝ log ID.
 * - Region colors: cutoff grey, linear amber, saturation green.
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

  // Vertical channel bar centered at x=340, drain (top) y=92, source (bottom) y=228.
  // Half-width at source end grows with inversion strength; drain end tapers
  // as pinch-off develops in saturation (mild taper approaching it in linear).
  const halfSource = 2.5 + 8 * strength;
  const taper =
    op.region === 'saturation'
      ? 0.45 + 0.5 * pinch
      : op.region === 'linear' && op.vov > 0
        ? 0.45 * Math.min(1, op.vDrain / op.vov) ** 2
        : 0;
  const halfDrain = Math.max(0.8, halfSource * (1 - taper));
  const channelPath =
    `M ${340 - halfDrain} 92 L ${340 + halfDrain} 92 ` +
    `Q ${340 + halfSource + 2} 160 ${340 + halfSource} 228 ` +
    `L ${340 - halfSource} 228 Q ${340 - halfSource - 2} 160 ${340 - halfDrain} 92 Z`;

  // Conventional-current path: down the drain lead, through the channel, out the source.
  const flowPath = isPmos
    ? 'M 440 292 L 440 228 L 340 228 L 340 92 L 440 92 L 440 40' // S → D (upward)
    : 'M 440 40 L 440 92 L 340 92 L 340 228 L 440 228 L 440 292'; // D → S (downward)
  const particleCount = conducting ? 3 + Math.round(9 * intensity) : 0;
  const particleRadius = 2.6 + 3 * intensity;
  const particleDur = 3.2 - 2.3 * intensity;
  const leadWidth = 2.5 + 3.5 * intensity;

  const driveLabel = isPmos ? 'VSG' : 'VGS';
  const drainLabel = isPmos ? 'VSD' : 'VDS';
  const regionLabel =
    op.region === 'saturation' ? 'Saturation' : op.region === 'linear' ? 'Linear / Triode' : 'Cutoff';

  return (
    <div>
      <svg
        viewBox="0 0 660 330"
        className="mx-auto w-full max-w-2xl"
        role="img"
        aria-label={`${type} transistor symbol, ${op.region} region, drain current ${formatSI(op.id, 'A')}`}
      >
        <defs>
          <filter id="mos-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="mos-channel" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor={color} stopOpacity={0.95} />
            <stop offset="100%" stopColor={color} stopOpacity={op.region === 'saturation' ? 0.45 : 0.95} />
          </linearGradient>
        </defs>

        {/* Device circle (matches BJT symbol) */}
        <circle cx="330" cy="160" r="118" className="fill-slate-50 stroke-slate-300 dark:fill-slate-800/50 dark:stroke-slate-700" strokeWidth="2" />

        {/* Wires: gate lead, drain lead (top), source lead (bottom) */}
        <g className="stroke-slate-400 dark:stroke-slate-500" strokeWidth="3" strokeLinecap="round" fill="none">
          <line x1="176" y1="160" x2="302" y2="160" />
          <path d="M 440 40 L 440 92 L 348 92" />
          <path d="M 348 228 L 440 228 L 440 292" />
        </g>
        {/* Current-carrying leads glow with ID */}
        {conducting && (
          <path
            d="M 440 40 L 440 92 L 348 92 M 348 228 L 440 228 L 440 292"
            fill="none"
            stroke={color}
            strokeWidth={leadWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.35 + 0.55 * intensity}
            filter="url(#mos-glow)"
          />
        )}

        {/* Body connection: stub from channel mid-height, tied down to source lead.
            Arrow toward channel = NMOS (p-body → n-channel), away = PMOS. */}
        <g stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" fill="none">
          <path d="M 348 160 L 392 160 L 392 228" />
        </g>
        <g transform={isPmos ? 'translate(388 160)' : 'translate(352 160) rotate(180)'} fill="#94a3b8">
          <path d="M0,0 L-14,-6.5 L-14,6.5 Z" />
        </g>
        <text x="400" y="196" className="fill-slate-400 text-[11px] dark:fill-slate-500">
          body
        </text>

        {/* Gate plate (vertical bar left of channel) */}
        <rect
          x="302"
          y="104"
          width="10"
          height="112"
          rx="4"
          className="fill-slate-500 dark:fill-slate-400"
          opacity={0.55 + 0.45 * strength}
        />
        {/* Gate field lines across the oxide gap, strength ∝ overdrive */}
        {strength > 0 &&
          [124, 160, 196].map((y) => (
            <line key={y} x1="314" y1={y} x2="334" y2={y} stroke={color} strokeWidth="2" opacity={0.25 + 0.75 * strength} />
          ))}

        {/* Channel bar (absent/dashed in cutoff) */}
        {op.region === 'cutoff' ? (
          <>
            <line x1="340" y1="92" x2="340" y2="228" stroke="#94a3b8" strokeWidth="2.5" strokeDasharray="5 6" opacity="0.7" />
            <text x="262" y="120" textAnchor="middle" className="fill-slate-400 text-[12px] italic">
              no inversion
            </text>
            <text x="262" y="136" textAnchor="middle" className="fill-slate-400 text-[12px] italic">
              channel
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
            {op.region === 'saturation' && (
              <text x="262" y="104" textAnchor="middle" className="fill-slate-500 text-[12px] italic dark:fill-slate-400">
                pinch-off
              </text>
            )}
          </>
        )}
        {/* Channel end ticks connecting to drain/source leads */}
        <g stroke={conducting ? color : '#94a3b8'} strokeWidth="3" strokeLinecap="round">
          <line x1="332" y1="92" x2="348" y2="92" />
          <line x1="332" y1="228" x2="348" y2="228" />
        </g>

        {/* Current particles */}
        {conducting &&
          (reducedMotion ? (
            <path
              d={flowPath}
              fill="none"
              stroke={color}
              strokeWidth={particleRadius}
              strokeLinecap="round"
              strokeDasharray="0.1 26"
              opacity="0.9"
            />
          ) : (
            Array.from({ length: particleCount }, (_, i) => (
              <circle key={i} r={particleRadius} fill={color} opacity={0.55 + 0.45 * intensity} filter="url(#mos-glow)">
                <animateMotion
                  dur={`${particleDur.toFixed(2)}s`}
                  begin={`${(-particleDur * (i / particleCount)).toFixed(2)}s`}
                  repeatCount="indefinite"
                  path={flowPath}
                />
              </circle>
            ))
          ))}

        {/* Terminals (same positions as BJT: control left, main top/bottom) */}
        {[
          { x: 163, y: 160, label: 'G', sub: 'Gate' },
          { x: 440, y: 40, label: 'D', sub: 'Drain' },
          { x: 440, y: 292, label: 'S', sub: 'Source' },
        ].map(({ x, y, label, sub }) => (
          <g key={label}>
            <circle cx={x} cy={y} r="13" className="fill-white stroke-slate-400 dark:fill-slate-900 dark:stroke-slate-500" strokeWidth="2.5" />
            <text x={x} y={y + 5} textAnchor="middle" className="fill-slate-700 text-[14px] font-bold dark:fill-slate-200">
              {label}
            </text>
            <text x={x} y={label === 'S' ? y + 30 : y - 20} textAnchor="middle" className="fill-slate-500 text-[12px] font-medium dark:fill-slate-400">
              {sub}
            </text>
          </g>
        ))}

        {/* Bias + current labels */}
        <text x="238" y="140" textAnchor="middle" className="fill-slate-600 font-mono text-[13px] dark:fill-slate-300">
          {driveLabel} = {formatNumber(op.vDrive)} V
        </text>
        <text x="120" y="196" textAnchor="middle" className="fill-slate-400 font-mono text-[12px]">
          VGS = {formatNumber(vgs)} V
        </text>
        <text x="470" y="120" className="fill-slate-600 font-mono text-[13px] dark:fill-slate-300">
          {drainLabel} = {formatNumber(op.vDrain)} V
        </text>
        <text x="470" y="222" className="font-mono text-[13px]" fill={conducting ? color : '#94a3b8'}>
          ID = {formatSI(op.id, 'A')}
        </text>
        <text x="330" y="306" textAnchor="middle" fontSize="16" fontWeight="700" fill={conducting ? color : '#94a3b8'}>
          {conducting
            ? `${regionLabel} · ID ${isPmos ? 'S → D' : 'D → S'} · VDS = ${formatNumber(vds)} V`
            : `Cutoff — transistor OFF · ${driveLabel} ≤ ${isPmos ? '|VTP|' : 'VTH'}`}
        </text>
      </svg>
    </div>
  );
}
