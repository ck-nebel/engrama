import { CircleCheck, CircleX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BarsChart, CalibrationChart, ChartFrame, LinesChart, StackedMeter, useChartColors } from '@/components/charts/charts';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/form';
import { PageHeader, StatTile } from '@/components/ui/misc';
import { BLOOM, DIFFICULTY_LABELS, MATURITY, QUALITY, QUESTION_TYPE } from '@/lib/constants';
import { formatDuration, formatNumber, formatPercent, pluralize, shortDate } from '@/lib/format';
import { useBreakdown, useCalibration, useHistory, useIntervals, useOverview } from '@/lib/queries';
import type { BloomLevel, QuestionType } from '@/lib/types';

export function ProgressPage() {
  const [period, setPeriod] = useState<'30' | '90'>('30');
  const days = Number(period);
  const overview = useOverview();
  const history = useHistory(days);
  const breakdown = useBreakdown();
  const intervals = useIntervals(days === 30 ? 8 : 16);
  const calibration = useCalibration();
  const c = useChartColors();

  const hist = useMemo(() => (history.data ?? []).map((d) => ({ ...d, failed: d.reviews - d.passed })), [history.data]);
  const periodTotals = useMemo(() => {
    const reviews = hist.reduce((s, d) => s + d.reviews, 0);
    const passed = hist.reduce((s, d) => s + d.passed, 0);
    const timeMs = hist.reduce((s, d) => s + d.timeMs, 0);
    const studyDays = hist.filter((d) => d.reviews + d.redrills + d.practice > 0).length;
    return { reviews, passed, timeMs, studyDays };
  }, [hist]);

  const bloomData = useMemo(
    () =>
      (breakdown.data?.byBloom ?? []).map((r) => ({
        label: BLOOM[r.key as BloomLevel]?.label ?? r.key,
        accuracy: r.accuracy ?? 0,
        reviews: r.reviews,
      })),
    [breakdown.data],
  );
  const difficultyData = useMemo(
    () =>
      (breakdown.data?.byDifficulty ?? []).map((r) => ({
        label: `${r.key} · ${DIFFICULTY_LABELS[Number(r.key)] ?? ''}`,
        short: r.key,
        accuracy: r.accuracy ?? 0,
        reviews: r.reviews,
      })),
    [breakdown.data],
  );
  const qualityData = useMemo(
    () => (breakdown.data?.qualityHistogram ?? []).map((n, q) => ({ label: `${q} ${QUALITY[q]!.short}`, n })),
    [breakdown.data],
  );
  const intervalWeekly = useMemo(
    () =>
      (intervals.data?.weekly ?? []).map((w) => ({
        week: w.week,
        avg: Math.round(w.avgInterval * 10) / 10,
        median: Math.round(w.medianInterval * 10) / 10,
      })),
    [intervals.data],
  );

  if (overview.error) return <ErrorState error={overview.error} onRetry={() => overview.refetch()} />;
  const o = overview.data;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const noReviews = (o?.reviews.total ?? 0) === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Progresso"
        description="Como a sua memória está evoluindo — os mesmos indicadores usados na avaliação da plataforma."
        actions={
          <Segmented
            ariaLabel="Período"
            value={period}
            onChange={setPeriod}
            options={[
              { value: '30', label: '30 dias' },
              { value: '90', label: '90 dias' },
            ]}
          />
        }
      />

      {!o ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatTile
            label="Revisões"
            value={formatNumber(periodTotals.reviews)}
            hint={`em ${pluralize(periodTotals.studyDays, 'dia', 'dias')} de estudo`}
          />
          <StatTile
            label="Lembradas"
            value={formatPercent(periodTotals.reviews ? periodTotals.passed / periodTotals.reviews : null)}
            hint="Respostas com nota ≥ 3"
          />
          <StatTile
            label="Retenção observada"
            value={formatPercent(o.observedRetention30d)}
            hint="Acertos em revisões (30 dias)"
          />
          <StatTile
            label="Pontualidade"
            value={formatPercent(o.adherence.onTimeRate)}
            hint={
              o.adherence.avgDaysLate !== null
                ? `Atraso médio: ${formatNumber(o.adherence.avgDaysLate, 1)} dia(s)`
                : 'Revisões feitas no dia agendado'
            }
          />
          <StatTile
            label="Tempo respondendo"
            value={formatDuration(periodTotals.timeMs)}
            hint={`Total: ${formatDuration(o.studyTimeMs.total)}`}
          />
        </div>
      )}

      <ChartFrame
        title="Revisões por dia"
        description="Respostas da primeira tentativa, sem contar repetições do mesmo dia"
        height={240}
        empty={noReviews ? 'Ainda não há revisões. Faça sua primeira sessão!' : undefined}
        legend={[
          { label: 'Lembrou (nota ≥ 3)', color: c.good, icon: <CircleCheck className="h-3.5 w-3.5 text-success" aria-hidden /> },
          { label: 'Esqueceu (nota < 3)', color: c.critical, icon: <CircleX className="h-3.5 w-3.5 text-danger" aria-hidden /> },
        ]}
        table={{
          columns: ['Dia', 'Lembrou', 'Esqueceu', 'Novas'],
          rows: hist.map((d) => [shortDate(d.date), d.passed, d.failed, d.newCards]),
        }}
      >
        <BarsChart
          data={hist}
          xKey="date"
          stacked
          series={[
            { key: 'passed', name: 'lembrou', color: c.good },
            { key: 'failed', name: 'esqueceu', color: c.critical },
          ]}
          xTickFormatter={shortDate}
        />
      </ChartFrame>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Retenção estimada"
            description="Probabilidade média de lembrar as perguntas já estudadas (curva de esquecimento do FSRS)"
          />
          <CardBody className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Agora', v: o?.retention.now },
                { label: 'Em 7 dias', v: o?.retention.in7d },
                { label: 'Em 30 dias', v: o?.retention.in30d },
              ].map((x) => (
                <div key={x.label} className="rounded-xl bg-surface-2 p-3">
                  <div className="text-xs text-muted">{x.label}</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight">{formatPercent(x.v ?? null)}</div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted">
              As projeções supõem que você não revise nada até lá — é por isso que as revisões espaçadas existem.
            </p>
            <div>
              <div className="mb-2 text-sm font-semibold text-fg">Estágio das perguntas</div>
              <StackedMeter
                ariaLabel="Perguntas por estágio"
                segments={[
                  { label: MATURITY.new.label, value: o?.cards.new ?? 0, color: c.ord[0] },
                  { label: MATURITY.learning.label, value: o?.cards.learning ?? 0, color: c.ord[1] },
                  { label: MATURITY.young.label, value: o?.cards.young ?? 0, color: c.ord[2] },
                  { label: MATURITY.mature.label, value: o?.cards.mature ?? 0, color: c.ord[3] },
                ]}
              />
            </div>
          </CardBody>
        </Card>

        <ChartFrame
          title="A estimativa acerta?"
          description="Cada ponto agrupa revisões pela chance prevista de lembrar; quanto mais perto da diagonal, melhor a previsão"
          height={260}
          empty={
            (calibration.data ?? []).length === 0 ? 'Aparece depois das primeiras revisões de perguntas já estudadas.' : undefined
          }
          table={{
            columns: ['Previsto', 'Observado', 'Revisões'],
            rows: (calibration.data ?? []).map((b) => [pct(b.predicted), pct(b.observed), b.n]),
          }}
        >
          <CalibrationChart data={calibration.data ?? []} />
        </ChartFrame>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartFrame
          title="Acertos por nível de Bloom"
          description="Proporção de respostas lembradas em cada nível cognitivo"
          height={240}
          empty={bloomData.length === 0 ? 'Sem dados ainda.' : undefined}
          table={{
            columns: ['Nível', 'Lembradas', 'Respostas'],
            rows: bloomData.map((b) => [b.label, pct(b.accuracy), b.reviews]),
          }}
        >
          <BarsChart
            data={bloomData}
            xKey="label"
            series={[{ key: 'accuracy', name: 'lembradas', color: c.series1 }]}
            valueFormatter={(v) => pct(v)}
            yTickFormatter={(v) => pct(v)}
            yDomain={[0, 1]}
            interval={0}
          />
        </ChartFrame>
        <ChartFrame
          title="Acertos por dificuldade"
          description="Dificuldade estimada pelo gerador (1 = muito fácil, 5 = muito difícil)"
          height={240}
          empty={difficultyData.length === 0 ? 'Sem dados ainda.' : undefined}
          table={{
            columns: ['Dificuldade', 'Lembradas', 'Respostas'],
            rows: difficultyData.map((b) => [b.label, pct(b.accuracy), b.reviews]),
          }}
        >
          <BarsChart
            data={difficultyData}
            xKey="short"
            series={[{ key: 'accuracy', name: 'lembradas', color: c.series1 }]}
            valueFormatter={(v) => pct(v)}
            yTickFormatter={(v) => pct(v)}
            labelFormatter={(l, p) => String(p?.label ?? l)}
            yDomain={[0, 1]}
            interval={0}
          />
        </ChartFrame>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartFrame
          title="Evolução dos intervalos"
          description="Intervalo agendado após cada revisão, por semana — cresce à medida que a memória se consolida"
          height={240}
          empty={intervalWeekly.length === 0 ? 'Sem dados ainda.' : undefined}
          legend={[
            { label: 'Média', color: c.series1, shape: 'line' },
            { label: 'Mediana', color: c.series2, shape: 'line' },
          ]}
          table={{
            columns: ['Semana de', 'Média (dias)', 'Mediana (dias)'],
            rows: intervalWeekly.map((w) => [shortDate(w.week), w.avg, w.median]),
          }}
        >
          <LinesChart
            data={intervalWeekly}
            xKey="week"
            series={[
              { key: 'avg', name: 'média', color: c.series1 },
              { key: 'median', name: 'mediana', color: c.series2 },
            ]}
            xTickFormatter={shortDate}
            valueFormatter={(v) => `${formatNumber(v, 1)} dias`}
          />
        </ChartFrame>
        <ChartFrame
          title="Distribuição dos intervalos atuais"
          description={
            intervals.data?.avgEase
              ? `Fator de facilidade médio: ${formatNumber(intervals.data.avgEase, 2)}`
              : 'Perguntas já estudadas'
          }
          height={240}
          empty={(intervals.data?.distribution ?? []).every((d) => d.count === 0) ? 'Sem dados ainda.' : undefined}
          table={{
            columns: ['Intervalo', 'Perguntas'],
            rows: (intervals.data?.distribution ?? []).map((d) => [d.bucket, d.count]),
          }}
        >
          <BarsChart
            data={intervals.data?.distribution ?? []}
            xKey="bucket"
            series={[{ key: 'count', name: 'perguntas', color: c.series1 }]}
            interval={0}
          />
        </ChartFrame>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartFrame
          title="Distribuição das notas"
          description="Autoavaliação na escala do SM-2 (primeira tentativa)"
          height={220}
          empty={noReviews ? 'Sem dados ainda.' : undefined}
          table={{ columns: ['Nota', 'Respostas'], rows: qualityData.map((q) => [q.label, q.n]) }}
        >
          <BarsChart data={qualityData} xKey="label" series={[{ key: 'n', name: 'respostas', color: c.series1 }]} interval={0} />
        </ChartFrame>
        <Card>
          <CardHeader title="Por tipo de pergunta" description="Correção automática e autoavaliação" />
          <CardBody>
            {(breakdown.data?.byType ?? []).length === 0 ? (
              <p className="text-sm text-muted">Sem dados ainda.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="pb-2 font-medium">Tipo</th>
                    <th className="pb-2 text-right font-medium">Respostas</th>
                    <th className="pb-2 text-right font-medium">Lembradas</th>
                    <th className="pb-2 text-right font-medium">Tempo médio</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {breakdown.data!.byType.map((r) => (
                    <tr key={r.key} className="border-t border-line">
                      <td className="py-2">{QUESTION_TYPE[r.key as QuestionType]?.label ?? r.key}</td>
                      <td className="py-2 text-right">{r.reviews}</td>
                      <td className="py-2 text-right">{formatPercent(r.accuracy)}</td>
                      <td className="py-2 text-right">{r.avgResponseMs ? formatDuration(r.avgResponseMs) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
