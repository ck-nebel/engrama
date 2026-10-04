import { ArrowLeft, Check, Trash2, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BloomBadge, Badge, TypeBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, PageLoader, ProgressBar } from '@/components/ui/feedback';
import { Checkbox, Input, Segmented } from '@/components/ui/form';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { cn, formatDateTime, formatPercent } from '@/lib/format';
import { useAttempt, useParticipants, useResearchMutation, useRetentionTest } from '@/lib/queries';

function AttemptModal({ attemptId, onClose }: { attemptId: string | null; onClose: () => void }) {
  const attempt = useAttempt(attemptId);
  const override = useResearchMutation(({ id, score }: { id: string; score: number }) =>
    api.patch(`/research/test-answers/${id}`, { score }),
  );
  const toast = useToast();
  const a = attempt.data;
  return (
    <Modal
      open={Boolean(attemptId)}
      onClose={onClose}
      size="xl"
      title="Respostas do participante"
      description={
        a ? `${a.attempt.phase === 'pre' ? 'Pré-teste' : 'Pós-teste'} · pontuação ${formatPercent(a.attempt.score)}` : undefined
      }
    >
      {!a ? (
        <PageLoader />
      ) : (
        <ol className="space-y-3">
          {a.answers.map((ans, i) => (
            <li key={ans.id} className="rounded-xl border border-line p-4 text-sm">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">
                  {i + 1}. {ans.question}
                </p>
                <Badge tone={ans.score >= 0.75 ? 'success' : ans.score > 0 ? 'warning' : 'danger'} className="tabular">
                  {Math.round(ans.score * 100)}%
                </Badge>
              </div>
              {ans.type === 'short_answer' ? (
                <div className="mt-2 space-y-1">
                  <p>
                    <span className="text-muted">Resposta: </span>
                    {ans.userAnswer || <em className="text-subtle">em branco</em>}
                  </p>
                  <p>
                    <span className="text-muted">Esperada: </span>
                    {ans.expectedAnswer}
                  </p>
                  {ans.feedback && (
                    <p className="text-xs text-subtle">
                      Correção ({ans.gradingMethod}): {ans.feedback}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <span className="text-xs text-muted">Corrigir manualmente:</span>
                    {[0, 0.5, 1].map((s) => (
                      <Button
                        key={s}
                        size="sm"
                        variant={ans.score === s ? 'soft' : 'outline'}
                        onClick={() =>
                          override.mutate(
                            { id: ans.id, score: s },
                            {
                              onSuccess: () => toast.success('Pontuação corrigida.'),
                              onError: (e) => toast.error(errorMessage(e)),
                            },
                          )
                        }
                      >
                        {s === 0 ? 'Errada' : s === 1 ? 'Correta' : 'Parcial'}
                      </Button>
                    ))}
                    {ans.overridden && <Badge tone="info">corrigida manualmente</Badge>}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-muted">
                  Marcou: {ans.selectedOption !== null && ans.options ? ans.options[ans.selectedOption] : <em>em branco</em>}
                  {' · '}Correta: {ans.options && ans.correctOption !== null ? ans.options[ans.correctOption] : '—'}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

function AssignModal({
  open,
  onClose,
  testId,
  assigned,
}: {
  open: boolean;
  onClose: () => void;
  testId: string;
  assigned: string[];
}) {
  const participants = useParticipants();
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const assign = useResearchMutation((userIds: string[]) => api.post(`/research/tests/${testId}/assignments`, { userIds }));
  const toast = useToast();
  const list = useMemo(
    () =>
      (participants.data ?? []).filter(
        (p) =>
          !assigned.includes(p.id) &&
          (!q.trim() || `${p.name} ${p.participantCode} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [participants.data, assigned, q],
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Atribuir a participantes"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={selected.length === 0}
            loading={assign.isPending}
            onClick={() =>
              assign.mutate(selected, {
                onSuccess: () => {
                  toast.success('Teste atribuído.');
                  setSelected([]);
                  onClose();
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            Atribuir ({selected.length})
          </Button>
        </>
      }
    >
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar participante" className="mb-3" />
      <ul className="max-h-80 space-y-2 overflow-y-auto">
        {list.map((p) => (
          <li key={p.id} className="rounded-lg border border-line px-3 py-2">
            <Checkbox
              checked={selected.includes(p.id)}
              onChange={(v) => setSelected((s) => (v ? [...s, p.id] : s.filter((x) => x !== p.id)))}
              label={`${p.participantCode} — ${p.name}`}
              description={
                p.studyGroup === 'experimental'
                  ? 'Grupo experimental'
                  : p.studyGroup === 'control'
                    ? 'Grupo de controle'
                    : 'Sem grupo'
              }
            />
          </li>
        ))}
        {list.length === 0 && <p className="text-sm text-muted">Nenhum participante disponível.</p>}
      </ul>
    </Modal>
  );
}

export function ResearchTestPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const test = useRetentionTest(id);
  const [assignOpen, setAssignOpen] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const setPhase = useResearchMutation(({ assignmentId, openPhase }: { assignmentId: string; openPhase: string }) =>
    api.patch(`/research/assignments/${assignmentId}`, { openPhase }),
  );
  const removeAssignment = useResearchMutation((assignmentId: string) => api.delete(`/research/assignments/${assignmentId}`));
  const deleteItem = useResearchMutation((itemId: string) => api.delete(`/research/tests/${id}/items/${itemId}`));
  const deleteTest = useResearchMutation(() => api.delete(`/research/tests/${id}`));

  if (test.isLoading) return <PageLoader />;
  if (test.error || !test.data) return <ErrorState error={test.error} onRetry={() => test.refetch()} />;
  const { test: t, items, assignments } = test.data;
  const generating = t.generationStatus === 'queued' || t.generationStatus === 'running';
  const hasAttempts = assignments.some((a) => a.attempts.length > 0);

  return (
    <div className="space-y-6">
      <Link to="/pesquisa" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Painel da pesquisa
      </Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          {t.description && <p className="mt-1 text-muted">{t.description}</p>}
        </div>
        <div className="flex gap-2">
          <Button
            icon={<UserPlus className="h-4 w-4" />}
            disabled={generating || items.length === 0}
            onClick={() => setAssignOpen(true)}
          >
            Atribuir
          </Button>
          <Button variant="outline" size="icon" aria-label="Excluir teste" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {generating && (
        <Card>
          <CardBody>
            <div className="mb-2 text-sm font-medium">Gerando os itens do teste…</div>
            <ProgressBar value={0.4} label="Gerando itens" />
          </CardBody>
        </Card>
      )}
      {t.generationStatus === 'failed' && (
        <Alert tone="danger" title="A geração falhou">
          {t.generationError}
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Participantes"
          description="Libere o pré-teste antes do período de estudo e o pós-teste uma semana após o fim do uso."
        />
        <CardBody>
          {assignments.length === 0 ? (
            <p className="text-sm text-muted">Ninguém atribuído ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="pb-2 font-medium">Participante</th>
                    <th className="pb-2 font-medium">Etapa liberada</th>
                    <th className="pb-2 font-medium">Pré-teste</th>
                    <th className="pb-2 font-medium">Pós-teste</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a) => {
                    const pre = a.attempts.find((x) => x.phase === 'pre');
                    const post = a.attempts.find((x) => x.phase === 'post');
                    const cell = (x?: (typeof a.attempts)[number]) =>
                      !x ? (
                        <span className="text-subtle">—</span>
                      ) : x.submittedAt ? (
                        <button
                          type="button"
                          onClick={() => setAttemptId(x.id)}
                          className="font-medium text-primary hover:underline tabular"
                        >
                          {formatPercent(x.score)}
                        </button>
                      ) : (
                        <span className="text-xs text-muted">iniciado {formatDateTime(x.startedAt)}</span>
                      );
                    return (
                      <tr key={a.id} className="border-t border-line">
                        <td className="py-2.5">
                          <div className="font-medium">{a.participantCode}</div>
                          <div className="text-xs text-subtle">
                            {a.name} ·{' '}
                            {a.studyGroup === 'experimental'
                              ? 'experimental'
                              : a.studyGroup === 'control'
                                ? 'controle'
                                : 'sem grupo'}
                          </div>
                        </td>
                        <td className="py-2.5">
                          <Segmented
                            size="sm"
                            value={a.openPhase}
                            onChange={(v) =>
                              setPhase.mutate(
                                { assignmentId: a.id, openPhase: v },
                                { onError: (e) => toast.error(errorMessage(e)) },
                              )
                            }
                            options={[
                              { value: 'closed', label: 'Fechado' },
                              { value: 'pre', label: 'Pré' },
                              { value: 'post', label: 'Pós' },
                            ]}
                          />
                        </td>
                        <td className="py-2.5">{cell(pre)}</td>
                        <td className="py-2.5">{cell(post)}</td>
                        <td className="py-2.5 text-right">
                          {a.attempts.length === 0 && (
                            <Button size="sm" variant="ghost" onClick={() => removeAssignment.mutate(a.id)}>
                              Remover
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={`Itens do teste (${items.length})`}
          description={
            hasAttempts ? 'Os itens ficam bloqueados depois que alguém responde.' : 'Revise os itens antes de liberar o teste.'
          }
        />
        <CardBody>
          <ol className="space-y-3">
            {items.map((it, i) => (
              <li key={it.id} className="rounded-xl border border-line p-4 text-sm">
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-subtle tabular">{i + 1}.</span>
                  <TypeBadge type={it.type} />
                  <BloomBadge level={it.bloomLevel} />
                  <span className="text-xs text-subtle">{it.topic}</span>
                  {!hasAttempts && (
                    <button
                      type="button"
                      className="ml-auto text-xs text-subtle hover:text-danger"
                      onClick={() => deleteItem.mutate(it.id, { onError: (e) => toast.error(errorMessage(e)) })}
                    >
                      Remover
                    </button>
                  )}
                </div>
                <p className="font-medium text-fg">{it.question}</p>
                {it.options ? (
                  <ul className="mt-2 space-y-1">
                    {it.options.map((o, j) => (
                      <li
                        key={j}
                        className={cn('flex items-center gap-2', j === it.correctOption ? 'text-success' : 'text-muted')}
                      >
                        {j === it.correctOption ? <Check className="h-3.5 w-3.5" /> : <span className="w-3.5" />}
                        {o}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-muted">
                    <span className="font-medium text-fg">Esperada: </span>
                    {it.answer}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <AssignModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        testId={t.id}
        assigned={assignments.map((a) => a.userId)}
      />
      <AttemptModal attemptId={attemptId} onClose={() => setAttemptId(null)} />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Excluir teste?"
        description="Todas as tentativas e respostas deste teste serão excluídas."
        confirmLabel="Excluir"
        loading={deleteTest.isPending}
        onConfirm={() => deleteTest.mutate(undefined, { onSuccess: () => navigate('/pesquisa') })}
      />
    </div>
  );
}
