import { ArrowLeft, FileText, ListChecks, Pencil, Play, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { CardEditor } from '@/components/CardEditor';
import { FlagModal } from '@/components/FlagModal';
import { StackedMeter, useChartColors } from '@/components/charts/charts';
import { GenerationForm, defaultGenerationValues, validateGeneration, type GenerationValues } from '@/components/GenerationForm';
import { QuestionItem } from '@/components/QuestionItem';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, EmptyState, ErrorState, PageLoader, ProgressBar, Skeleton } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { StatTile, Tabs } from '@/components/ui/misc';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { isStudyBlocked } from '@/lib/access';
import { BLOOM, BLOOM_ORDER, MATURITY, QUESTION_TYPE, REJECTION_LABELS } from '@/lib/constants';
import { formatDateTime, formatDuration, formatNumber, formatPercent, pluralize } from '@/lib/format';
import {
  useBulkCards,
  useCardAction,
  useCards,
  useDeleteCard,
  useDeleteMaterial,
  useGenerate,
  useMaterial,
  useMe,
  useUpdateCard,
  useUpdateMaterial,
} from '@/lib/queries';
import type { Card as CardType, GenerationJob, MaterialDetail, QuestionType } from '@/lib/types';
import { useBeginSession } from '../study/useBeginSession';

type Tab = 'questions' | 'text' | 'jobs';

function JobProgress({ job }: { job: GenerationJob }) {
  const pct = job.chunksTotal > 0 ? job.chunksDone / job.chunksTotal : 0;
  return (
    <Card className="border-primary/30 bg-primary-soft/40">
      <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-fg">
          <Sparkles className="h-5 w-5 animate-pulse" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-fg">Gerando perguntas…</div>
          <div className="text-sm text-muted">
            {job.provider === 'demo' ? 'Modo demonstração' : `${job.model}`} · {job.questionsCreated} criadas até agora
            {job.chunksTotal > 1 && ` · parte ${Math.min(job.chunksDone + 1, job.chunksTotal)} de ${job.chunksTotal}`}
          </div>
          <ProgressBar
            className="mt-2"
            value={job.status === 'queued' ? 0.05 : Math.max(0.1, pct)}
            label="Progresso da geração"
          />
        </div>
      </CardBody>
    </Card>
  );
}

function GenerateModal({ detail, open, onClose }: { detail: MaterialDetail; open: boolean; onClose: () => void }) {
  const [v, setV] = useState<GenerationValues>(defaultGenerationValues(detail.suggestedQuestionCount));
  const [error, setError] = useState<string | null>(null);
  const generate = useGenerate(detail.material.id);
  const toast = useToast();
  useEffect(() => {
    if (open) {
      setV(defaultGenerationValues(detail.suggestedQuestionCount));
      setError(null);
    }
  }, [open, detail.suggestedQuestionCount]);

  const submit = () => {
    const err = validateGeneration(v);
    if (err) return setError(err);
    generate.mutate(v, {
      onSuccess: () => {
        toast.info('Geração iniciada. As novas perguntas aparecerão aqui.');
        onClose();
      },
      onError: (e) => setError(errorMessage(e)),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Gerar mais perguntas"
      description="Perguntas repetidas em relação às existentes são descartadas automaticamente."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button icon={<Sparkles className="h-4 w-4" />} loading={generate.isPending} onClick={submit}>
            Gerar
          </Button>
        </>
      }
    >
      <GenerationForm value={v} onChange={setV} />
      {error && (
        <Alert tone="danger" className="mt-4">
          {error}
        </Alert>
      )}
    </Modal>
  );
}

function EditMaterialModal({ detail, open, onClose }: { detail: MaterialDetail; open: boolean; onClose: () => void }) {
  const m = detail.material;
  const [title, setTitle] = useState(m.title);
  const [subject, setSubject] = useState(m.subject ?? '');
  const [content, setContent] = useState(m.content);
  const update = useUpdateMaterial(m.id);
  const toast = useToast();
  useEffect(() => {
    if (open) {
      setTitle(m.title);
      setSubject(m.subject ?? '');
      setContent(m.content);
    }
  }, [open, m]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Editar material"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={update.isPending}
            onClick={() =>
              update.mutate(
                { title, subject: subject || null, content: content !== m.content ? content : undefined },
                {
                  onSuccess: () => {
                    toast.success('Material atualizado.');
                    onClose();
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                },
              )
            }
          >
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <Field label="Título">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Disciplina">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
        </div>
        <Field label="Texto" hint="Alterar o texto não modifica as perguntas já geradas.">
          <Textarea rows={14} value={content} onChange={(e) => setContent(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function QuestionsTab({ detail }: { detail: MaterialDetail }) {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [bloom, setBloom] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<CardType | null | 'new'>(null);
  const [flagging, setFlagging] = useState<CardType | null>(null);
  const [deleting, setDeleting] = useState<CardType | null>(null);
  const toast = useToast();
  const cards = useCards({
    materialId: detail.material.id,
    q: q || undefined,
    type: type || undefined,
    bloomLevel: bloom || undefined,
    status: status === 'active' || status === 'suspended' ? status : undefined,
    flagged: status === 'flagged' ? true : undefined,
    state: status === 'new' || status === 'due' ? status : undefined,
    sort: 'created',
    limit: 500,
  });
  const update = useUpdateCard();
  const action = useCardAction();
  const del = useDeleteCard();
  const bulk = useBulkCards();

  const run = (p: Promise<unknown>, msg: string) =>
    p.then(() => toast.success(msg)).catch((e: unknown) => toast.error(errorMessage(e)));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar nas perguntas"
            className="pl-9"
            aria-label="Buscar nas perguntas"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex">
          <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filtrar por tipo" className="lg:w-44">
            <option value="">Todos os tipos</option>
            {(Object.keys(QUESTION_TYPE) as QuestionType[]).map((t) => (
              <option key={t} value={t}>
                {QUESTION_TYPE[t].label}
              </option>
            ))}
          </Select>
          <Select value={bloom} onChange={(e) => setBloom(e.target.value)} aria-label="Filtrar por nível" className="lg:w-44">
            <option value="">Todos os níveis</option>
            {BLOOM_ORDER.map((l) => (
              <option key={l} value={l}>
                {BLOOM[l].label}
              </option>
            ))}
          </Select>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filtrar por situação"
            className="lg:w-40"
          >
            <option value="">Todas</option>
            <option value="new">Novas</option>
            <option value="due">Para revisar</option>
            <option value="active">Ativas</option>
            <option value="suspended">Suspensas</option>
            <option value="flagged">Sinalizadas</option>
          </Select>
        </div>
        <Button variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>
          Adicionar
        </Button>
      </div>

      {cards.isLoading ? (
        <Skeleton className="h-64" />
      ) : cards.error ? (
        <ErrorState error={cards.error} onRetry={() => cards.refetch()} />
      ) : cards.data!.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ListChecks className="h-6 w-6" />}
            title={detail.stats.total === 0 ? 'Ainda não há perguntas' : 'Nenhuma pergunta com esses filtros'}
            description={detail.stats.total === 0 ? 'Gere perguntas com a IA ou adicione as suas.' : undefined}
          />
        </Card>
      ) : (
        <>
          <div className="flex items-center justify-between text-sm text-muted">
            <span>{pluralize(cards.data!.total, 'pergunta', 'perguntas')}</span>
            {status === 'flagged' && cards.data!.items.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void run(
                    bulk.mutateAsync({ ids: cards.data!.items.map((c) => c.id), action: 'suspend' }),
                    'Perguntas suspensas.',
                  )
                }
              >
                Suspender todas
              </Button>
            )}
          </div>
          <ul className="space-y-2">
            {cards.data!.items.map((c) => (
              <QuestionItem
                key={c.id}
                card={c}
                onEdit={() => setEditing(c)}
                onFlag={() => setFlagging(c)}
                onUnflag={() => void run(action.mutateAsync({ id: c.id, action: 'unflag' }), 'Sinalização removida.')}
                onToggleStatus={() =>
                  void run(
                    update.mutateAsync({ id: c.id, status: c.status === 'active' ? 'suspended' : 'active' }),
                    c.status === 'active' ? 'Pergunta suspensa.' : 'Pergunta reativada.',
                  )
                }
                onReset={() => void run(action.mutateAsync({ id: c.id, action: 'reset' }), 'Progresso reiniciado.')}
                onDelete={() => setDeleting(c)}
              />
            ))}
          </ul>
        </>
      )}

      <CardEditor
        open={editing !== null}
        onClose={() => setEditing(null)}
        card={editing && editing !== 'new' ? editing : undefined}
        materialId={detail.material.id}
      />
      <FlagModal cardId={flagging?.id ?? null} onClose={() => setFlagging(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Excluir pergunta?"
        description="O histórico de revisões desta pergunta também será excluído."
        confirmLabel="Excluir"
        loading={del.isPending}
        onConfirm={() =>
          deleting &&
          del.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Pergunta excluída.');
              setDeleting(null);
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
    </div>
  );
}

function JobsTab({ jobs }: { jobs: GenerationJob[] }) {
  if (jobs.length === 0) return <p className="text-sm text-muted">Nenhuma geração ainda.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="bg-surface-2 text-xs text-muted">
          <tr>
            <th className="px-4 py-2.5 font-medium">Quando</th>
            <th className="px-4 py-2.5 font-medium">Situação</th>
            <th className="px-4 py-2.5 font-medium">Modelo</th>
            <th className="px-4 py-2.5 font-medium">Pedidas / criadas</th>
            <th className="px-4 py-2.5 font-medium">Descartadas</th>
            <th className="px-4 py-2.5 font-medium">Dificuldade</th>
            <th className="px-4 py-2.5 font-medium">Tokens</th>
            <th className="px-4 py-2.5 font-medium">Tempo</th>
          </tr>
        </thead>
        <tbody className="tabular">
          {jobs.map((j) => (
            <tr key={j.id} className="border-t border-line align-top">
              <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(j.createdAt)}</td>
              <td className="px-4 py-3">
                <Badge tone={j.status === 'succeeded' ? 'success' : j.status === 'failed' ? 'danger' : 'info'}>
                  {{ queued: 'Na fila', running: 'Gerando', succeeded: 'Concluída', failed: 'Falhou' }[j.status]}
                </Badge>
                {j.error && <div className="mt-1 max-w-xs text-xs text-muted">{j.error}</div>}
              </td>
              <td className="px-4 py-3">
                <div>{j.provider === 'demo' ? 'Demonstração' : j.model}</div>
                <div className="text-xs text-subtle">prompt {j.promptVersion}</div>
              </td>
              <td className="px-4 py-3">
                {j.params.count} / {j.questionsCreated}
              </td>
              <td className="px-4 py-3">
                {j.questionsRejected}
                {Object.entries(j.rejectionReasons).length > 0 && (
                  <div className="text-xs text-subtle">
                    {Object.entries(j.rejectionReasons)
                      .map(([k, n]) => `${REJECTION_LABELS[k] ?? k}: ${n}`)
                      .join(' · ')}
                  </div>
                )}
              </td>
              <td className="px-4 py-3">
                {
                  { auto: 'Automática', easier: 'Mais fácil', standard: 'Padrão', harder: 'Mais difícil' }[
                    j.params.resolvedDifficulty ?? j.params.difficulty
                  ]
                }
                {j.params.difficulty === 'auto' && <div className="text-xs text-subtle">adaptativa</div>}
              </td>
              <td className="px-4 py-3">{formatNumber(j.inputTokens + j.outputTokens)}</td>
              <td className="px-4 py-3">{j.latencyMs ? formatDuration(j.latencyMs) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MaterialDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [poll, setPoll] = useState(false);
  const detail = useMaterial(id, poll);
  const [tab, setTab] = useState<Tab>('questions');
  const [generateOpen, setGenerateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const del = useDeleteMaterial();
  const { begin, isPending } = useBeginSession();
  const c = useChartColors();
  const me = useMe();
  const blocked = isStudyBlocked(me.data);

  const running = detail.data?.jobs.find((j) => j.status === 'queued' || j.status === 'running');
  const lastJob = detail.data?.jobs[0];
  const prevRunning = useRef<string | null>(null);

  useEffect(() => {
    setPoll(Boolean(running));
    if (running) prevRunning.current = running.id;
    else if (prevRunning.current && lastJob && lastJob.id === prevRunning.current) {
      if (lastJob.status === 'succeeded')
        toast.success(`${pluralize(lastJob.questionsCreated, 'pergunta criada', 'perguntas criadas')}!`);
      else if (lastJob.status === 'failed') toast.error(lastJob.error ?? 'A geração falhou.');
      prevRunning.current = null;
    }
  }, [running, lastJob, toast]);

  const maturitySegments = useMemo(() => {
    const s = detail.data?.stats;
    if (!s) return [];
    return [
      { label: MATURITY.new.label, value: s.new, color: c.ord[0] },
      { label: MATURITY.learning.label, value: s.learning, color: c.ord[1] },
      { label: MATURITY.young.label, value: s.young, color: c.ord[2] },
      { label: MATURITY.mature.label, value: s.mature, color: c.ord[3] },
    ];
  }, [detail.data?.stats, c]);

  if (detail.isLoading) return <PageLoader />;
  if (detail.error || !detail.data) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />;
  const d = detail.data;
  const m = d.material;

  const textCard = (
    <Card>
      <CardHeader
        title="Texto do material"
        icon={<FileText className="h-5 w-5" />}
        action={
          <Button size="sm" variant="outline" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditOpen(true)}>
            Editar
          </Button>
        }
      />
      <CardBody>
        <div className="prose-material max-h-[70vh] overflow-y-auto text-[15px] text-fg">{m.content}</div>
      </CardBody>
    </Card>
  );

  return (
    <div className="space-y-6">
      <div>
        <Link to="/materiais" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Materiais
        </Link>
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {m.subject && <Badge>{m.subject}</Badge>}
              {m.copiedFromId && (
                <Badge tone="info" title="Cópia de um material compartilhado em um grupo de estudo">
                  Importado de um grupo
                </Badge>
              )}
              <span className="text-xs text-subtle">
                {pluralize(m.wordCount, 'palavra', 'palavras')}
                {m.sourceFilename ? ` · ${m.sourceFilename}` : ''}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{m.title}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {!blocked && (
              <>
                <Button
                  icon={<Play className="h-4 w-4" />}
                  disabled={d.stats.active === 0}
                  loading={isPending}
                  onClick={() => begin({ materialIds: [m.id] })}
                >
                  Estudar
                </Button>
                <Button
                  variant="soft"
                  icon={<Sparkles className="h-4 w-4" />}
                  disabled={Boolean(running)}
                  onClick={() => setGenerateOpen(true)}
                >
                  Gerar perguntas
                </Button>
              </>
            )}
            <Button
              variant="outline"
              size="icon"
              aria-label="Editar material"
              title="Editar material"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Excluir material"
              title="Excluir material"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {running && <JobProgress job={running} />}
      {!running && !blocked && lastJob?.status === 'failed' && (
        <Alert
          tone="danger"
          title="A última geração falhou"
          action={
            <Button size="sm" variant="outline" onClick={() => setGenerateOpen(true)}>
              Tentar de novo
            </Button>
          }
        >
          {lastJob.error}
        </Alert>
      )}
      {!running && lastJob?.status === 'succeeded' && lastJob.error && <Alert tone="warning">{lastJob.error}</Alert>}

      {blocked ? (
        <>
          <Alert tone="info" title="Grupo de controle">
            Material enviado. O pesquisador vai usá-lo para preparar os seus testes; durante a pesquisa, estude-o com os seus
            métodos habituais.
          </Alert>
          {textCard}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile
              label="Perguntas ativas"
              value={d.stats.active}
              hint={d.stats.suspended ? `${d.stats.suspended} suspensas` : undefined}
            />
            <StatTile label="Para revisar agora" value={d.stats.dueNow} hint={pluralize(d.stats.new, 'nova', 'novas')} />
            <StatTile
              label="Retenção estimada"
              value={formatPercent(d.stats.estimatedRetention)}
              hint="Média das perguntas já estudadas"
            />
            <StatTile
              label="Taxa de acerto"
              value={formatPercent(d.stats.accuracy)}
              hint={pluralize(d.stats.reviews ?? 0, 'revisão', 'revisões')}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <Card>
              <CardHeader title="Estágio das perguntas" description="Do primeiro contato à memória de longo prazo" />
              <CardBody>
                <StackedMeter segments={maturitySegments} ariaLabel="Distribuição das perguntas por estágio de aprendizagem" />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Conceitos-chave" description="Identificados no texto durante a geração" />
              <CardBody>
                {d.keyConcepts.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {d.keyConcepts.map((k) => (
                      <Badge key={k} tone="primary" className="text-[13px]">
                        {k}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted">Aparecem depois da primeira geração.</p>
                )}
              </CardBody>
            </Card>
          </div>

          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'questions', label: 'Perguntas', count: d.stats.total },
              { value: 'text', label: 'Texto' },
              { value: 'jobs', label: 'Gerações', count: d.jobs.length },
            ]}
          />

          {tab === 'questions' && <QuestionsTab detail={d} />}
          {tab === 'text' && textCard}
          {tab === 'jobs' && <JobsTab jobs={d.jobs} />}
        </>
      )}

      <GenerateModal detail={d} open={generateOpen} onClose={() => setGenerateOpen(false)} />
      <EditMaterialModal detail={d} open={editOpen} onClose={() => setEditOpen(false)} />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Excluir material?"
        description={`${d.stats.total === 1 ? 'A pergunta' : `As ${d.stats.total} perguntas`} deste material e todo o histórico de revisões serão excluídos. Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir material"
        loading={del.isPending}
        onConfirm={() =>
          del.mutate(m.id, {
            onSuccess: () => {
              toast.success('Material excluído.');
              navigate('/materiais');
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
    </div>
  );
}
