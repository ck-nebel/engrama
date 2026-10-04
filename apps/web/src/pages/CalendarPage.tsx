import { addMonths, format, getDay, parseISO, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BarsChart, ChartFrame, useChartColors } from '@/components/charts/charts';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/misc';
import { Badge } from '@/components/ui/badge';
import { QUALITY } from '@/lib/constants';
import { cn, formatPercent, pluralize, shortDate } from '@/lib/format';
import { useCalendar, useDayDetail, useForecast } from '@/lib/queries';
import type { CalendarDay } from '@/lib/types';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Faixas da escala sequencial (quantidade de revisões feitas no dia). */
function heatStep(n: number): number {
  if (n <= 0) return 0;
  if (n < 5) return 1;
  if (n < 10) return 2;
  if (n < 20) return 3;
  if (n < 40) return 4;
  return 5;
}

function DayCell({ day, selected, onSelect }: { day: CalendarDay; selected: boolean; onSelect: () => void }) {
  const c = useChartColors();
  const dayNum = Number(day.date.slice(8));
  const step = heatStep(day.reviews);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${format(parseISO(day.date), "d 'de' MMMM", { locale: ptBR })}: ${
        day.isPast || day.isToday ? (day.reviews === 1 ? '1 revisão feita' : `${day.reviews} revisões feitas`) : ''
      }${day.due ? `, ${day.due === 1 ? '1 agendada' : `${day.due} agendadas`}` : ''}`}
      className={cn(
        'relative flex min-h-[76px] flex-col rounded-xl border p-2 text-left transition-colors sm:min-h-[92px]',
        selected ? 'border-primary ring-2 ring-primary/25' : 'border-line hover:border-primary/40',
        day.isToday ? 'bg-primary-soft/50' : 'bg-surface',
      )}
    >
      <div className="flex items-start justify-between">
        <span
          className={cn('text-sm tabular', day.isToday ? 'font-semibold text-primary' : day.isPast ? 'text-muted' : 'text-fg')}
        >
          {dayNum}
        </span>
        {step > 0 && <span className="h-3 w-3 rounded-[4px]" style={{ background: c.seq[step] }} aria-hidden />}
      </div>
      <div className="mt-auto space-y-0.5 text-[11px] leading-tight sm:text-xs">
        {day.reviews > 0 && <div className="text-muted tabular">{day.reviews === 1 ? '1 feita' : `${day.reviews} feitas`}</div>}
        {day.due > 0 && <div className="font-medium text-primary tabular">{day.due} a revisar</div>}
      </div>
    </button>
  );
}

function DayPanel({ date }: { date: string }) {
  const detail = useDayDetail(date);
  const d = detail.data;
  return (
    <Card>
      <CardHeader
        title={format(parseISO(date), "EEEE, d 'de' MMMM", { locale: ptBR })}
        icon={<CalendarDays className="h-5 w-5" />}
      />
      <CardBody className="space-y-5">
        {detail.isLoading ? (
          <Skeleton className="h-32" />
        ) : !d ? null : d.done.length === 0 && d.scheduled.length === 0 ? (
          <p className="text-sm text-muted">Nada neste dia.</p>
        ) : (
          <>
            {d.scheduled.length > 0 && (
              <div>
                <div className="mb-2 text-sm font-semibold">
                  {pluralize(d.scheduled.length, 'pergunta agendada', 'perguntas agendadas')}
                </div>
                <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                  {d.scheduled.map((s) => (
                    <li key={s.cardId} className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
                      <div className="line-clamp-2 text-fg">{s.question}</div>
                      <div className="mt-0.5 text-xs text-subtle">
                        {s.materialTitle} · {s.topic}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {d.done.length > 0 && (
              <div>
                <div className="mb-2 text-sm font-semibold">{pluralize(d.done.length, 'resposta', 'respostas')}</div>
                <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                  {d.done.map((r, i) => (
                    <li key={`${r.cardId}-${i}`} className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
                      <Badge tone={(r.quality ?? 0) >= 3 ? 'success' : 'danger'} className="mt-0.5 tabular">
                        {r.quality}
                      </Badge>
                      <div className="min-w-0">
                        <div className="line-clamp-2 text-fg">{r.question}</div>
                        <div className="mt-0.5 text-xs text-subtle">
                          {r.materialTitle}
                          {r.isRedrill ? ' · repetição' : ''} · {QUALITY[r.quality ?? 0]?.short}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}

export function CalendarPage() {
  const [cursor, setCursor] = useState(() => new Date());
  const month = format(cursor, 'yyyy-MM');
  const calendar = useCalendar(month);
  const forecast = useForecast(30);
  const c = useChartColors();
  const [selected, setSelected] = useState<string | null>(null);

  const days = calendar.data ?? [];
  const today = days.find((d) => d.isToday)?.date;
  const selectedDate = selected ?? today ?? null;
  const offset = useMemo(() => getDay(parseISO(`${month}-01`)), [month]);
  const monthTotals = useMemo(
    () => ({
      reviews: days.reduce((s, d) => s + d.reviews, 0),
      passed: days.reduce((s, d) => s + d.passed, 0),
      studyDays: days.filter((d) => d.reviews > 0).length,
    }),
    [days],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendário de revisões"
        description="O que você já revisou e o que o algoritmo agendou para os próximos dias."
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card>
          <CardBody>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setCursor(subMonths(cursor, 1))}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <h2 className="min-w-44 text-center text-lg font-semibold capitalize">
                  {format(cursor, 'MMMM yyyy', { locale: ptBR })}
                </h2>
                <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => setCursor(addMonths(cursor, 1))}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setCursor(new Date());
                    setSelected(null);
                  }}
                >
                  Hoje
                </Button>
              </div>
              <div className="text-sm text-muted">
                {pluralize(monthTotals.reviews, 'revisão', 'revisões')} · {pluralize(monthTotals.studyDays, 'dia', 'dias')} com
                estudo · {formatPercent(monthTotals.reviews ? monthTotals.passed / monthTotals.reviews : null)} lembradas
              </div>
            </div>

            {calendar.error ? (
              <ErrorState error={calendar.error} onRetry={() => calendar.refetch()} />
            ) : (
              <div className={cn('transition-opacity', calendar.isFetching && 'opacity-60')}>
                <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-subtle sm:gap-2">
                  {WEEKDAYS.map((w) => (
                    <div key={w}>{w}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {Array.from({ length: offset }, (_, i) => (
                    <div key={`pad-${i}`} />
                  ))}
                  {days.map((d) => (
                    <DayCell key={d.date} day={d} selected={selectedDate === d.date} onSelect={() => setSelected(d.date)} />
                  ))}
                </div>
                <div className="mt-4 flex items-center justify-end gap-2 text-xs text-muted">
                  <span>Revisões feitas: menos</span>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <span key={s} className="h-3 w-3 rounded-[4px]" style={{ background: c.seq[s] }} aria-hidden />
                  ))}
                  <span>mais</span>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
        {selectedDate && <DayPanel date={selectedDate} />}
      </div>

      <ChartFrame
        title="Previsão para os próximos 30 dias"
        description="Revisões que vencem a cada dia se você mantiver o ritmo (atrasadas contam para hoje)"
        height={220}
        empty={forecast.data && forecast.data.every((d) => d.due === 0) ? 'Nenhuma revisão agendada.' : undefined}
        table={{ columns: ['Dia', 'Revisões'], rows: (forecast.data ?? []).map((d) => [shortDate(d.date), d.due]) }}
      >
        <BarsChart
          data={forecast.data ?? []}
          xKey="date"
          series={[{ key: 'due', name: 'revisões', color: c.series1 }]}
          xTickFormatter={shortDate}
        />
      </ChartFrame>
    </div>
  );
}
