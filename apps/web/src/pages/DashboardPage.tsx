import {
  ArrowRight,
  BookOpen,
  Brain,
  ClipboardCheck,
  Flame,
  FlaskConical,
  Gauge,
  Layers,
  Lightbulb,
  Play,
  Plus,
  Target,
  Upload,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { BarsChart, ChartFrame, useChartColors } from '@/components/charts/charts';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, ProgressBar, Skeleton } from '@/components/ui/feedback';
import { PageHeader, StatTile } from '@/components/ui/misc';
import { isStudyBlocked } from '@/lib/access';
import { SCIENCE_TIPS } from '@/lib/constants';
import { firstName, formatDue, formatPercent, greeting, pluralize, weekdayShort, shortDate } from '@/lib/format';
import { useForecast, useMaterials, useMe, useMyTests, useOverview, useStudySummary } from '@/lib/queries';
import { useBeginSession } from './study/useBeginSession';

function TodayCard() {
  const summary = useStudySummary();
  const { begin, isPending } = useBeginSession();
  if (summary.isLoading) return <Skeleton className="h-56" />;
  if (summary.error) return <ErrorState error={summary.error} onRetry={() => summary.refetch()} />;
  const s = summary.data!;
  const total = s.dueCount + s.newToday;
  const doneToday = s.today.answered;

  return (
    <Card className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--app-primary-soft), transparent 70%)' }}
      />
      <CardBody className="relative flex h-full flex-col gap-6 p-6 sm:p-7">
        <div className="flex items-center gap-2 text-sm font-medium text-primary">
          <Brain className="h-4 w-4" /> Sessão de hoje
        </div>
        {total > 0 ? (
          <div>
            <div className="text-5xl font-semibold tracking-tight text-fg">{total}</div>
            <div className="mt-1 text-muted">
              {total === 1 ? 'pergunta esperando por você' : 'perguntas esperando por você'} ·{' '}
              {pluralize(s.dueCount, 'revisão', 'revisões')} e {pluralize(s.newToday, 'nova', 'novas')}
            </div>
          </div>
        ) : (
          <div>
            <div className="text-3xl font-semibold tracking-tight text-fg">
              {s.totalActiveCards === 0 ? 'Vamos começar?' : 'Tudo em dia!'}
            </div>
            <div className="mt-1 text-muted">
              {s.totalActiveCards === 0
                ? 'Adicione um material de estudo para gerar suas primeiras perguntas.'
                : s.nextDueAt
                  ? `Próxima revisão ${formatDue(s.nextDueAt)}. Aproveite para descansar — o espaçamento também faz parte.`
                  : 'Você não tem revisões agendadas.'}
            </div>
          </div>
        )}
        {doneToday > 0 && (
          <div className="max-w-sm">
            <div className="mb-1.5 flex justify-between text-xs text-muted">
              <span>Hoje</span>
              <span className="tabular">
                {doneToday} respondidas · {formatPercent(doneToday ? s.today.passed / doneToday : null)} lembradas
              </span>
            </div>
            <ProgressBar value={doneToday} max={doneToday + total} tone="success" label="Progresso de hoje" />
          </div>
        )}
        <div className="mt-auto flex flex-wrap gap-2">
          {total > 0 ? (
            <Button size="lg" icon={<Play className="h-4 w-4" />} loading={isPending} onClick={() => begin({})}>
              Começar sessão
            </Button>
          ) : s.totalActiveCards === 0 ? (
            <LinkButton to="/materiais/novo" size="lg" icon={<Plus className="h-4 w-4" />}>
              Adicionar material
            </LinkButton>
          ) : (
            <Button size="lg" variant="soft" loading={isPending} onClick={() => begin({ mode: 'practice' })}>
              Fazer prática livre
            </Button>
          )}
          {total > 0 && (
            <LinkButton to="/estudar" size="lg" variant="outline">
              Outras opções
            </LinkButton>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

function TipCard() {
  const tip = useMemo(() => {
    const day = Math.floor(Date.now() / 86_400_000);
    return SCIENCE_TIPS[day % SCIENCE_TIPS.length]!;
  }, []);
  return (
    <Card className="h-full">
      <CardBody className="flex h-full flex-col p-6">
        <div className="flex items-center gap-2 text-sm font-medium text-muted">
          <Lightbulb className="h-4 w-4 text-warning" /> Você sabia?
        </div>
        <div className="mt-4 text-lg font-semibold text-fg">{tip.title}</div>
        <p className="mt-2 text-sm leading-relaxed text-muted">{tip.text}</p>
        <div className="mt-auto pt-4 text-xs text-subtle">{tip.source}</div>
      </CardBody>
    </Card>
  );
}

function Kpis() {
  const ov = useOverview();
  if (ov.isLoading) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
    );
  }
  if (!ov.data) return null;
  const o = ov.data;
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatTile
        label="Sequência"
        icon={<Flame className="h-4 w-4" />}
        value={pluralize(o.streak.current, 'dia', 'dias')}
        hint={`Recorde: ${pluralize(o.streak.longest, 'dia', 'dias')}`}
      />
      <StatTile
        label="Retenção estimada"
        icon={<Gauge className="h-4 w-4" />}
        value={formatPercent(o.retention.now)}
        hint={o.retention.in7d !== null ? `${formatPercent(o.retention.in7d)} em 7 dias sem revisar` : 'Estude para estimar'}
      />
      <StatTile
        label="Acertos (7 dias)"
        icon={<Target className="h-4 w-4" />}
        value={formatPercent(o.accuracy.last7d)}
        hint={pluralize(o.reviews.last7d, 'resposta', 'respostas')}
      />
      <StatTile
        label="Perguntas maduras"
        icon={<Layers className="h-4 w-4" />}
        value={`${o.cards.mature}/${o.cards.active}`}
        hint="Intervalo de 21 dias ou mais"
      />
    </div>
  );
}

function ForecastCard() {
  const fc = useForecast(7);
  const c = useChartColors();
  const data = (fc.data ?? []).map((d) => ({ ...d, label: d.date }));
  const empty = !fc.isLoading && data.every((d) => d.due === 0) ? 'Nenhuma revisão agendada para os próximos 7 dias.' : undefined;
  return (
    <ChartFrame
      title="Revisões nos próximos 7 dias"
      description="Quantas perguntas vencem em cada dia"
      height={200}
      empty={empty}
      table={{ columns: ['Dia', 'Revisões'], rows: data.map((d) => [shortDate(d.date), d.due]) }}
      action={
        <Link to="/calendario" className="rounded-lg px-2 py-1 text-xs font-medium text-primary hover:bg-primary-soft">
          Calendário
        </Link>
      }
    >
      <BarsChart
        data={data}
        xKey="label"
        series={[{ key: 'due', name: 'revisões', color: c.series1 }]}
        xTickFormatter={(v) => weekdayShort(v)}
        labelFormatter={(v) => shortDate(v)}
        interval={0}
      />
    </ChartFrame>
  );
}

function MaterialsCard() {
  const materials = useMaterials();
  const items = (materials.data ?? []).slice(0, 4);
  return (
    <Card>
      <CardHeader
        title="Seus materiais"
        icon={<BookOpen className="h-5 w-5" />}
        action={
          <Link to="/materiais" className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Ver todos <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />
      <CardBody className="pt-3">
        {materials.isLoading ? (
          <Skeleton className="h-32" />
        ) : items.length === 0 ? (
          <p className="text-sm text-muted">Nenhum material ainda.</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((m) => (
              <li key={m.id}>
                <Link to={`/materiais/${m.id}`} className="flex items-center gap-4 py-3 hover:opacity-80">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-fg">{m.title}</div>
                    <div className="text-xs text-muted">
                      {pluralize(m.stats.active, 'pergunta', 'perguntas')}
                      {m.stats.dueNow > 0 && <span className="text-primary"> · {m.stats.dueNow} para revisar</span>}
                    </div>
                  </div>
                  <div className="w-24 shrink-0">
                    <div className="mb-1 text-right text-xs text-muted tabular">{formatPercent(m.stats.estimatedRetention)}</div>
                    <ProgressBar value={m.stats.estimatedRetention ?? 0} label={`Retenção estimada de ${m.title}`} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function Onboarding() {
  const steps = [
    {
      icon: <Upload className="h-5 w-5" />,
      title: '1. Envie seu material',
      text: 'Cole um texto ou envie PDF, DOCX ou TXT das suas aulas.',
    },
    {
      icon: <Brain className="h-5 w-5" />,
      title: '2. A IA cria as perguntas',
      text: 'Em vários níveis da Taxonomia de Bloom, fiéis ao seu texto.',
    },
    {
      icon: <Play className="h-5 w-5" />,
      title: '3. Revise no momento certo',
      text: 'Sessões curtas, intercaladas e agendadas pelo SM-2.',
    },
  ];
  return (
    <Card>
      <CardBody className="grid gap-6 p-6 md:grid-cols-3">
        {steps.map((s) => (
          <div key={s.title} className="flex gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              {s.icon}
            </div>
            <div>
              <div className="font-semibold text-fg">{s.title}</div>
              <div className="text-sm text-muted">{s.text}</div>
            </div>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

/** Início para o grupo de controle: sem sessões, estatísticas nem dicas de estudo (que seriam uma intervenção). */
function ControlGroupCard() {
  return (
    <Card>
      <CardBody className="flex flex-col gap-4 p-6 sm:p-7">
        <div className="flex items-center gap-2 text-sm font-medium text-primary">
          <FlaskConical className="h-4 w-4" /> Pesquisa
        </div>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-fg">Você está no grupo de controle</h2>
          <p className="mt-1 max-w-2xl text-muted">
            Durante a pesquisa, estude o seu material com os métodos que você já costuma usar. Pela plataforma, você só responde
            aos testes solicitados pelo pesquisador. Ao final do estudo, o acesso completo poderá ser liberado.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/testes" icon={<ClipboardCheck className="h-4 w-4" />}>
            Ver meus testes
          </LinkButton>
          <LinkButton to="/materiais" variant="outline" icon={<BookOpen className="h-4 w-4" />}>
            Meus materiais
          </LinkButton>
        </div>
      </CardBody>
    </Card>
  );
}

export function DashboardPage() {
  const me = useMe();
  const materials = useMaterials();
  const tests = useMyTests();
  const pending = tests.data?.filter((t) => t.available) ?? [];
  const noMaterials = materials.data?.length === 0;
  const blocked = isStudyBlocked(me.data);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting()}, ${firstName(me.data?.name ?? '')}!`}
        description={blocked ? 'Obrigado por participar da pesquisa.' : 'Veja o que há para revisar hoje.'}
      />

      {pending.length > 0 && (
        <Alert
          tone="warning"
          title={
            pending.length === 1
              ? 'Há um teste de pesquisa aguardando você'
              : `Há ${pending.length} testes de pesquisa aguardando você`
          }
          action={
            <LinkButton to="/testes" size="sm" variant="outline" icon={<ClipboardCheck className="h-4 w-4" />}>
              Responder
            </LinkButton>
          }
        />
      )}

      {blocked ? (
        <ControlGroupCard />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <TodayCard />
          </div>
          <TipCard />
        </div>
      )}

      {blocked ? null : noMaterials ? (
        <Onboarding />
      ) : (
        <>
          <Kpis />
          <div className="grid gap-4 lg:grid-cols-2">
            <ForecastCard />
            <MaterialsCard />
          </div>
        </>
      )}
    </div>
  );
}
