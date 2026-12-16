import { useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BookOpen, Cpu, Download, ImageDown, Plus, RotateCcw } from 'lucide-react';
import { formatNumber, formatSI, sweepValues } from '../lib/mosfet';
import {
  calculateBjt,
  icAtVbe,
  icAtVce,
  VCE_SAT,
  type BjtDriveMode,
  type BjtParams,
  type BjtRegion,
  type BjtType,
} from '../lib/bjt';
import BjtDevice from './BjtDevice';
import { Card, NumberField, Stat, download, exportChartPng } from './ui';

interface BjtUi {
  type: BjtType;
  driveMode: BjtDriveMode;
  ib_uA: number;
  vbe: number; // signed
  beta: number;
  is_fA: number; // IS in fA (1 fA = 1e-15 A)
  va: number; // V, 0 = no Early effect
  vce: number; // signed
  tempK: number;
}

const DEFAULTS: BjtUi = {
  type: 'NPN',
  driveMode: 'IB',
  ib_uA: 20,
  vbe: 0.75,
  beta: 100,
  is_fA: 10,
  va: 100,
  vce: 5,
  tempK: 300,
};

const PRESETS: Array<{ name: string; state: BjtUi }> = [
  { name: 'NPN Active', state: { ...DEFAULTS } },
  { name: 'NPN Saturation', state: { ...DEFAULTS, ib_uA: 100, vce: 0.1 } },
  { name: 'NPN Cutoff', state: { ...DEFAULTS, ib_uA: 0 } },
  { name: 'PNP Active', state: { ...DEFAULTS, type: 'PNP', vbe: -0.75, vce: -5 } },
  { name: 'VBE Drive', state: { ...DEFAULTS, driveMode: 'VBE', vbe: 0.75 } },
];

const REGION_META: Record<BjtRegion, { label: string; badge: string; dot: string }> = {
  cutoff: { label: 'Cutoff', badge: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 ring-slate-500/40', dot: '#64748b' },
  active: { label: 'Active', badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-500/40', dot: '#10b981' },
  saturation: { label: 'Saturation', badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-500/40', dot: '#f59e0b' },
};

const CURVE_COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#65a30d'];

export default function BjtSection({ dark }: { dark: boolean }) {
  const [ui, setUi] = useState<BjtUi>(DEFAULTS);
  const [oStop, setOStop] = useState(10); // VCE magnitude sweep stop
  const [oCurves, setOCurves] = useState<number[]>([10, 20, 30, 40]); // IB in µA
  const [newCurve, setNewCurve] = useState(50);
  const [tVce, setTVce] = useState(5); // fixed VCE magnitude for transfer
  const transferRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  const set = (patch: Partial<BjtUi>) => setUi((s) => ({ ...s, ...patch }));
  const isPnp = ui.type === 'PNP';
  const vbeLabel = isPnp ? 'VEB' : 'VBE';
  const vceLabel = isPnp ? 'VEC' : 'VCE';

  const switchType = (type: BjtType) => {
    if (type === ui.type) return;
    set({ type, vbe: -ui.vbe, vce: -ui.vce });
  };

  const params: BjtParams = useMemo(
    () => ({
      type: ui.type,
      driveMode: ui.driveMode,
      ib: ui.ib_uA * 1e-6,
      vbe: ui.vbe,
      beta: ui.beta,
      is: ui.is_fA * 1e-15,
      va: ui.va,
      vce: ui.vce,
      tempK: ui.tempK,
    }),
    [ui],
  );
  const op = useMemo(() => calculateBjt(params), [params]);

  const outputData = useMemo(() => {
    const step = Math.max(oStop / 200, 0.01);
    return sweepValues(0, oStop, step).map((v) => {
      const row: Record<string, number> = { v };
      oCurves.forEach((ib_uA, i) => {
        row[`c${i}`] = icAtVce(ui.beta, ib_uA * 1e-6, v, ui.va) * 1e3;
      });
      return row;
    });
  }, [oStop, oCurves, ui.beta, ui.va]);

  const transferData = useMemo(
    () =>
      sweepValues(0, 0.95, 0.005).map((v) => ({
        v,
        ic_mA: icAtVbe(params.is, v, op.vt, tVce, ui.va) * 1e3,
      })),
    [params.is, op.vt, tVce, ui.va],
  );

  const axisStroke = dark ? '#94a3b8' : '#64748b';
  const gridStroke = dark ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: dark ? '#0f172a' : '#ffffff',
    border: `1px solid ${dark ? '#334155' : '#cbd5e1'}`,
    borderRadius: 10,
    fontSize: 12,
    color: dark ? '#e2e8f0' : '#0f172a',
  } as const;

  const exportCsv = (kind: 'output' | 'transfer') => {
    const csv =
      kind === 'output'
        ? [`${vceLabel} (V)`, ...oCurves.map((c) => `IC @ IB=${c}uA (mA)`)].join(',') +
          '\n' +
          outputData.map((d) => [d.v, ...oCurves.map((_, i) => d[`c${i}`])].join(',')).join('\n')
        : `${vbeLabel} (V),IC (mA)\n` + transferData.map((d) => `${d.v},${d.ic_mA}`).join('\n');
    download(`bjt-${kind}-characteristics.csv`, new Blob([csv], { type: 'text/csv' }));
  };

  const steps: string[] = useMemo(() => {
    const lines: string[] = [`VT = kT/q = ${formatNumber(op.vt * 1000)} mV at T = ${formatNumber(ui.tempK)} K`];
    if (isPnp) {
      lines.push(`VEB = −VBE = ${formatNumber(op.vbeMag)} V, VEC = −VCE = ${formatNumber(op.vceMag)} V (magnitude convention)`);
    }
    if (ui.driveMode === 'IB') {
      lines.push(`IC demand = β·IB = ${formatNumber(ui.beta)} × ${formatSI(op.ib, 'A')} = ${formatSI(op.icDemand, 'A')}`);
      lines.push(`Implied ${vbeLabel} = VT·ln(IC/IS + 1) = ${formatNumber(op.vbeMag)} V`);
    } else {
      lines.push(`IC demand = IS·(exp(${vbeLabel}/VT) − 1) = ${formatSI(params.is, 'A')} × (exp(${formatNumber(op.vbeMag)}/${formatNumber(op.vt)}) − 1) = ${formatSI(op.icDemand, 'A')}`);
      lines.push(`IB = IC/β = ${formatSI(op.ib, 'A')}`);
    }
    if (op.region === 'cutoff') {
      lines.push(op.vceMag < 0 ? `${vceLabel} < 0 → reverse bias, outside this model → IC = 0` : 'No base drive → Cutoff → IC = 0');
    } else if (op.region === 'saturation') {
      lines.push(`${vceLabel} = ${formatNumber(op.vceMag)} V < VCE,sat ≈ ${VCE_SAT} V → Saturation: IC < β·IB`);
      lines.push(`IC ≈ β·IB × (${vceLabel}/VCE,sat) = ${formatSI(op.ic, 'A')}, forced β = IC/IB = ${formatNumber(op.forcedBeta ?? 0)}`);
    } else {
      lines.push(`${vceLabel} = ${formatNumber(op.vceMag)} V ≥ VCE,sat → Active region`);
      lines.push(
        ui.va > 0
          ? `IC = β·IB·(1 + ${vceLabel}/VA) = ${formatSI(op.icDemand, 'A')} × (1 + ${formatNumber(op.vceMag)}/${formatNumber(ui.va)}) = ${formatSI(op.ic, 'A')}`
          : `IC = β·IB = ${formatSI(op.ic, 'A')} (VA = 0, no Early effect)`,
      );
    }
    if (op.ic > 0) {
      lines.push(`IE = IC + IB = ${formatSI(op.ie, 'A')}`);
      lines.push(`gm = IC/VT = ${formatSI(op.gm, 'S')}, rπ = β/gm = ${op.rpi === null ? '—' : formatSI(op.rpi, 'Ω')}`);
      lines.push(op.ro === null ? 'ro = VA/IC → ∞ (no Early effect)' : `ro = VA/IC = ${formatSI(op.ro, 'Ω')}`);
    }
    return lines;
  }, [ui, op, params.is, isPnp, vbeLabel, vceLabel]);

  const regionCondition =
    op.region === 'cutoff'
      ? 'No base drive — both junctions reverse/off, IC ≈ 0'
      : op.region === 'active'
        ? `${vceLabel} ≥ VCE,sat — collector junction reverse-biased, IC = β·IB (amplifying region)`
        : `${vceLabel} < VCE,sat ≈ ${VCE_SAT} V — both junctions forward, IC < β·IB (switch ON)`;

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      {/* Parameters */}
      <div className="space-y-5">
        <Card title="BJT Parameters" icon={<Activity size={15} />}>
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(['NPN', 'PNP'] as BjtType[]).map((t) => (
              <button
                key={t}
                onClick={() => switchType(t)}
                className={`rounded-lg py-1.5 text-sm font-semibold transition ${
                  ui.type === t ? 'bg-sky-600 text-white shadow' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { mode: 'IB' as BjtDriveMode, label: 'Drive by IB' },
                { mode: 'VBE' as BjtDriveMode, label: `Drive by ${isPnp ? 'VEB' : 'VBE'}` },
              ]
            ).map(({ mode, label }) => (
              <button
                key={mode}
                onClick={() => set({ driveMode: mode })}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  ui.driveMode === mode ? 'bg-emerald-600 text-white shadow' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {ui.driveMode === 'IB' ? (
              <NumberField label="IB — base current" value={ui.ib_uA} onChange={(v) => set({ ib_uA: v })} unit="µA" step={5} />
            ) : (
              <NumberField
                label="VBE (signed)"
                value={ui.vbe}
                onChange={(v) => set({ vbe: v })}
                unit="V"
                step={0.01}
                hint={isPnp ? `VEB = ${formatNumber(op.vbeMag)} V` : undefined}
              />
            )}
            <NumberField label="β — current gain" value={ui.beta} onChange={(v) => set({ beta: v })} step={10} />
            <NumberField label="IS — saturation current" value={ui.is_fA} onChange={(v) => set({ is_fA: v })} unit="fA" step={1} hint="10 fA = 1×10⁻¹⁴ A" />
            <NumberField label="VA — Early voltage" value={ui.va} onChange={(v) => set({ va: v })} unit="V" step={10} hint="0 = no Early effect" />
            <NumberField
              label="VCE (signed)"
              value={ui.vce}
              onChange={(v) => set({ vce: v })}
              unit="V"
              step={0.5}
              hint={isPnp ? `VEC = ${formatNumber(op.vceMag)} V` : undefined}
            />
            <NumberField label="T — temperature" value={ui.tempK} onChange={(v) => set({ tempK: v })} unit="K" step={5} hint={`VT = ${formatNumber(op.vt * 1000)} mV`} />
          </div>

          <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
            {isPnp
              ? 'PNP: enter signed VBE/VCE (negative in normal operation); the tool converts to VEB/VEC magnitudes. Currents are reported as positive magnitudes: into E, out of B and C.'
              : 'NPN: currents are positive magnitudes flowing into B and C, out of E. Saturation is approximated with VCE,sat ≈ 0.2 V.'}
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => setUi(DEFAULTS)}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700"
            >
              <RotateCcw size={13} /> Reset to Default
            </button>
          </div>
          <div className="mt-4">
            <div className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">Preset Examples</div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => setUi(p.state)}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-sky-100 hover:text-sky-800 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-sky-950 dark:hover:text-sky-200"
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Results */}
      <div className="min-w-0 space-y-5">
        <Card title={`Interactive Device — ${ui.type}`} icon={<Cpu size={15} />}>
          <BjtDevice type={ui.type} op={op} />
          <div className="mx-auto mt-2 grid max-w-2xl gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>IB slider</span>
                <span className="font-mono font-semibold">{formatNumber(ui.ib_uA)} µA</span>
              </span>
              <input
                type="range"
                min={0}
                max={200}
                step={1}
                value={Math.min(200, Math.max(0, ui.ib_uA))}
                onChange={(e) => set({ ib_uA: parseFloat(e.target.value), driveMode: 'IB' })}
                className="w-full accent-sky-600"
                aria-label="IB slider"
              />
              <span className="flex justify-between text-[10px] text-slate-400"><span>0</span><span>200 µA</span></span>
            </label>
            <label className="block">
              <span className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>VCE slider</span>
                <span className="font-mono font-semibold">{formatNumber(ui.vce)} V</span>
              </span>
              <input
                type="range"
                min={-10}
                max={10}
                step={0.05}
                value={Math.min(10, Math.max(-10, ui.vce))}
                onChange={(e) => set({ vce: parseFloat(e.target.value) })}
                className="w-full accent-sky-600"
                aria-label="VCE slider"
              />
              <span className="flex justify-between text-[10px] text-slate-400"><span>−10 V</span><span>0</span><span>+10 V</span></span>
            </label>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Drag IB/VCE — particle flow follows IC (green/amber) and IB (blue), speed/brightness ∝ log current.
          </p>
        </Card>

        <Card title="Operating Point" icon={<Activity size={15} />}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold ring-1 ${REGION_META[op.region].badge}`}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: REGION_META[op.region].dot }} />
              {REGION_META[op.region].label}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{regionCondition}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Stat label="Collector IC" value={formatSI(op.ic, 'A')} sub={isPnp ? 'out of collector' : 'into collector'} />
            <Stat label="Base IB" value={formatSI(op.ib, 'A')} sub={isPnp ? 'out of base' : 'into base'} />
            <Stat label="Emitter IE" value={formatSI(op.ie, 'A')} sub="IC + IB" />
            <Stat label="gm" value={formatSI(op.gm, 'S')} sub="IC/VT" />
            <Stat label="ro" value={op.ro === null ? '∞' : formatSI(op.ro, 'Ω')} sub="VA/IC" />
            <Stat label="rπ" value={op.rpi === null ? '—' : formatSI(op.rpi, 'Ω')} sub="β/gm" />
          </div>
          <div className="mt-4 rounded-xl bg-slate-950 px-4 py-3 dark:bg-black/50">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Step-by-step calculation</div>
            <ol className="space-y-1 font-mono text-[13px] leading-relaxed text-emerald-300">
              {steps.map((s, i) => (
                <li key={i}>
                  <span className="mr-2 text-slate-500">{i + 1}.</span>
                  {s}
                </li>
              ))}
            </ol>
          </div>
        </Card>

        {/* Output characteristics */}
        <Card title={`Output Characteristics — IC vs ${vceLabel}`} icon={<Activity size={15} />}>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <div className="w-28"><NumberField label={`${vceLabel} sweep stop`} value={oStop} onChange={(v) => setOStop(Math.max(v, 1))} unit="V" step={1} /></div>
            <div className="w-28"><NumberField label="Add IB curve" value={newCurve} onChange={setNewCurve} unit="µA" step={5} /></div>
            <button
              onClick={() => oCurves.length < 8 && setOCurves((c) => [...c, Math.round(newCurve)].sort((a, b) => a - b))}
              className="flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500"
            >
              <Plus size={13} /> Add
            </button>
            <div className="ml-auto flex gap-2">
              <button onClick={() => exportCsv('output')} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                <Download size={13} /> CSV
              </button>
              <button onClick={() => exportChartPng(outputRef.current, 'bjt-output.png', dark)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                <ImageDown size={13} /> PNG
              </button>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {oCurves.map((c, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CURVE_COLORS[i % CURVE_COLORS.length] }} />
                IB = {c} µA
                <button onClick={() => setOCurves((cur) => cur.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-500" aria-label={`Remove IB=${c}uA curve`}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <div ref={outputRef} className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={outputData} margin={{ top: 8, right: 16, bottom: 4, left: 4 }}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="v" type="number" domain={[0, oStop]} tick={{ fill: axisStroke, fontSize: 11 }} stroke={axisStroke}
                  label={{ value: `${vceLabel} (V)`, position: 'insideBottom', offset: -2, fill: axisStroke, fontSize: 12 }} />
                <YAxis tick={{ fill: axisStroke, fontSize: 11 }} stroke={axisStroke}
                  label={{ value: 'IC (mA)', angle: -90, position: 'insideLeft', fill: axisStroke, fontSize: 12 }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number, name: string) => [`${formatNumber(v)} mA`, name]}
                  labelFormatter={(v: number) => `${vceLabel} = ${formatNumber(v)} V`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine x={VCE_SAT} stroke="#f59e0b" strokeDasharray="6 4"
                  label={{ value: 'VCE,sat', fill: '#f59e0b', fontSize: 11, position: 'top' }} />
                {oCurves.map((c, i) => (
                  <Line key={i} type="monotone" dataKey={`c${i}`} name={`IB=${c}µA`}
                    stroke={CURVE_COLORS[i % CURVE_COLORS.length]} strokeWidth={2.5} dot={false} isAnimationActive={false} />
                ))}
                <ReferenceDot x={op.vceMag} y={op.ic * 1e3} r={6} fill={REGION_META[op.region].dot} stroke="#fff" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            Left of VCE,sat ≈ {VCE_SAT} V is Saturation; the slight upward slope in Active is the Early effect (VA).
            Dot: current operating point ({vceLabel} = {formatNumber(op.vceMag)} V, IC = {formatSI(op.ic, 'A')}).
          </p>
        </Card>

        {/* Transfer characteristics */}
        <Card title={`Transfer Characteristics — IC vs ${vbeLabel}`} icon={<Activity size={15} />}>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <div className="w-28"><NumberField label={`${vceLabel} (fixed)`} value={tVce} onChange={setTVce} unit="V" step={0.5} /></div>
            <div className="ml-auto flex gap-2">
              <button onClick={() => exportCsv('transfer')} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                <Download size={13} /> CSV
              </button>
              <button onClick={() => exportChartPng(transferRef.current, 'bjt-transfer.png', dark)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                <ImageDown size={13} /> PNG
              </button>
            </div>
          </div>
          <div ref={transferRef} className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={transferData} margin={{ top: 8, right: 16, bottom: 4, left: 4 }}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="v" type="number" domain={[0, 0.95]} tick={{ fill: axisStroke, fontSize: 11 }} stroke={axisStroke}
                  label={{ value: `${vbeLabel} (V)`, position: 'insideBottom', offset: -2, fill: axisStroke, fontSize: 12 }} />
                <YAxis tick={{ fill: axisStroke, fontSize: 11 }} stroke={axisStroke}
                  label={{ value: 'IC (mA)', angle: -90, position: 'insideLeft', fill: axisStroke, fontSize: 12 }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${formatNumber(v)} mA`, 'IC']}
                  labelFormatter={(v: number) => `${vbeLabel} = ${formatNumber(v)} V`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="ic_mA" name={`IC @ ${vceLabel}=${tVce}V`} stroke="#2563eb" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                <ReferenceDot x={op.vbeMag} y={op.ic * 1e3} r={6} fill={REGION_META[op.region].dot} stroke="#fff" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            Exponential law IC = IS·exp({vbeLabel}/VT): about ×10 per 60 mV at 300 K. Dot: current operating point.
          </p>
        </Card>

        {/* Formula & learning */}
        <Card title="Formula & Learning" icon={<BookOpen size={15} />}>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
              <div className="mb-2 flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-slate-500" />Cutoff</div>
              <div className="space-y-1 font-mono text-[13px]"><p>IB ≈ 0</p><p>IC ≈ 0</p></div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Base-emitter junction off. The transistor is an open switch (leakage neglected).
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:ring-emerald-900">
              <div className="mb-2 flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Active</div>
              <div className="space-y-1 font-mono text-[13px]">
                <p>IC = β·IB·(1 + VCE/VA)</p>
                <p>IC = IS·exp(VBE/VT)</p>
                <p>gm = IC/VT, ro = VA/IC</p>
                <p>rπ = β/gm</p>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Emitter junction forward, collector junction reverse. IC is controlled by IB/VBE — the amplifying region.
                VA (Early voltage) gives the output curves their slight slope.
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900">
              <div className="mb-2 flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />Saturation</div>
              <div className="space-y-1 font-mono text-[13px]">
                <p>VCE &lt; VCE,sat ≈ 0.2 V</p>
                <p>IC &lt; β·IB</p>
                <p>forced β = IC/IB &lt; β</p>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Both junctions forward-biased. IC is limited by the external circuit, not by IB — the closed-switch state.
              </p>
            </div>
          </div>
          <div className="mt-3 grid gap-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400 md:grid-cols-2">
            <p className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
              <strong className="text-slate-700 dark:text-slate-200">Definitions (NPN).</strong>{' '}
              <span className="font-mono">IE = IC + IB</span>, <span className="font-mono">VT = kT/q ≈ 25.85 mV</span> at 300 K.
              This educational model approximates saturation with a fixed VCE,sat and a linear IC rise below it.
            </p>
            <p className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
              <strong className="text-slate-700 dark:text-slate-200">PNP convention.</strong> Signed VBE/VCE are converted to magnitudes{' '}
              <span className="font-mono">VEB = −VBE</span>, <span className="font-mono">VEC = −VCE</span>; the same equations apply.
              Currents are positive magnitudes: into the emitter, out of base and collector. Charts plot VEB/VEC axes for PNP.
            </p>
          </div>
        </Card>

        <footer className="pb-2 text-center text-[11px] text-slate-400">
          First-order BJT model for education — not a substitute for SPICE. All computation runs locally in your browser.
        </footer>
      </div>
    </div>
  );
}
