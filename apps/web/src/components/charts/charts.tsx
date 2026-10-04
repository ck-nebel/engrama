/**
 * Gráficos da plataforma (Recharts), seguindo as regras de visualização:
 *  - paleta documentada via tokens CSS (--viz-*), validada contra as superfícies claras e escuras;
 *  - marcas finas (barras ≤ 24px com ponta arredondada de 4px, linhas de 2px, marcadores ≥ 8px);
 *  - grade e eixos em traço fino e discreto; um único eixo Y (nunca eixo duplo);
 *  - legenda sempre que houver 2+ séries; tooltip em todas as marcas;
 *  - toda figura tem uma "visão em tabela" equivalente (acessibilidade).
 */
import { Table2, ChartColumn } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { cn, pluralize } from '@/lib/format';
import { useTheme } from '@/lib/theme';

export interface ChartColors {
  series1: string;
  series2: string;
  series3: string;
  ord: [string, string, string, string];
  good: string;
  critical: string;
  grid: string;
  axis: string;
  text: string;
  surface: string;
  fg: string;
  muted: string;
  seq: string[];
}

function readColors(): ChartColors {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return {
    series1: v('--viz-1'),
    series2: v('--viz-2'),
    series3: v('--viz-3'),
    ord: [v('--viz-ord-1'), v('--viz-ord-2'), v('--viz-ord-3'), v('--viz-ord-4')],
    good: v('--viz-good'),
    critical: v('--viz-critical'),
    grid: v('--viz-grid'),
    axis: v('--viz-axis'),
    text: v('--viz-text'),
    surface: v('--app-surface'),
    fg: v('--app-fg'),
    muted: v('--app-muted'),
    seq: [0, 1, 2, 3, 4, 5].map((i) => v(`--viz-seq-${i}`)),
  };
}

/** Cores dos gráficos lidas dos tokens CSS; atualizadas quando o tema muda. */
export function useChartColors(): ChartColors {
  const { resolved } = useTheme();
  const [colors, setColors] = useState<ChartColors>(readColors);
  useEffect(() => {
    setColors(readColors());
  }, [resolved]);
  return colors;
}

const axisTick = (c: ChartColors) => ({ fill: c.text, fontSize: 12 });

// ---------------------------------------------------------------------------
// Moldura: título, legenda e alternância gráfico/tabela
// ---------------------------------------------------------------------------

export interface LegendItem {
  label: string;
  color: string;
  shape?: 'rect' | 'line';
  /** Ícone obrigatório quando a cor tem significado de status (nunca só a cor). */
  icon?: ReactNode;
}

export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          {it.shape === 'line' ? (
            <span className="inline-block h-0.5 w-3.5 rounded" style={{ background: it.color }} aria-hidden />
          ) : (
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: it.color }} aria-hidden />
          )}
          {it.icon}
          {it.label}
        </li>
      ))}
    </ul>
  );
}

export interface TableSpec {
  columns: string[];
  rows: (string | number)[][];
}

export function ChartFrame({
  title,
  description,
  legend,
  table,
  children,
  className,
  height = 240,
  empty,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  legend?: LegendItem[];
  table?: TableSpec;
  children: ReactNode;
  className?: string;
  height?: number;
  empty?: ReactNode;
  action?: ReactNode;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <section className={cn('rounded-2xl border border-line bg-surface p-5 shadow-card', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-fg">{title}</h3>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {action}
          {table && !empty && (
            <button
              type="button"
              onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
              className="rounded-lg p-1.5 text-subtle hover:bg-surface-2 hover:text-fg"
              aria-label={view === 'chart' ? 'Ver como tabela' : 'Ver como gráfico'}
              title={view === 'chart' ? 'Ver como tabela' : 'Ver como gráfico'}
            >
              {view === 'chart' ? <Table2 className="h-4 w-4" /> : <ChartColumn className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
      {legend && legend.length > 1 && !empty && view === 'chart' && (
        <div className="mt-3">
          <Legend items={legend} />
        </div>
      )}
      <div className="mt-4">
        {empty ? (
          <div
            className="flex items-center justify-center rounded-xl bg-surface-2 px-4 text-center text-sm text-muted"
            style={{ height }}
          >
            {empty}
          </div>
        ) : view === 'table' && table ? (
          <DataTable {...table} />
        ) : (
          <div style={{ height }}>{children}</div>
        )}
      </div>
    </section>
  );
}

export function DataTable({ columns, rows }: TableSpec) {
  return (
    <div className="max-h-72 overflow-auto rounded-xl border border-line">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-surface-2 text-xs text-muted">
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col" className="px-3 py-2 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular">
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {r.map((cell, j) => (
                <td key={j} className="px-3 py-1.5 text-fg">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tooltip: valor em destaque, rótulo depois; chave em forma de traço
// ---------------------------------------------------------------------------

interface TooltipRow {
  name: string;
  value: string;
  color: string;
}

function TooltipBox({ title, rows }: { title: string; rows: TooltipRow[] }) {
  return (
    <div className="min-w-36 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 text-muted">{title}</div>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 py-0.5">
          <span className="inline-block h-0.5 w-3 rounded" style={{ background: r.color }} aria-hidden />
          <span className="font-semibold text-fg tabular">{r.value}</span>
          <span className="text-muted">{r.name}</span>
        </div>
      ))}
    </div>
  );
}

type AnyPayload = {
  name?: string | number;
  value?: unknown;
  color?: string;
  dataKey?: unknown;
  payload?: Record<string, unknown>;
};

function makeTooltip(
  labelFormatter: (label: string, payload?: Record<string, unknown>) => string,
  valueFormatter: (v: number, key: string) => string,
) {
  return function ChartTooltip(props: { active?: boolean; payload?: readonly AnyPayload[]; label?: string | number }) {
    const { active, payload, label } = props;
    if (!active || !payload || payload.length === 0) return null;
    const rows = payload
      .filter((p) => typeof p.value === 'number')
      .map((p) => ({
        name: String(p.name ?? ''),
        value: valueFormatter(p.value as number, String(p.dataKey ?? '')),
        color: p.color ?? 'currentColor',
      }));
    return <TooltipBox title={labelFormatter(String(label ?? ''), payload[0]?.payload)} rows={rows} />;
  };
}

// ---------------------------------------------------------------------------
// Barras (uma série ou empilhadas)
// ---------------------------------------------------------------------------

export interface BarSeries {
  key: string;
  name: string;
  color: string;
}

export function BarsChart({
  data,
  xKey,
  series,
  stacked = false,
  xTickFormatter,
  labelFormatter,
  valueFormatter = (v) => v.toLocaleString('pt-BR'),
  yTickFormatter,
  yDomain,
  interval,
}: {
  data: readonly object[];
  xKey: string;
  series: BarSeries[];
  stacked?: boolean;
  xTickFormatter?: (v: string) => string;
  labelFormatter?: (v: string, payload?: Record<string, unknown>) => string;
  valueFormatter?: (v: number, key: string) => string;
  yTickFormatter?: (v: number) => string;
  yDomain?: [number | string, number | string];
  interval?: number | 'preserveStartEnd';
}) {
  const c = useChartColors();
  const TooltipContent = makeTooltip(labelFormatter ?? ((l) => (xTickFormatter ? xTickFormatter(l) : l)), valueFormatter);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data as object[]} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
        <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
        <XAxis
          dataKey={xKey}
          tickLine={false}
          axisLine={{ stroke: c.axis }}
          tick={axisTick(c)}
          tickFormatter={xTickFormatter}
          interval={interval ?? 'preserveStartEnd'}
          minTickGap={8}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tick={axisTick(c)}
          allowDecimals={false}
          tickFormatter={yTickFormatter}
          domain={yDomain}
          width={44}
        />
        <Tooltip content={TooltipContent} cursor={{ fill: c.grid, opacity: 0.6 }} />
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.name}
            fill={s.color}
            stackId={stacked ? 'stack' : undefined}
            maxBarSize={24}
            radius={!stacked || i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
            stroke={stacked ? c.surface : undefined}
            strokeWidth={stacked ? 2 : 0}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------------------
// Linhas
// ---------------------------------------------------------------------------

export function LinesChart({
  data,
  xKey,
  series,
  xTickFormatter,
  labelFormatter,
  valueFormatter = (v) => v.toLocaleString('pt-BR'),
  yTickFormatter,
  yDomain,
}: {
  data: readonly object[];
  xKey: string;
  series: BarSeries[];
  xTickFormatter?: (v: string) => string;
  labelFormatter?: (v: string) => string;
  valueFormatter?: (v: number, key: string) => string;
  yTickFormatter?: (v: number) => string;
  yDomain?: [number | string, number | string];
}) {
  const c = useChartColors();
  const TooltipContent = makeTooltip(labelFormatter ?? ((l) => (xTickFormatter ? xTickFormatter(l) : l)), valueFormatter);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data as object[]} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={c.grid} />
        <XAxis
          dataKey={xKey}
          tickLine={false}
          axisLine={{ stroke: c.axis }}
          tick={axisTick(c)}
          tickFormatter={xTickFormatter}
          minTickGap={16}
        />
        <YAxis tickLine={false} axisLine={false} tick={axisTick(c)} tickFormatter={yTickFormatter} domain={yDomain} width={44} />
        <Tooltip content={TooltipContent} cursor={{ stroke: c.axis, strokeWidth: 1 }} />
        {series.map((s) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={s.color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            dot={{ r: 4, fill: s.color, stroke: c.surface, strokeWidth: 2 }}
            activeDot={{ r: 5, fill: s.color, stroke: c.surface, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------------------
// Calibração: recordação prevista × observada
// ---------------------------------------------------------------------------

export function CalibrationChart({ data }: { data: { predicted: number; observed: number; n: number }[] }) {
  const c = useChartColors();
  const pts = data.map((d) => ({ x: d.predicted, y: d.observed, n: d.n }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={c.grid} />
        <XAxis
          type="number"
          dataKey="x"
          domain={[0, 1]}
          ticks={[0, 0.25, 0.5, 0.75, 1]}
          tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
          tickLine={false}
          axisLine={{ stroke: c.axis }}
          tick={axisTick(c)}
        />
        <YAxis
          type="number"
          dataKey="y"
          domain={[0, 1]}
          ticks={[0, 0.25, 0.5, 0.75, 1]}
          tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
          tickLine={false}
          axisLine={false}
          tick={axisTick(c)}
          width={44}
        />
        <ZAxis type="number" dataKey="n" range={[64, 260]} />
        <ReferenceLine
          segment={[
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ]}
          stroke={c.axis}
          strokeWidth={1}
          ifOverflow="hidden"
        />
        <Tooltip
          cursor={false}
          content={(p: { active?: boolean; payload?: readonly AnyPayload[] }) => {
            const d = p.payload?.[0]?.payload as { x: number; y: number; n: number } | undefined;
            if (!p.active || !d) return null;
            return (
              <TooltipBox
                title={pluralize(d.n, 'revisão', 'revisões')}
                rows={[
                  { name: 'previsto', value: `${Math.round(d.x * 100)}%`, color: c.axis },
                  { name: 'observado', value: `${Math.round(d.y * 100)}%`, color: c.series1 },
                ]}
              />
            );
          }}
        />
        <Scatter data={pts} fill={c.series1} stroke={c.surface} strokeWidth={2} isAnimationActive={false} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------------------
// Barra horizontal 100% (parte do todo, estágios ordenados)
// ---------------------------------------------------------------------------

export function StackedMeter({
  segments,
  ariaLabel,
}: {
  segments: { label: string; value: number; color: string }[];
  ariaLabel: string;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={ariaLabel}>
        {total === 0 ? (
          <div className="h-full w-full bg-surface-2" />
        ) : (
          segments
            .filter((s) => s.value > 0)
            .map((s) => (
              <div
                key={s.label}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
                title={`${s.label}: ${s.value}`}
              />
            ))
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} aria-hidden />
            <span className="text-muted">{s.label}</span>
            <span className="font-semibold text-fg tabular">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
