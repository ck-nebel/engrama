import { Download, FileSpreadsheet, FlaskConical, Microscope, Plus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BarsChart, ChartFrame, useChartColors } from '@/components/charts/charts';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton, buttonClasses } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { ChipToggle, Field, Input, Segmented, Select, Switch, Textarea } from '@/components/ui/form';
import { PageHeader, StatTile, Tabs } from '@/components/ui/misc';
import { Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { BLOOM, COURSE_MODALITY, QUESTION_TYPE } from '@/lib/constants';
import { formatDate, formatNumber, formatPercent, formatRelative, pluralize } from '@/lib/format';
import {
  useCreateRetentionTest,
  useEvaluationSummary,
  useParticipants,
  useResearchMaterials,
  useResearchOverview,
  useRetentionTests,
  useSetEvaluationPool,
  useUpdateParticipant,
} from '@/lib/queries';
import type { BloomLevel, QuestionType } from '@/lib/types';

type Tab = 'overview' | 'participants' | 'tests' | 'evaluation' | 'export';

const GROUP_LABEL: Record<string, string> = { experimental: 'Experimental', control: 'Controle', sem_grupo: 'Sem grupo' };
const ROLE_LABEL: Record<string, string> = { student: 'Estudante', evaluator: 'Avaliador', researcher: 'Pesquisador' };

function Overview() {
  const ov = useResearchOverview();
  const c = useChartColors();
  if (ov.isLoading) return <Skeleton className="h-64" />;
  if (ov.error || !ov.data) return <ErrorState error={ov.error} onRetry={() => ov.refetch()} />;
  const groups = ov.data.byGroup.filter((g) => g.participants > 0 || g.group !== 'sem_grupo');
  const prePost = groups
    .filter((g) => g.group !== 'sem_grupo')
    .map((g) => ({ label: GROUP_LABEL[g.group], pre: g.meanPreTest, post: g.meanPostTest }));
  const hasTests = prePost.some((g) => g.pre !== null || g.post !== null);
  const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatTile label="Participantes (estudantes)" value={ov.data.totals.participants} icon={<Users className="h-4 w-4" />} />
        <StatTile label="Avaliadores" value={ov.data.totals.evaluators} icon={<Microscope className="h-4 w-4" />} />
        <StatTile label="Pesquisadores" value={ov.data.totals.researchers} icon={<FlaskConical className="h-4 w-4" />} />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2 text-xs text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">Grupo</th>
              <th className="px-4 py-2.5 text-right font-medium">Participantes</th>
              <th className="px-4 py-2.5 text-right font-medium">Revisões</th>
              <th className="px-4 py-2.5 text-right font-medium">Acerto médio</th>
              <th className="px-4 py-2.5 text-right font-medium">Pontualidade</th>
              <th className="px-4 py-2.5 text-right font-medium">Dias de estudo</th>
              <th className="px-4 py-2.5 text-right font-medium">SUS (n)</th>
              <th className="px-4 py-2.5 text-right font-medium">Pré-teste</th>
              <th className="px-4 py-2.5 text-right font-medium">Pós-teste</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {groups.map((g) => (
              <tr key={g.group} className="border-t border-line">
                <td className="px-4 py-2.5 font-medium">{GROUP_LABEL[g.group]}</td>
                <td className="px-4 py-2.5 text-right">{g.participants}</td>
                <td className="px-4 py-2.5 text-right">{formatNumber(g.reviews)}</td>
                <td className="px-4 py-2.5 text-right">{formatPercent(g.meanAccuracy)}</td>
                <td className="px-4 py-2.5 text-right">{formatPercent(g.meanOnTimeRate)}</td>
                <td className="px-4 py-2.5 text-right">{formatNumber(g.meanStudyDays, 1)}</td>
                <td className="px-4 py-2.5 text-right">
                  {formatNumber(g.meanSus, 1)} ({g.susResponses})
                </td>
                <td className="px-4 py-2.5 text-right">{formatPercent(g.meanPreTest)}</td>
                <td className="px-4 py-2.5 text-right">{formatPercent(g.meanPostTest)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ChartFrame
        title="Testes de retenção por grupo"
        description="Média das pontuações (0–100%) no pré-teste e no pós-teste — a comparação central da hipótese"
        height={240}
        empty={hasTests ? undefined : 'Ainda não há testes de retenção respondidos.'}
        legend={[
          { label: 'Pré-teste', color: c.series1 },
          { label: 'Pós-teste', color: c.series2 },
        ]}
        table={{
          columns: ['Grupo', 'Pré-teste', 'Pós-teste'],
          rows: prePost.map((g) => [g.label ?? '', pct(g.pre), pct(g.post)]),
        }}
      >
        <BarsChart
          data={prePost.map((g) => ({ label: g.label, pre: g.pre ?? 0, post: g.post ?? 0 }))}
          xKey="label"
          series={[
            { key: 'pre', name: 'pré-teste', color: c.series1 },
            { key: 'post', name: 'pós-teste', color: c.series2 },
          ]}
          valueFormatter={(v) => `${Math.round(v * 100)}%`}
          yTickFormatter={(v) => `${Math.round(v * 100)}%`}
          yDomain={[0, 1]}
          interval={0}
        />
      </ChartFrame>
      <Alert tone="info" title="Análise estatística">
        Exporte os dados na aba “Exportar dados” e rode o script <code>research/analise.py</code>: pré × pós em cada grupo (t
        pareado ou Wilcoxon), comparação entre grupos (Welch ou Mann-Whitney) e ANCOVA do pós-teste ajustada pelo pré-teste, com
        tamanhos de efeito e intervalos de confiança. O delineamento previsto tem 200 participantes (100 por grupo, estratificados
        por modalidade); com amostras bem menores, relate o estudo como piloto e priorize os tamanhos de efeito.
      </Alert>
    </div>
  );
}

function Participants() {
  const participants = useParticipants();
  const update = useUpdateParticipant();
  const toast = useToast();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (participants.data ?? []).filter(
      (p) =>
        !t ||
        p.name.toLowerCase().includes(t) ||
        p.email.toLowerCase().includes(t) ||
        p.participantCode.toLowerCase().includes(t),
    );
  }, [participants.data, q]);

  if (participants.isLoading) return <Skeleton className="h-64" />;
  if (participants.error) return <ErrorState error={participants.error} onRetry={() => participants.refetch()} />;

  const change = (id: string, body: { studyGroup?: string | null; role?: string }) =>
    update.mutate(
      { id, ...body },
      { onSuccess: () => toast.success('Participante atualizado.'), onError: (e) => toast.error(errorMessage(e)) },
    );

  return (
    <div className="space-y-4">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar por nome, e-mail ou código"
        className="max-w-sm"
      />
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="bg-surface-2 text-xs text-muted">
            <tr>
              <th className="px-3 py-2.5 font-medium">Participante</th>
              <th className="px-3 py-2.5 font-medium">Papel</th>
              <th className="px-3 py-2.5 font-medium">Grupo</th>
              <th className="px-3 py-2.5 font-medium">Modalidade</th>
              <th className="px-3 py-2.5 text-right font-medium">Cartões</th>
              <th className="px-3 py-2.5 text-right font-medium">Revisões</th>
              <th className="px-3 py-2.5 text-right font-medium">Acerto</th>
              <th className="px-3 py-2.5 text-right font-medium">Pontual.</th>
              <th className="px-3 py-2.5 text-right font-medium">Dias</th>
              <th className="px-3 py-2.5 text-right font-medium">SUS</th>
              <th className="px-3 py-2.5 text-right font-medium">Pré / Pós</th>
              <th className="px-3 py-2.5 font-medium">Último acesso</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {list.map((p) => (
              <tr key={p.id} className="border-t border-line align-middle">
                <td className="px-3 py-2">
                  <div className="font-medium text-fg">{p.name}</div>
                  <div className="text-xs text-subtle">
                    {p.participantCode} · {p.email}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <Select
                    value={p.role}
                    onChange={(e) => change(p.id, { role: e.target.value })}
                    className="h-8 w-36 text-xs"
                    aria-label={`Papel de ${p.name}`}
                  >
                    {Object.entries(ROLE_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className="px-3 py-2">
                  <Select
                    value={p.studyGroup ?? ''}
                    onChange={(e) => change(p.id, { studyGroup: e.target.value || null })}
                    className="h-8 w-36 text-xs"
                    aria-label={`Grupo de ${p.name}`}
                  >
                    <option value="">Sem grupo</option>
                    <option value="experimental">Experimental</option>
                    <option value="control">Controle</option>
                  </Select>
                </td>
                <td className="px-3 py-2 text-xs text-muted">
                  {p.courseModality ? COURSE_MODALITY[p.courseModality].short : '—'}
                </td>
                <td className="px-3 py-2 text-right">{p.cards}</td>
                <td className="px-3 py-2 text-right">{p.reviews}</td>
                <td className="px-3 py-2 text-right">{formatPercent(p.accuracy)}</td>
                <td className="px-3 py-2 text-right">{formatPercent(p.onTimeRate)}</td>
                <td className="px-3 py-2 text-right">{p.studyDays}</td>
                <td className="px-3 py-2 text-right">{formatNumber(p.susScore, 1)}</td>
                <td className="px-3 py-2 text-right">
                  {formatPercent(p.preTestScore)} / {formatPercent(p.postTestScore)}
                </td>
                <td className="px-3 py-2 text-xs text-muted">{p.lastActiveAt ? formatRelative(p.lastActiveAt) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewTestModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const materials = useResearchMaterials();
  const create = useCreateRetentionTest();
  const navigate = useNavigate();
  const [source, setSource] = useState<'material' | 'text'>('material');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [count, setCount] = useState(12);
  const [types, setTypes] = useState<QuestionType[]>(['multiple_choice', 'short_answer']);
  const [bloom, setBloom] = useState<BloomLevel[]>(['remember', 'understand', 'apply', 'analyze']);

  const submit = () =>
    create.mutate(
      {
        title,
        description: description || null,
        count,
        types,
        bloomLevels: bloom,
        ...(source === 'material' ? { materialId } : { sourceText }),
      },
      {
        onSuccess: (r) => {
          onClose();
          navigate(`/pesquisa/testes/${r.test.id}`);
        },
      },
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Novo teste de retenção"
      description="Os itens são gerados separadamente das perguntas de estudo e com formulação diferente delas."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={create.isPending}
            disabled={
              !title.trim() ||
              (source === 'material' ? !materialId : sourceText.trim().length < 200) ||
              types.length === 0 ||
              bloom.length === 0
            }
            onClick={submit}
          >
            Criar e gerar itens
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Título">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Teste — Fotossíntese (P-7F3KQ e P-2M8XA)"
          />
        </Field>
        <Field label="Descrição para os participantes (opcional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Texto-base">
          <Segmented
            value={source}
            onChange={setSource}
            options={[
              { value: 'material', label: 'Material de um participante' },
              { value: 'text', label: 'Colar texto' },
            ]}
          />
        </Field>
        {source === 'material' ? (
          <Select value={materialId} onChange={(e) => setMaterialId(e.target.value)} aria-label="Material">
            <option value="">Escolha um material…</option>
            {(materials.data?.all ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.participantCode} — {m.title} ({m.wordCount} palavras)
              </option>
            ))}
          </Select>
        ) : (
          <Textarea
            rows={8}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Cole o texto que será avaliado…"
          />
        )}
        <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
          <Field label="Nº de itens">
            <Input type="number" min={4} max={40} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          </Field>
          <Field label="Tipos">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(QUESTION_TYPE) as QuestionType[]).map((t) => (
                <ChipToggle
                  key={t}
                  selected={types.includes(t)}
                  onToggle={() => setTypes((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}
                >
                  {QUESTION_TYPE[t].label}
                </ChipToggle>
              ))}
            </div>
          </Field>
        </div>
        <Field label="Níveis de Bloom">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(BLOOM) as BloomLevel[]).map((l) => (
              <ChipToggle
                key={l}
                selected={bloom.includes(l)}
                onToggle={() => setBloom((x) => (x.includes(l) ? x.filter((y) => y !== l) : [...x, l]))}
              >
                {BLOOM[l].label}
              </ChipToggle>
            ))}
          </div>
        </Field>
        {create.error && <Alert tone="danger">{errorMessage(create.error)}</Alert>}
      </div>
    </Modal>
  );
}

function Tests() {
  const tests = useRetentionTests();
  const [open, setOpen] = useState(false);
  if (tests.isLoading) return <Skeleton className="h-48" />;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="max-w-2xl text-sm text-muted">
          Crie um teste para o material escolhido por cada participante (ou dupla experimental/controle), atribua aos
          participantes e libere o pré-teste no início e o pós-teste uma semana após o fim do período de uso.
        </p>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>
          Novo teste
        </Button>
      </div>
      {(tests.data ?? []).length === 0 ? (
        <Card>
          <EmptyState icon={<FileSpreadsheet className="h-6 w-6" />} title="Nenhum teste criado" />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {tests.data!.map((t) => (
            <Link key={t.id} to={`/pesquisa/testes/${t.id}`}>
              <Card className="p-5 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold text-fg">{t.title}</h3>
                  <Badge
                    tone={t.generationStatus === 'succeeded' ? 'success' : t.generationStatus === 'failed' ? 'danger' : 'info'}
                  >
                    {{ queued: 'Na fila', running: 'Gerando', succeeded: 'Pronto', failed: 'Falhou' }[t.generationStatus]}
                  </Badge>
                </div>
                <div className="mt-2 text-sm text-muted">
                  {t.items} itens · {t.assignments} participante(s) · {t.wordCount} palavras · criado em {formatDate(t.createdAt)}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <NewTestModal open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function Evaluation() {
  const summary = useEvaluationSummary();
  const materials = useResearchMaterials();
  const pool = useSetEvaluationPool();
  const toast = useToast();
  const s = summary.data;
  const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : formatNumber(v, 2));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Conjunto de avaliação"
          description="Marque os SEUS materiais cujas perguntas geradas devem ser avaliadas pelos especialistas (relevância, fidelidade, clareza, dificuldade e nível de Bloom)."
          action={
            <LinkButton to="/avaliacao" size="sm" variant="outline" icon={<Microscope className="h-4 w-4" />}>
              Avaliar
            </LinkButton>
          }
        />
        <CardBody className="space-y-3">
          {(materials.data?.mine ?? []).length === 0 ? (
            <p className="text-sm text-muted">
              Crie materiais com a sua conta de pesquisador (por exemplo, 3 a 5 textos de áreas diferentes) e gere as perguntas.
            </p>
          ) : (
            materials.data!.mine.map((m) => (
              <Switch
                key={m.id}
                checked={m.evaluationPool}
                onChange={(v) => pool.mutate({ id: m.id, enabled: v }, { onError: (e) => toast.error(errorMessage(e)) })}
                label={m.title}
                description={pluralize(m.wordCount, 'palavra', 'palavras')}
              />
            ))
          )}
        </CardBody>
      </Card>

      {s && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            <StatTile
              label="Avaliações"
              value={s.overall.n}
              hint={`${pluralize(s.cardsEvaluated, 'pergunta', 'perguntas')} · ${pluralize(s.evaluators, 'avaliador', 'avaliadores')}`}
            />
            <StatTile label="Relevância" value={fmt(s.overall.relevance)} hint="média de 1 a 5" />
            <StatTile label="Fidelidade" value={fmt(s.overall.fidelity)} hint="média de 1 a 5" />
            <StatTile label="Clareza" value={fmt(s.overall.clarity)} hint="média de 1 a 5" />
            <StatTile label="Dificuldade adequada" value={fmt(s.overall.difficultyAdequacy)} hint="média de 1 a 5" />
            <StatTile
              label="Bloom correto"
              value={formatPercent(s.overall.bloomAgreement)}
              hint="concordância com o nível gerado"
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Por nível de Bloom" />
              <CardBody>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr>
                      <th className="pb-2 font-medium">Nível</th>
                      <th className="pb-2 text-right font-medium">n</th>
                      <th className="pb-2 text-right font-medium">Relev.</th>
                      <th className="pb-2 text-right font-medium">Fidel.</th>
                      <th className="pb-2 text-right font-medium">Clareza</th>
                      <th className="pb-2 text-right font-medium">Bloom ok</th>
                    </tr>
                  </thead>
                  <tbody className="tabular">
                    {s.byBloom.map((g) => (
                      <tr key={g.key} className="border-t border-line">
                        <td className="py-2">{BLOOM[g.key as BloomLevel]?.label ?? g.key}</td>
                        <td className="py-2 text-right">{g.n}</td>
                        <td className="py-2 text-right">{fmt(g.relevance)}</td>
                        <td className="py-2 text-right">{fmt(g.fidelity)}</td>
                        <td className="py-2 text-right">{fmt(g.clarity)}</td>
                        <td className="py-2 text-right">{formatPercent(g.bloomAgreement)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardBody>
            </Card>
            <Card>
              <CardHeader
                title="Concordância entre avaliadores"
                description="Nas perguntas avaliadas por mais de um especialista"
              />
              <CardBody className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Perguntas com 2+ avaliações</span>
                  <span className="tabular">{s.interRater.cardsWithMultipleRatings}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Pares comparados</span>
                  <span className="tabular">{s.interRater.pairs}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Concordância no julgamento do nível de Bloom</span>
                  <span className="tabular">{formatPercent(s.interRater.bloomJudgementAgreement)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Diferença absoluta média nas notas (1–5)</span>
                  <span className="tabular">{fmt(s.interRater.meanAbsoluteDifference)}</span>
                </div>
                <div className="flex justify-between border-t border-line pt-2">
                  <span className="text-muted">Fidelidade automática média (trecho localizado)</span>
                  <span className="tabular">{formatPercent(s.automaticFidelity.meanScore)}</span>
                </div>
                <p className="pt-2 text-xs text-subtle">
                  Para um índice formal (ex.: kappa ponderado ou ICC), exporte “avaliacoes.csv” e use o script de análise.
                </p>
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

const DATASETS: { id: string; title: string; description: string }[] = [
  {
    id: 'participantes',
    title: 'Participantes',
    description: 'Um registro por participante: grupo, métricas agregadas, SUS e testes.',
  },
  {
    id: 'revisoes',
    title: 'Revisões (log completo)',
    description: 'Cada resposta: nota, correção, tempo, intervalos antes/depois, atraso e recordação prevista.',
  },
  { id: 'sessoes', title: 'Sessões de estudo', description: 'Início, fim, cartões planejados, respostas, acertos e repetições.' },
  {
    id: 'cartoes',
    title: 'Cartões (perguntas)',
    description: 'Tipo, nível de Bloom, dificuldade, fidelidade automática e estado do SM-2.',
  },
  {
    id: 'geracoes',
    title: 'Gerações (LLM)',
    description: 'Modelo, versão do prompt, perguntas criadas/descartadas, tokens e latência.',
  },
  { id: 'sus', title: 'Questionário SUS', description: 'As 10 respostas (1–5), a pontuação SUS e os comentários.' },
  {
    id: 'avaliacoes',
    title: 'Avaliação por especialistas',
    description: 'Notas de relevância, fidelidade, clareza, dificuldade e concordância com Bloom.',
  },
  {
    id: 'testes',
    title: 'Testes de retenção (tentativas)',
    description: 'Pontuação de cada participante no pré e no pós-teste.',
  },
  { id: 'testes_itens', title: 'Testes de retenção (itens)', description: 'Acerto e pontuação por item, tipo e nível de Bloom.' },
];

function Export() {
  return (
    <div className="space-y-4">
      <Alert tone="info" title="Dados pseudonimizados">
        As exportações usam apenas o código do participante (sem nome ou e-mail). Os arquivos CSV abrem no Excel, LibreOffice, R e
        Python (pandas).
      </Alert>
      <div className="grid gap-3 md:grid-cols-2">
        {DATASETS.map((d) => (
          <Card key={d.id} className="flex items-center justify-between gap-4 p-4">
            <div>
              <div className="font-medium text-fg">{d.title}</div>
              <div className="text-sm text-muted">{d.description}</div>
            </div>
            <a
              href={`/api/research/export/${d.id}.csv`}
              download
              aria-label={`Baixar ${d.title} (CSV)`}
              className={buttonClasses('outline', 'sm', 'shrink-0')}
            >
              <Download className="h-4 w-4" /> CSV
            </a>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function ResearchPage() {
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <div className="space-y-6">
      <PageHeader
        title="Painel da pesquisa"
        description="Acompanhe os participantes, organize os grupos, aplique os testes de retenção e exporte os dados para análise."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Visão geral' },
          { value: 'participants', label: 'Participantes' },
          { value: 'tests', label: 'Testes de retenção' },
          { value: 'evaluation', label: 'Avaliação das perguntas' },
          { value: 'export', label: 'Exportar dados' },
        ]}
      />
      {tab === 'overview' && <Overview />}
      {tab === 'participants' && <Participants />}
      {tab === 'tests' && <Tests />}
      {tab === 'evaluation' && <Evaluation />}
      {tab === 'export' && <Export />}
    </div>
  );
}
