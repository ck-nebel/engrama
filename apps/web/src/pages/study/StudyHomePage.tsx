import { CalendarCheck, Dumbbell, FlaskConical, History, Layers, Play, Shuffle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Checkbox, Segmented } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/misc';
import { isStudyBlocked } from '@/lib/access';
import { formatDateTime, formatDue, formatPercent, pluralize } from '@/lib/format';
import { useMaterials, useMe, useRecentSessions, useStudySummary } from '@/lib/queries';
import { useBeginSession } from './useBeginSession';

export function StudyHomePage() {
  const me = useMe();
  const summary = useStudySummary();
  const materials = useMaterials();
  const sessions = useRecentSessions();
  const { begin, isPending } = useBeginSession();
  const [selected, setSelected] = useState<string[]>([]);
  const [practiceSize, setPracticeSize] = useState<'10' | '20' | '30'>('20');

  const studyable = useMemo(() => (materials.data ?? []).filter((m) => m.stats.active > 0), [materials.data]);
  const s = summary.data;
  const total = (s?.dueCount ?? 0) + (s?.newToday ?? 0);

  if (isStudyBlocked(me.data)) {
    return (
      <div>
        <PageHeader title="Estudar" />
        <Card>
          <EmptyState
            icon={<FlaskConical className="h-6 w-6" />}
            title="Área indisponível para o grupo de controle"
            description="Durante a pesquisa, estude com os seus métodos habituais. As sessões de estudo são usadas apenas pelo grupo experimental."
            action={
              <LinkButton to="/testes" variant="outline">
                Ver meus testes
              </LinkButton>
            }
          />
        </Card>
      </div>
    );
  }

  if (materials.data && materials.data.length === 0) {
    return (
      <div>
        <PageHeader title="Estudar" />
        <Card>
          <EmptyState
            icon={<Layers className="h-6 w-6" />}
            title="Nada para estudar ainda"
            description="Adicione um material para que a plataforma gere as suas perguntas."
            action={<LinkButton to="/materiais/novo">Adicionar material</LinkButton>}
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Estudar"
        description="Escolha como praticar. Em todas as opções, as perguntas de conteúdos diferentes vêm misturadas."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Sessão do dia"
            description="Revisões agendadas pelo SM-2 e perguntas novas, intercaladas."
            icon={<CalendarCheck className="h-5 w-5" />}
          />
          <CardBody>
            {summary.isLoading ? (
              <Skeleton className="h-24" />
            ) : (
              <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex gap-8">
                  <div>
                    <div className="text-4xl font-semibold tracking-tight">{s?.dueCount ?? 0}</div>
                    <div className="text-sm text-muted">revisões</div>
                  </div>
                  <div>
                    <div className="text-4xl font-semibold tracking-tight">{s?.newToday ?? 0}</div>
                    <div className="text-sm text-muted">novas</div>
                  </div>
                  {(s?.dueTotal ?? 0) > (s?.dueCount ?? 0) && (
                    <div>
                      <div className="text-4xl font-semibold tracking-tight text-subtle">
                        {(s?.dueTotal ?? 0) - (s?.dueCount ?? 0)}
                      </div>
                      <div className="text-sm text-muted">acima do limite diário</div>
                    </div>
                  )}
                </div>
                {total > 0 ? (
                  <Button size="lg" icon={<Play className="h-4 w-4" />} loading={isPending} onClick={() => begin({})}>
                    Começar ({total})
                  </Button>
                ) : (
                  <div className="text-sm text-muted">
                    Tudo em dia.{s?.nextDueAt ? ` Próxima revisão ${formatDue(s.nextDueAt)}.` : ''}
                  </div>
                )}
              </div>
            )}
            <p className="mt-5 flex items-start gap-2 text-xs text-muted">
              <Shuffle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Limites diários: {me.data?.newCardsPerDay} novas e {me.data?.maxReviewsPerDay} revisões — ajuste em{' '}
              <Link to="/configuracoes" className="underline">
                Configurações
              </Link>
              .
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Prática livre"
            description="Treino extra com as perguntas que você mais tende a esquecer. Não altera o agendamento."
            icon={<Dumbbell className="h-5 w-5" />}
          />
          <CardBody className="space-y-4">
            <Segmented
              ariaLabel="Quantidade de perguntas"
              value={practiceSize}
              onChange={setPracticeSize}
              options={[
                { value: '10', label: '10' },
                { value: '20', label: '20' },
                { value: '30', label: '30' },
              ]}
            />
            <Button
              variant="soft"
              className="w-full"
              loading={isPending}
              onClick={() => begin({ mode: 'practice', limit: Number(practiceSize) })}
            >
              Praticar
            </Button>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Escolher materiais"
          description="Estude só alguns materiais — por exemplo, antes de uma prova."
          icon={<Layers className="h-5 w-5" />}
        />
        <CardBody>
          {materials.isLoading ? (
            <Skeleton className="h-24" />
          ) : (
            <>
              <ul className="grid gap-2 md:grid-cols-2">
                {studyable.map((m) => (
                  <li key={m.id} className="rounded-xl border border-line px-3 py-2.5">
                    <Checkbox
                      checked={selected.includes(m.id)}
                      onChange={(v) => setSelected((list) => (v ? [...list, m.id] : list.filter((x) => x !== m.id)))}
                      label={m.title}
                      description={
                        <span className="flex flex-wrap gap-x-3">
                          <span>{pluralize(m.stats.dueNow, 'para revisar', 'para revisar')}</span>
                          <span>{pluralize(m.stats.new, 'nova', 'novas')}</span>
                          <span>retenção {formatPercent(m.stats.estimatedRetention)}</span>
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button disabled={selected.length === 0} loading={isPending} onClick={() => begin({ materialIds: selected })}>
                  Revisar selecionados
                </Button>
                <Button
                  variant="outline"
                  disabled={selected.length === 0}
                  loading={isPending}
                  onClick={() => begin({ mode: 'practice', materialIds: selected })}
                >
                  Prática livre com selecionados
                </Button>
              </div>
            </>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Sessões recentes" icon={<History className="h-5 w-5" />} />
        <CardBody>
          {sessions.isLoading ? (
            <Skeleton className="h-24" />
          ) : (sessions.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">Nenhuma sessão ainda.</p>
          ) : (
            <ul className="divide-y divide-line">
              {sessions.data!.slice(0, 8).map((ss) => (
                <li key={ss.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-fg">{formatDateTime(ss.startedAt)}</div>
                    <div className="text-xs text-muted">
                      {ss.mode === 'practice' ? 'Prática livre' : 'Sessão agendada'} ·{' '}
                      {pluralize(ss.answered, 'resposta', 'respostas')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {ss.answered > 0 && <Badge tone="neutral">{formatPercent(ss.passed / ss.answered)} lembradas</Badge>}
                    {!ss.endedAt && ss.answered < ss.cardsPlanned && (
                      <LinkButton to={`/estudar/sessao/${ss.id}`} size="sm" variant="outline">
                        Continuar
                      </LinkButton>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
