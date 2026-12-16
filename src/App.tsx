import { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  Activity,
  BookOpen,
  Cpu,
  Download,
  History,
  ImageDown,
  Moon,
  Plus,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import {
  calculateOperatingPoint,
  drainCurrentAtDrain,
  drainCurrentAtDrive,
  formatNumber,
  formatSI,
  sweepValues,
  validateParams,
  type MosfetParams,
  type MosfetType,
  type Region,
} from './lib/mosfet';

/* ---------------------------------- types --------------------------------- */

interface UiState {
  type: MosfetType;
  vth: number;
  kValue: number; // as typed, in kUnit
  kUnit: 'A' | 'mA';
  w: number; // µm, informational
  l: number; // µm, informational
  vgs: number;
  vds: number;
  lambda: number;
}

const DEFAULTS: UiState = {
  type: 'NMOS',
  vth: 0.7,
  kValue: 1,
  kUnit: 'mA',
  w: 10,
  l: 1,
  vgs: 2.0,
  vds: 3.0,
  lambda: 0.02,
};

const PRESETS: Array<{ name: string; state: UiState }> = [
  { name: 'NMOS Saturation', state: { ...DEFAULTS } },
  { name: 'NMOS Linear', state: { ...DEFAULTS, vds: 0.5, lambda: 0 } },
  { name: 'NMOS Cutoff', state: { ...DEFAULTS, vgs: 0.4 } },
  {
    name: 'PMOS Saturation',
    state: { type: 'PMOS', vth: -0.8, kValue: 0.5, kUnit: 'mA', w: 20, l: 1, vgs: -2.5, vds: -3, lambda: 0.03 },
  },
  {
    name: 'Ideal λ = 0',
    state: { ...DEFAULTS, kValue: 2, vgs: 2.7, vds: 5, lambda: 0 },
  },
];

const REGION_META: Record<Region, { label: string; badge: string; dot: string }> = {
  cutoff: { label: 'Cutoff', badge: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 ring-slate-500/40', dot: '#64748b' },
  linear: { label: 'Linear / Triode', badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-500/40', dot: '#f59e0b' },
  saturation: { label: 'Saturation', badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-500/40', dot: '#10b981' },
};

const CURVE_COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#65a30d'];

interface HistoryEntry {
  time: string;
  summary: string;
  id: string;
  region: string;
}

/* ------------------------------- components ------------------------------- */

function Card({ title, icon, children, className = '' }: { title: string; icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800 ${className}`}>
      <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function NumberField({
  label,
  value,
  onChange,
  unit,
  step = 0.1,
  hint,
  error,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  step?: number;
  hint?: string;
  error?: string;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">{label}</span>
      <span className="flex items-center gap-1">
        <input
          type="number"
          step={step}
          value={text}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            setText(e.target.value);
            const v = parseFloat(e.target.value);
            if (Number.isFinite(v)) onChange(v);
          }}
          className={`w-full min-w-0 rounded-lg border bg-slate-50 px-2.5 py-1.5 font-mono text-sm outline-none transition focus:ring-2 dark:bg-slate-800 ${
            error ? 'border-red-400 focus:ring-red-300' : 'border-slate-300 focus:border-sky-500 focus:ring-sky-200 dark:border-slate-700 dark:focus:ring-sky-900'
          }`}
        />
        {unit && <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{unit}</span>}
      </span>
      {error ? (
        <span className="mt-1 block text-[11px] text-red-600 dark:text-red-400">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</div>
      <div className="font-mono text-lg font-semibold leading-tight">{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function download(filename: string, content: Blob) {
  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Serialize the first <svg> inside a container to a PNG download. */
function exportChartPng(container: HTMLElement | null, filename: string, dark: boolean) {
  const svg = container?.querySelector('svg');
  if (!svg) return;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const { width, height } = svg.getBoundingClientRect();
  clone.setAttribute('width', String(Math.round(width)));
  clone.setAttribute('height', String(Math.round(height)));
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', '100%');
  bg.setAttribute('height', '100%');
  bg.setAttribute('fill', dark ? '#0f172a' : '#ffffff');
  clone.insertBefore(bg, clone.firstChild);
  const svgText = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width) * scale;
    canvas.height = Math.round(height) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    canvas.toBlob((blob) => blob && download(filename, blob), 'image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
}

/* ---------------------------------- app ----------------------------------- */

export default function App() {
  const [dark, setDark] = useState(false);
  const [ui, setUi] = useState<UiState>(DEFAULTS);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  // Transfer sweep (drive-voltage magnitude axis)
  const [tStart, setTStart] = useState(0);
  const [tStop, setTStop] = useState(3.5);
  const [tStep, setTStep] = useState(0.05);
  const [tVds, setTVds] = useState(3.0); // drain magnitude for transfer curve

  // Output sweep
  const [oStop, setOStop] = useState(5);
  const [oCurves, setOCurves] = useState<number[]>([1.2, 1.7, 2.2, 2.7]); // drive magnitudes
  const [newCurve, setNewCurve] = useState(3.2);

  const transferRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const set = (patch: Partial<UiState>) => setUi((s) => ({ ...s, ...patch }));

  const switchType = (type: MosfetType) => {
    if (type === ui.type) return;
    // Flip signs so the operating point stays equivalent.
    set({
      type,
      vth: type === 'PMOS' ? -Math.abs(ui.vth) : Math.abs(ui.vth),
      vgs: -ui.vgs,
      vds: -ui.vds,
    });
  };

  const params: MosfetParams = useMemo(
    () => ({
      type: ui.type,
      vth: ui.vth,
      k: ui.kUnit === 'mA' ? ui.kValue * 1e-3 : ui.kValue,
      vgs: ui.vgs,
      vds: ui.vds,
      lambda: ui.lambda,
    }),
    [ui],
  );

  const op = useMemo(() => calculateOperatingPoint(params), [params]);
  const issues = useMemo(() => validateParams({ ...params, w: ui.w, l: ui.l }), [params, ui.w, ui.l]);
  const errorFor = (field: string) => issues.find((i) => i.field === field && i.severity === 'error')?.message;
  const warnings = issues.filter((i) => i.severity === 'warning');

  const isPmos = ui.type === 'PMOS';
  const driveLabel = isPmos ? 'VSG' : 'VGS';
  const drainLabel = isPmos ? 'VSD' : 'VDS';
  const kLabel = isPmos ? 'Kp' : 'Kn';
  const vthLabel = isPmos ? 'VTP' : 'VTH';

  /* ------------------------------ chart data ------------------------------ */

  const transferData = useMemo(() => {
    return sweepValues(tStart, tStop, tStep).map((v) => ({
      v,
      id_mA: drainCurrentAtDrive(params.k, op.vthMag, v, tVds, params.lambda) * 1e3,
    }));
  }, [tStart, tStop, tStep, tVds, params.k, params.lambda, op.vthMag]);

  const outputData = useMemo(() => {
    const step = Math.max(oStop / 200, 0.005);
    return sweepValues(0, oStop, step).map((v) => {
      const row: Record<string, number> = { v };
      oCurves.forEach((drive, i) => {
        row[`c${i}`] = drainCurrentAtDrain(params.k, op.vthMag, drive, v, params.lambda) * 1e3;
      });
      // Saturation boundary locus: VDS = VOV, ID = (K/2)·VOV²(1+λ·VOV)
      const vov = v; // along the locus, drain voltage equals overdrive
      row.boundary = (params.k / 2) * vov * vov * (1 + params.lambda * vov) * 1e3;
      return row;
    });
  }, [oStop, oCurves, params.k, params.lambda, op.vthMag]);

  const opId_mA = op.id * 1e3;
  const axisStroke = dark ? '#94a3b8' : '#64748b';
  const gridStroke = dark ? '#1e293b' : '#e2e8f0';

  const tooltipStyle = {
    backgroundColor: dark ? '#0f172a' : '#ffffff',
    border: `1px solid ${dark ? '#334155' : '#cbd5e1'}`,
    borderRadius: 10,
    fontSize: 12,
    color: dark ? '#e2e8f0' : '#0f172a',
  } as const;

  /* -------------------------------- exports ------------------------------- */

  const exportCsv = (kind: 'transfer' | 'output') => {
    let csv: string;
    if (kind === 'transfer') {
      csv = `${driveLabel} (V),ID (mA)\n` + transferData.map((d) => `${d.v},${d.id_mA}`).join('\n');
    } else {
      const header = [`${drainLabel} (V)`, ...oCurves.map((c) => `ID @ ${driveLabel}=${c}V (mA)`)].join(',');
      csv = header + '\n' + outputData.map((d) => [d.v, ...oCurves.map((_, i) => d[`c${i}`])].join(',')).join('\n');
    }
    download(`mosfet-${kind}-characteristics.csv`, new Blob([csv], { type: 'text/csv' }));
  };

  const recordHistory = () => {
    setHistory((h) =>
      [
        {
          time: new Date().toLocaleTimeString(),
          summary: `${ui.type} ${vthLabel}=${ui.vth}V, ${kLabel}=${ui.kValue}${ui.kUnit}/V², VGS=${ui.vgs}V, VDS=${ui.vds}V, λ=${ui.lambda}`,
          id: formatSI(op.id, 'A'),
          region: REGION_META[op.region].label,
        },
        ...h,
      ].slice(0, 12),
    );
  };

  /* --------------------------- calculation steps --------------------------- */

  const steps: string[] = useMemo(() => {
    const k = formatSI(params.k, 'A/V²');
    const lines: string[] = [];
    if (isPmos) {
      lines.push(`VSG = −VGS = −(${formatNumber(ui.vgs)}) = ${formatNumber(op.vDrive)} V`);
      lines.push(`VSD = −VDS = −(${formatNumber(ui.vds)}) = ${formatNumber(op.vDrain)} V`);
      lines.push(`|VTP| = |${formatNumber(ui.vth)}| = ${formatNumber(op.vthMag)} V`);
    }
    lines.push(
      isPmos
        ? `VOV = VSG − |VTP| = ${formatNumber(op.vDrive)} − ${formatNumber(op.vthMag)} = ${formatNumber(op.vov)} V`
        : `VOV = VGS − VTH = ${formatNumber(ui.vgs)} − ${formatNumber(ui.vth)} = ${formatNumber(op.vov)} V`,
    );
    if (op.region === 'cutoff') {
      lines.push(
        op.vDrain < 0
          ? `${drainLabel} < 0 → reverse drain bias, outside this model → ID = 0`
          : `${driveLabel} ≤ ${isPmos ? '|VTP|' : 'VTH'} (${formatNumber(op.vDrive)} ≤ ${formatNumber(op.vthMag)}) → Cutoff → ID = 0`,
      );
    } else if (op.region === 'linear') {
      lines.push(`${drainLabel} = ${formatNumber(op.vDrain)} V < VOV = ${formatNumber(op.vov)} V → Linear / Triode`);
      lines.push(
        `ID = ${kLabel}[VOV·${drainLabel} − ${drainLabel}²/2] = ${k} × [${formatNumber(op.vov)}×${formatNumber(op.vDrain)} − ${formatNumber(op.vDrain)}²/2] = ${formatSI(op.id, 'A')}`,
      );
      lines.push(`gm = ${kLabel}·${drainLabel} = ${formatSI(op.gm, 'S')}`);
    } else {
      lines.push(`${drainLabel} = ${formatNumber(op.vDrain)} V ≥ VOV = ${formatNumber(op.vov)} V → Saturation`);
      lines.push(
        `ID = (${kLabel}/2)·VOV²·(1 + λ${drainLabel}) = (${k}/2) × ${formatNumber(op.vov)}² × (1 + ${formatNumber(ui.lambda)}×${formatNumber(op.vDrain)}) = ${formatSI(op.id, 'A')}`,
      );
      lines.push(`gm = ${kLabel}·VOV·(1 + λ${drainLabel}) = ${formatSI(op.gm, 'S')}`);
      lines.push(
        op.ro === null
          ? 'ro = 1/(λ·ID,ideal) → ∞ because λ = 0 (ideal current source)'
          : `ro = 1/(λ·ID,ideal) = 1/(${formatNumber(ui.lambda)} × ${formatSI((params.k / 2) * op.vov * op.vov, 'A')}) = ${formatSI(op.ro, 'Ω')}`,
      );
    }
    return lines;
  }, [ui, op, params.k, isPmos, driveLabel, drainLabel, kLabel]);

  const regionCondition =
    op.region === 'cutoff'
      ? `${driveLabel} ≤ ${isPmos ? '|VTP|' : 'VTH'} — no inversion channel`
      : op.region === 'linear'
        ? `0 ≤ ${drainLabel} < VOV — channel continuous, acts like a voltage-controlled resistor`
        : `${drainLabel} ≥ VOV — channel pinched off at the drain, ID nearly constant`;

  /* --------------------------------- render -------------------------------- */

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight sm:text-3xl">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-600 text-white">
              <Cpu size={22} />
            </span>
            MOSFET Interactive Calculator
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Interactive Semiconductor Device Analysis Tool · Long-channel square-law model
          </p>
        </div>
        <button
          onClick={() => setDark((d) => !d)}
          className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-medium ring-1 ring-slate-200 transition hover:ring-sky-400 dark:bg-slate-900 dark:ring-slate-800"
          aria-label="Toggle dark mode"
        >
          {dark ? <Sun size={16} /> : <Moon size={16} />}
          {dark ? 'Light' : 'Dark'}
        </button>
      </header>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        {/* ------------------------- Parameters ------------------------- */}
        <div className="space-y-5">
          <Card title="MOSFET Parameters" icon={<Activity size={15} />}>
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['NMOS', 'PMOS'] as MosfetType[]).map((t) => (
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

            <div className="grid grid-cols-2 gap-3">
              <NumberField
                label={`${vthLabel} — threshold`}
                value={ui.vth}
                onChange={(v) => set({ vth: v })}
                unit="V"
                step={0.05}
                error={errorFor('vth')}
                hint={isPmos ? 'Signed, normally < 0' : undefined}
              />
              <div>
                <NumberField
                  label={`${kLabel} = μCox(W/L)`}
                  value={ui.kValue}
                  onChange={(v) => set({ kValue: v })}
                  step={0.1}
                  error={errorFor('k')}
                />
                <div className="mt-1 flex gap-1">
                  {(['mA', 'A'] as const).map((u) => (
                    <button
                      key={u}
                      onClick={() => set({ kUnit: u })}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 transition ${
                        ui.kUnit === u
                          ? 'bg-sky-600 text-white ring-sky-600'
                          : 'text-slate-500 ring-slate-300 hover:ring-sky-400 dark:ring-slate-700'
                      }`}
                    >
                      {u}/V²
                    </button>
                  ))}
                </div>
              </div>
              <NumberField label="W — channel width" value={ui.w} onChange={(v) => set({ w: v })} unit="µm" step={1} error={errorFor('w')} />
              <NumberField label="L — channel length" value={ui.l} onChange={(v) => set({ l: v })} unit="µm" step={0.1} error={errorFor('l')} />
              <NumberField label="VGS" value={ui.vgs} onChange={(v) => set({ vgs: v })} unit="V" step={0.1} error={errorFor('vgs')} hint={isPmos ? `VSG = ${formatNumber(op.vDrive)} V` : undefined} />
              <NumberField label="VDS" value={ui.vds} onChange={(v) => set({ vds: v })} unit="V" step={0.1} error={errorFor('vds')} hint={isPmos ? `VSD = ${formatNumber(op.vDrain)} V` : undefined} />
              <NumberField label="λ — channel-length mod." value={ui.lambda} onChange={(v) => set({ lambda: v })} unit="V⁻¹" step={0.01} error={errorFor('lambda')} />
              <div className="flex items-end">
                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
                  W/L = <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{ui.l > 0 ? formatNumber(ui.w / ui.l) : '—'}</span>
                </div>
              </div>
            </div>

            <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
              Note: {kLabel} already includes W/L ({kLabel} = μCox·W/L), so W and L are shown for reference only and are{' '}
              <strong>not</strong> multiplied in again. To model a geometry change, scale {kLabel} proportionally to W/L.
            </p>

            {warnings.length > 0 && (
              <div className="mt-3 space-y-1">
                {warnings.map((w) => (
                  <p key={w.field + w.message} className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    <TriangleAlert size={13} className="mt-px shrink-0" /> {w.message}
                  </p>
                ))}
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => setUi(DEFAULTS)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700"
              >
                <RotateCcw size={13} /> Reset to Default
              </button>
              <button
                onClick={recordHistory}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700"
              >
                <Save size={13} /> Record Result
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

          {/* History */}
          <Card title="Calculation History" icon={<History size={15} />}>
            {history.length === 0 ? (
              <p className="text-xs text-slate-400">No recorded results yet. Use “Record Result” to snapshot the current operating point.</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {history.map((h, i) => (
                    <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-xs ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold">ID = {h.id}</span>
                        <span className="text-slate-400">{h.time}</span>
                      </div>
                      <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                        {h.region} · {h.summary}
                      </div>
                    </li>
                  ))}
                </ul>
                <button onClick={() => setHistory([])} className="mt-3 flex items-center gap-1 text-xs text-slate-400 hover:text-red-500">
                  <Trash2 size={12} /> Clear history
                </button>
              </>
            )}
          </Card>
        </div>

        {/* --------------------------- Results --------------------------- */}
        <div className="min-w-0 space-y-5">
          <Card title="Operating Point" icon={<Activity size={15} />}>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <span className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold ring-1 ${REGION_META[op.region].badge}`}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: REGION_META[op.region].dot }} />
                {REGION_META[op.region].label}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{regionCondition}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              <Stat label="Drain Current ID" value={formatSI(op.id, 'A')} sub={isPmos ? 'source → drain' : 'into drain'} />
              <Stat label="Overdrive VOV" value={`${formatNumber(op.vov)} V`} sub={isPmos ? 'VSG − |VTP|' : 'VGS − VTH'} />
              <Stat label="Transconductance gm" value={formatSI(op.gm, 'S')} sub="∂ID/∂VGS" />
              <Stat
                label="Output Resistance ro"
                value={op.ro === null ? (op.region === 'saturation' ? '∞' : '—') : formatSI(op.ro, 'Ω')}
                sub={op.region === 'saturation' ? (ui.lambda === 0 ? 'λ = 0, ideal' : '1/(λ·ID,ideal)') : 'saturation only'}
              />
              <Stat label={`${drainLabel},sat`} value={op.vdsSat === null ? '—' : `${formatNumber(op.vdsSat)} V`} sub="= VOV" />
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

          {/* Transfer characteristics */}
          <Card title={`Transfer Characteristics — ID vs ${driveLabel}`} icon={<Activity size={15} />}>
            <div className="mb-3 flex flex-wrap items-end gap-3">
              <div className="w-24"><NumberField label={`${driveLabel} start`} value={tStart} onChange={setTStart} unit="V" step={0.5} /></div>
              <div className="w-24"><NumberField label={`${driveLabel} stop`} value={tStop} onChange={setTStop} unit="V" step={0.5} /></div>
              <div className="w-24"><NumberField label="Step" value={tStep} onChange={(v) => setTStep(Math.max(v, 0.001))} unit="V" step={0.01} /></div>
              <div className="w-28"><NumberField label={`${drainLabel} (fixed)`} value={tVds} onChange={setTVds} unit="V" step={0.5} /></div>
              <div className="ml-auto flex gap-2">
                <button onClick={() => exportCsv('transfer')} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                  <Download size={13} /> CSV
                </button>
                <button onClick={() => exportChartPng(transferRef.current, 'mosfet-transfer.png', dark)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                  <ImageDown size={13} /> PNG
                </button>
              </div>
            </div>
            <div ref={transferRef} className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={transferData} margin={{ top: 8, right: 16, bottom: 4, left: 4 }}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="v" type="number" domain={['dataMin', 'dataMax']} tick={{ fill: axisStroke, fontSize: 11 }} stroke={axisStroke}
                    label={{ value: `${driveLabel} (V)`, position: 'insideBottom', offset: -2, fill: axisStroke, fontSize: 12 }} />
                  <YAxis tick={{ fill: axisStroke, fontSize: 11 }} stroke={axisStroke}
                    label={{ value: 'ID (mA)', angle: -90, position: 'insideLeft', fill: axisStroke, fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${formatNumber(v)} mA`, 'ID']}
                    labelFormatter={(v: number) => `${driveLabel} = ${formatNumber(v)} V`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine x={op.vthMag} stroke="#f59e0b" strokeDasharray="6 4"
                    label={{ value: isPmos ? '|VTP|' : 'VTH', fill: '#f59e0b', fontSize: 11, position: 'top' }} />
                  <Line type="monotone" dataKey="id_mA" name={`ID @ ${drainLabel}=${tVds}V`} stroke="#2563eb" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                  <ReferenceDot x={op.vDrive} y={opId_mA} r={6} fill={REGION_META[op.region].dot} stroke="#fff" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Dashed line: threshold {isPmos ? '|VTP|' : 'VTH'} = {formatNumber(op.vthMag)} V. Dot: current operating point
              ({driveLabel} = {formatNumber(op.vDrive)} V, ID = {formatSI(op.id, 'A')}).
            </p>
          </Card>

          {/* Output characteristics */}
          <Card title={`Output Characteristics — ID vs ${drainLabel}`} icon={<Activity size={15} />}>
            <div className="mb-3 flex flex-wrap items-end gap-3">
              <div className="w-28"><NumberField label={`${drainLabel} sweep stop`} value={oStop} onChange={(v) => setOStop(Math.max(v, 0.5))} unit="V" step={0.5} /></div>
              <div className="w-28"><NumberField label={`Add ${driveLabel} curve`} value={newCurve} onChange={setNewCurve} unit="V" step={0.1} /></div>
              <button
                onClick={() => oCurves.length < 8 && setOCurves((c) => [...c, Math.round(newCurve * 100) / 100].sort((a, b) => a - b))}
                className="flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500"
              >
                <Plus size={13} /> Add
              </button>
              <div className="ml-auto flex gap-2">
                <button onClick={() => exportCsv('output')} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                  <Download size={13} /> CSV
                </button>
                <button onClick={() => exportChartPng(outputRef.current, 'mosfet-output.png', dark)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-slate-300 transition hover:ring-sky-400 dark:ring-slate-700">
                  <ImageDown size={13} /> PNG
                </button>
              </div>
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {oCurves.map((c, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-slate-300 dark:ring-slate-700">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CURVE_COLORS[i % CURVE_COLORS.length] }} />
                  {driveLabel} = {c} V
                  <button
                    onClick={() => setOCurves((cur) => cur.filter((_, j) => j !== i))}
                    className="text-slate-400 hover:text-red-500"
                    aria-label={`Remove ${driveLabel}=${c}V curve`}
                  >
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
                    label={{ value: `${drainLabel} (V)`, position: 'insideBottom', offset: -2, fill: axisStroke, fontSize: 12 }} />
                  <YAxis tick={{ fill: axisStroke, fontSize: 11 }} stroke={axisStroke}
                    label={{ value: 'ID (mA)', angle: -90, position: 'insideLeft', fill: axisStroke, fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number, name: string) => [`${formatNumber(v)} mA`, name]}
                    labelFormatter={(v: number) => `${drainLabel} = ${formatNumber(v)} V`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="boundary" name={`${drainLabel}=VOV boundary`} stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
                  {oCurves.map((c, i) => (
                    <Line key={i} type="monotone" dataKey={`c${i}`} name={`${driveLabel}=${c}V`}
                      stroke={CURVE_COLORS[i % CURVE_COLORS.length]} strokeWidth={2.5} dot={false} isAnimationActive={false} />
                  ))}
                  <ReferenceDot x={op.vDrain} y={opId_mA} r={6} fill={REGION_META[op.region].dot} stroke="#fff" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Dashed grey curve: saturation boundary {drainLabel} = VOV. Left of it is the Linear region, right of it Saturation.
              Dot: current operating point ({drainLabel} = {formatNumber(op.vDrain)} V, ID = {formatSI(op.id, 'A')}).
            </p>
          </Card>

          {/* Formula & learning */}
          <Card title="Formula & Learning" icon={<BookOpen size={15} />}>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
                <div className="mb-2 flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-slate-500" />Cutoff</div>
                <div className="space-y-1 font-mono text-[13px]">
                  <p>VGS ≤ VTH</p>
                  <p>ID = 0</p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Gate voltage is too low to form an inversion channel. The transistor is off (subthreshold current is neglected in this model).
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900">
                <div className="mb-2 flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />Linear / Triode</div>
                <div className="space-y-1 font-mono text-[13px]">
                  <p>0 ≤ VDS &lt; VOV</p>
                  <p>ID = Kn[VOV·VDS − VDS²/2]</p>
                  <p>gm = Kn·VDS</p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  A continuous channel connects source and drain. The device behaves like a voltage-controlled resistor; ID grows with both VGS and VDS.
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:ring-emerald-900">
                <div className="mb-2 flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Saturation</div>
                <div className="space-y-1 font-mono text-[13px]">
                  <p>VDS ≥ VOV</p>
                  <p>ID = (Kn/2)·VOV²·(1 + λVDS)</p>
                  <p>gm = Kn·VOV·(1 + λVDS)</p>
                  <p>ro = 1/(λ·ID,ideal)</p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  The channel pinches off at the drain. ID is set mainly by VGS — the amplifying region. λ models the slight ID rise with VDS
                  (channel-length modulation); λ = 0 is the ideal current source with ro = ∞.
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400 md:grid-cols-2">
              <p className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
                <strong className="text-slate-700 dark:text-slate-200">Definitions (NMOS).</strong>{' '}
                <span className="font-mono">VOV = VGS − VTH</span> (overdrive),{' '}
                <span className="font-mono">Kn = μn·Cox·(W/L)</span> [A/V²]. Because Kn already contains W/L, geometry must not be applied twice.
              </p>
              <p className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
                <strong className="text-slate-700 dark:text-slate-200">PMOS convention.</strong> This tool accepts signed VGS/VDS and converts to
                magnitudes <span className="font-mono">VSG = −VGS</span>, <span className="font-mono">VSD = −VDS</span>,{' '}
                <span className="font-mono">|VTP|</span>, <span className="font-mono">Kp = μp·Cox·(W/L)</span>. The same three equations apply with
                (VSG, VSD, |VTP|, Kp); ID is reported as a positive magnitude flowing from source to drain. Charts plot the magnitude axes
                VSG/VSD for PMOS.
              </p>
            </div>
          </Card>

          <footer className="pb-2 text-center text-[11px] text-slate-400">
            Long-channel square-law model for education — not a substitute for SPICE. All computation runs locally in your browser.
          </footer>
        </div>
      </div>
    </div>
  );
}
