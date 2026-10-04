import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Check,
  CircleCheck,
  CircleHelp,
  CircleX,
  Eye,
  Flag,
  PartyPopper,
  Quote,
  Repeat,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BarsChart, ChartFrame, useChartColors } from '@/components/charts/charts';
import { FlagModal } from '@/components/FlagModal';
import { BloomBadge, Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Alert, ErrorState, Kbd, PageLoader, ProgressBar } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/form';
import { StatTile } from '@/components/ui/misc';
import { Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { QUALITY } from '@/lib/constants';
import { cn, formatDue, formatDuration, formatInterval, formatPercent, pluralize } from '@/lib/format';
import { invalidateStudyData, useMe, useSessionQueue } from '@/lib/queries';
import { redrillInsertIndex } from '@/lib/srs';
import type { AnswerResult, RateResult, SessionSummary, StudyCard } from '@/lib/types';

interface QueueItem extends StudyCard {
  key: string;
  isRedrill: boolean;
}

type Phase = 'question' | 'submitting' | 'feedback' | 'rating' | 'done';

const MAX_REDRILLS_PER_CARD = 3;

// ---------------------------------------------------------------------------
// Alternativas (múltipla escolha e V/F)
// ---------------------------------------------------------------------------

function Options({
  card,
  selected,
  onSelect,
  result,
  disabled,
}: {
  card: QueueItem;
  selected: number | null;
  onSelect: (i: number) => void;
  result: AnswerResult | null;
  disabled: boolean;
}) {
  const options = card.options ?? [];
  const isTf = card.type === 'true_false';
  return (
    <div className={cn('grid gap-2.5', isTf && 'sm:grid-cols-2')} role="radiogroup" aria-label="Alternativas">
      {options.map((o, i) => {
        const isCorrect = result && result.correctOption === i;
        const isWrongPick = result && selected === i && result.correctOption !== i;
        return (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={selected === i}
            disabled={disabled}
            onClick={() => onSelect(i)}
            className={cn(
              'flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left text-[15px] transition-colors',
              !result && selected === i && 'border-primary bg-primary-soft text-fg',
              !result && selected !== i && 'border-line bg-surface text-fg hover:border-primary/50 hover:bg-surface-2',
              isCorrect && 'border-success bg-success-soft text-fg',
              isWrongPick && 'border-danger bg-danger-soft text-fg',
              result && !isCorrect && !isWrongPick && 'border-line bg-surface text-muted',
              disabled && !result && 'opacity-70',
            )}
          >
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-semibold',
                selected === i && !result ? 'border-primary bg-primary text-primary-fg' : 'border-line text-muted',
                isCorrect && 'border-success bg-success text-white dark:text-bg',
                isWrongPick && 'border-danger bg-danger text-white dark:text-bg',
              )}
              aria-hidden
            >
              {isTf ? (i === 0 ? 'V' : 'F') : String.fromCharCode(65 + i)}
            </span>
            <span className="flex-1 leading-relaxed">{o}</span>
            {isCorrect && <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-label="Resposta correta" />}
            {isWrongPick && <X className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-label="Sua escolha" />}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Feedback após a tentativa
// ---------------------------------------------------------------------------

function Verdict({ result, gaveUp }: { result: AnswerResult; gaveUp: boolean }) {
  let icon: ReactNode;
  let title: string;
  let tone: string;
  if (gaveUp) {
    icon = <CircleHelp className="h-6 w-6" />;
    title = 'Tudo bem — agora você sabe.';
    tone = 'text-info';
  } else if (result.verdict === 'correct') {
    icon = <CircleCheck className="h-6 w-6" />;
    title = 'Você lembrou!';
    tone = 'text-success';
  } else if (result.verdict === 'partial') {
    icon = <TriangleAlert className="h-6 w-6" />;
    title = 'Parcialmente correto';
    tone = 'text-warning';
  } else if (result.verdict === 'incorrect') {
    icon = <CircleX className="h-6 w-6" />;
    title = 'Não foi dessa vez';
    tone = 'text-danger';
  } else {
    icon = <Eye className="h-6 w-6" />;
    title = 'Compare com a resposta esperada';
    tone = 'text-info';
  }
  return (
    <div className={cn('flex items-center gap-2 text-lg font-semibold', tone)}>
      {icon}
      <span>{title}</span>
    </div>
  );
}

function FeedbackPanel({
  card,
  result,
  userText,
  gaveUp,
  onFlag,
}: {
  card: QueueItem;
  result: AnswerResult;
  userText: string;
  gaveUp: boolean;
  onFlag: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Verdict result={result} gaveUp={gaveUp} />
        <BloomBadge level={card.bloomLevel} />
      </div>

      {card.type === 'short_answer' && (
        <div className="space-y-3">
          {userText.trim() && !gaveUp && (
            <div className="rounded-xl bg-surface-2 px-4 py-3">
              <div className="text-xs font-medium uppercase tracking-wide text-subtle">Sua resposta</div>
              <p className="mt-1 whitespace-pre-wrap text-fg">{userText}</p>
            </div>
          )}
          <div className="rounded-xl border border-success/40 bg-success-soft px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-success">Resposta esperada</div>
            <p className="mt-1 text-fg">{result.answer}</p>
            {result.keyPoints.length > 1 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted">
                {result.keyPoints.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
            )}
          </div>
          {result.feedback && (
            <p className="text-sm text-fg">
              <span className="font-medium">Correção{result.gradingMethod === 'llm' ? ' (IA)' : ' automática'}: </span>
              {result.feedback}
            </p>
          )}
        </div>
      )}

      {result.explanation && <p className="leading-relaxed text-fg">{result.explanation}</p>}

      {result.sourceExcerpt && (
        <blockquote className="flex gap-3 rounded-xl border-l-4 border-primary/40 bg-surface-2 px-4 py-3 text-sm">
          <Quote className="mt-0.5 h-4 w-4 shrink-0 text-subtle" />
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-subtle">Do seu material</div>
            <p className="mt-1 italic text-muted">{result.sourceExcerpt}</p>
          </div>
        </blockquote>
      )}

      <button type="button" onClick={onFlag} className="inline-flex items-center gap-1.5 text-xs text-subtle hover:text-fg">
        <Flag className="h-3.5 w-3.5" /> Sinalizar problema nesta pergunta
      </button>
    </div>
  );
}

function RatingPanel({
  suggested,
  practice,
  onRate,
  disabled,
}: {
  suggested: number | null;
  practice: boolean;
  onRate: (q: number) => void;
  disabled: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? suggested;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-fg">Como foi lembrar?</h3>
        <span className="text-xs text-muted">
          {practice ? 'Prática livre: a nota não altera o agendamento.' : 'Sua nota define quando esta pergunta volta.'}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6" role="group" aria-label="Nota de 0 a 5">
        {QUALITY.map((q) => (
          <button
            key={q.value}
            type="button"
            disabled={disabled}
            onClick={() => onRate(q.value)}
            onMouseEnter={() => setHover(q.value)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(q.value)}
            onBlur={() => setHover(null)}
            aria-label={`${q.value} — ${q.description}${suggested === q.value ? ' (sugerida)' : ''}`}
            className={cn(
              'relative flex flex-col items-center rounded-xl border px-2 py-2.5 transition-colors disabled:opacity-60',
              q.passed ? 'hover:border-success hover:bg-success-soft' : 'hover:border-danger hover:bg-danger-soft',
              suggested === q.value ? 'border-primary bg-primary-soft ring-2 ring-primary/30' : 'border-line bg-surface',
            )}
          >
            <span className="text-lg font-semibold text-fg tabular">{q.value}</span>
            <span className="text-xs text-muted">{q.short}</span>
            {suggested === q.value && (
              <span className="absolute -top-2 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-fg">
                sugerida
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="mt-2 min-h-5 text-sm text-muted" aria-live="polite">
        {shown !== null ? `${shown} — ${QUALITY[shown]!.description}` : 'Escolha a nota que melhor descreve a sua lembrança.'}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Resumo ao final
// ---------------------------------------------------------------------------

function SessionDone({ summary }: { summary: SessionSummary | null }) {
  const c = useChartColors();
  if (!summary) return <PageLoader />;
  const acc = summary.accuracy ?? 0;
  const data = summary.qualityHistogram.map((n, q) => ({ label: `${q} ${QUALITY[q]!.short}`, n }));
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div className="fixed right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <PartyPopper className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Sessão concluída!</h1>
        <p className="mt-2 text-muted">
          {summary.answered === 0
            ? 'Nenhuma pergunta foi respondida nesta sessão.'
            : acc >= 0.8
              ? 'Ótimo trabalho. Volte quando houver novas revisões — o espaçamento faz a memória durar.'
              : 'Errar durante a prática é normal e útil: esse esforço é uma “dificuldade desejável” que fortalece a memória de longo prazo.'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatTile label="Respondidas" value={summary.answered} hint={pluralize(summary.newCards, 'nova', 'novas')} />
        <StatTile label="Lembradas" value={formatPercent(summary.accuracy)} hint={`${summary.passed} com nota ≥ 3`} />
        <StatTile
          label="Tempo"
          value={formatDuration(summary.durationMs)}
          hint={summary.avgResponseMs ? `${formatDuration(summary.avgResponseMs)} por resposta` : undefined}
        />
        <StatTile label="Repetições" value={summary.redrills} hint="Reforço no mesmo dia" />
      </div>
      {summary.answered > 0 && (
        <ChartFrame
          title="Suas notas nesta sessão"
          description="Escala do SM-2: 0–2 = não lembrou; 3–5 = lembrou"
          height={200}
          table={{ columns: ['Nota', 'Respostas'], rows: data.map((d) => [d.label, d.n]) }}
        >
          <BarsChart data={data} xKey="label" series={[{ key: 'n', name: 'respostas', color: c.series1 }]} interval={0} />
        </ChartFrame>
      )}
      {summary.byMaterial.length > 1 && (
        <Card>
          <CardBody>
            <h3 className="mb-3 font-semibold">Por material</h3>
            <ul className="space-y-3">
              {summary.byMaterial.map((m) => (
                <li key={m.materialId}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="text-fg">{m.title}</span>
                    <span className="text-muted tabular">
                      {m.passed}/{m.answered}
                    </span>
                  </div>
                  <ProgressBar value={m.passed} max={m.answered} tone="success" label={`Acertos em ${m.title}`} />
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <LinkButton to="/" icon={<ArrowRight className="h-4 w-4" />}>
          Voltar ao início
        </LinkButton>
        <LinkButton to="/progresso" variant="outline">
          Ver meu progresso
        </LinkButton>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export function StudySessionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const queueQuery = useSessionQueue(id);

  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('question');
  const [selected, setSelected] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [gaveUp, setGaveUp] = useState(false);
  const [optionsRevealed, setOptionsRevealed] = useState(false);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [counts, setCounts] = useState({ answered: 0, passed: 0, redrills: 0 });
  const [planned, setPlanned] = useState(0);
  const [lastNote, setLastNote] = useState<string | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [flagId, setFlagId] = useState<string | null>(null);
  const [exitOpen, setExitOpen] = useState(false);
  const [mode, setMode] = useState<'scheduled' | 'practice'>('scheduled');
  const shownAt = useRef(performance.now());
  const redrills = useRef(new Map<string, number>());
  const textRef = useRef<HTMLTextAreaElement>(null);

  const finish = useCallback(async () => {
    setPhase('done');
    try {
      setSummary(await api.post<SessionSummary>(`/study/sessions/${id}/finish`));
    } catch (e) {
      toast.error(errorMessage(e));
    }
    qc.removeQueries({ queryKey: ['session-queue', id] });
    invalidateStudyData(qc);
  }, [id, qc, toast]);

  // Inicializa a fila a partir do cache/servidor.
  useEffect(() => {
    if (queue !== null || !queueQuery.data) return;
    const d = queueQuery.data;
    setMode(d.session.mode);
    setPlanned(d.session.cardsPlanned);
    setCounts({ answered: d.answered, passed: d.passed, redrills: 0 });
    if (d.session.endedAt || d.cards.length === 0) {
      setQueue([]);
      void finish();
      return;
    }
    setQueue(d.cards.map((c) => ({ ...c, key: c.id, isRedrill: false })));
  }, [queueQuery.data, queue, finish]);

  const current = queue?.[index];
  const hideOptions = Boolean(me.data?.hideOptionsFirst) && current?.type === 'multiple_choice';

  // Reinicia o estado a cada nova pergunta.
  useEffect(() => {
    shownAt.current = performance.now();
    setSelected(null);
    setText('');
    setGaveUp(false);
    setOptionsRevealed(false);
    setResult(null);
    setPhase((p) => (p === 'done' ? p : 'question'));
    if (current?.type === 'short_answer') setTimeout(() => textRef.current?.focus(), 50);
  }, [current?.key, current?.type]);

  const submitAnswer = useCallback(
    async (opts: { gaveUp?: boolean; reveal?: boolean } = {}) => {
      if (!current || phase !== 'question') return;
      const body: Record<string, unknown> = {
        cardId: current.id,
        responseTimeMs: Math.round(performance.now() - shownAt.current),
        isRedrill: current.isRedrill,
      };
      if (opts.gaveUp) body.gaveUp = true;
      else if (current.type !== 'short_answer') {
        if (selected === null) return;
        body.selectedOption = selected;
      } else if (!opts.reveal) {
        if (!text.trim()) return;
        body.userAnswer = text;
      }
      setGaveUp(Boolean(opts.gaveUp));
      setPhase('submitting');
      try {
        const r = await api.post<AnswerResult>(`/study/sessions/${id}/answers`, body);
        setResult(r);
        setPhase('feedback');
      } catch (e) {
        toast.error(errorMessage(e));
        setPhase('question');
      }
    },
    [current, phase, selected, text, id, toast],
  );

  const rate = useCallback(
    async (quality: number) => {
      if (!result || !current || !queue || phase !== 'feedback') return;
      setPhase('rating');
      try {
        const r = await api.post<RateResult>(`/study/reviews/${result.reviewId}/rate`, { quality });
        if (current.isRedrill) setCounts((c) => ({ ...c, redrills: c.redrills + 1 }));
        else setCounts((c) => ({ ...c, answered: c.answered + 1, passed: c.passed + (quality >= 3 ? 1 : 0) }));

        let next = queue;
        let willRepeat = false;
        if (r.needsRedrill) {
          const n = redrills.current.get(current.id) ?? 0;
          if (n < MAX_REDRILLS_PER_CARD) {
            redrills.current.set(current.id, n + 1);
            const copy: QueueItem = { ...current, key: `${current.id}-r${n + 1}`, isRedrill: true, isNew: false };
            const pos = redrillInsertIndex(next, index, copy);
            next = [...next.slice(0, pos), copy, ...next.slice(pos)];
            setQueue(next);
            willRepeat = true;
          }
        }
        const parts: string[] = [];
        if (r.rescheduled)
          parts.push(`Próxima revisão ${formatDue(r.nextDueAt)} (intervalo de ${formatInterval(r.intervalDays)})`);
        if (willRepeat) parts.push('esta pergunta volta daqui a pouco');
        if (!r.rescheduled && !willRepeat) parts.push(mode === 'practice' ? 'Prática registrada' : 'Repetição registrada');
        setLastNote(parts.join(' · '));

        if (index + 1 >= next.length) await finish();
        else setIndex(index + 1);
      } catch (e) {
        toast.error(errorMessage(e));
        setPhase('feedback');
      }
    },
    [result, current, queue, phase, index, mode, finish, toast],
  );

  // Atalhos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exitOpen || flagId) return;
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'TEXTAREA' || target.tagName === 'INPUT';
      if (typing) {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void submitAnswer();
        }
        return;
      }
      if (!current) return;
      if (phase === 'question') {
        if (current.type !== 'short_answer') {
          const optCount = current.options?.length ?? 0;
          if (hideOptions && !optionsRevealed) {
            if (e.key === ' ') {
              e.preventDefault();
              setOptionsRevealed(true);
            }
            return;
          }
          let idx = -1;
          if (/^[1-9]$/.test(e.key)) idx = Number(e.key) - 1;
          else if (current.type === 'multiple_choice' && /^[a-e]$/i.test(e.key)) idx = e.key.toLowerCase().charCodeAt(0) - 97;
          else if (current.type === 'true_false' && /^[vf]$/i.test(e.key)) idx = e.key.toLowerCase() === 'v' ? 0 : 1;
          if (idx >= 0 && idx < optCount) {
            e.preventDefault();
            setSelected(idx);
          } else if (e.key === 'Enter' && selected !== null) {
            e.preventDefault();
            void submitAnswer();
          }
        }
      } else if (phase === 'feedback') {
        if (/^[0-5]$/.test(e.key)) {
          e.preventDefault();
          void rate(Number(e.key));
        } else if (e.key === 'Enter' && result?.suggestedQuality !== null && result?.suggestedQuality !== undefined) {
          e.preventDefault();
          void rate(result.suggestedQuality);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, phase, selected, hideOptions, optionsRevealed, result, submitAnswer, rate, exitOpen, flagId]);

  const progress = useMemo(
    () => ({ done: counts.answered, total: Math.max(planned, counts.answered) }),
    [counts.answered, planned],
  );

  if (queueQuery.isLoading) return <PageLoader />;
  if (queueQuery.error)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <ErrorState error={queueQuery.error} />
        <div className="mt-6 text-center">
          <Link to="/estudar" className="text-sm font-medium text-primary hover:underline">
            Voltar
          </Link>
        </div>
      </div>
    );
  if (phase === 'done') return <SessionDone summary={summary} />;
  if (!current) return <PageLoader />;

  const busy = phase === 'submitting' || phase === 'rating';
  const answered = phase === 'feedback' || phase === 'rating';

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3">
          <Button variant="ghost" size="icon" aria-label="Sair da sessão" onClick={() => setExitOpen(true)}>
            <X className="h-5 w-5" />
          </Button>
          <div className="flex-1">
            <ProgressBar value={progress.done} max={progress.total} label="Progresso da sessão" />
          </div>
          <div className="flex items-center gap-3 text-sm text-muted tabular">
            <span title="Respondidas">
              {progress.done}/{progress.total}
            </span>
            <span className="hidden items-center gap-1 sm:flex" title="Lembradas">
              <CircleCheck className="h-4 w-4 text-success" /> {counts.passed}
            </span>
            {counts.redrills > 0 && (
              <span className="hidden items-center gap-1 sm:flex" title="Repetições no mesmo dia">
                <Repeat className="h-4 w-4" /> {counts.redrills}
              </span>
            )}
          </div>
          <ThemeToggle className="-mr-2" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-10">
        {lastNote && <p className="mb-3 text-xs text-muted">{lastNote}</p>}
        <Card>
          <CardBody className="p-5 sm:p-7">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="font-medium text-fg">{current.materialTitle}</span>
              <span>·</span>
              <span>{current.topic}</span>
              {current.isNew && !current.isRedrill && <Badge tone="primary">Nova</Badge>}
              {current.isRedrill && (
                <Badge tone="warning">
                  <Repeat className="h-3 w-3" /> Repetição
                </Badge>
              )}
              {mode === 'practice' && <Badge>Prática livre</Badge>}
            </div>
            <h1 className="text-lg font-medium leading-relaxed text-fg sm:text-xl">{current.question}</h1>

            <div className="mt-6">
              {current.type === 'short_answer' ? (
                answered ? null : (
                  <div className="space-y-3">
                    <Textarea
                      ref={textRef}
                      rows={4}
                      value={text}
                      disabled={busy}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Escreva sua resposta — ou apenas tente lembrá-la antes de revelar."
                      aria-label="Sua resposta"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => void submitAnswer()}
                        disabled={!text.trim()}
                        loading={phase === 'submitting' && !!text.trim()}
                      >
                        Verificar resposta
                      </Button>
                      <Button variant="outline" disabled={busy} onClick={() => void submitAnswer({ reveal: true })}>
                        Só mostrar a resposta
                      </Button>
                    </div>
                  </div>
                )
              ) : hideOptions && !optionsRevealed && !answered ? (
                <div className="rounded-xl border border-dashed border-line bg-surface-2 px-5 py-6 text-center">
                  <Sparkles className="mx-auto h-5 w-5 text-primary" />
                  <p className="mt-2 text-sm text-muted">Tente lembrar a resposta antes de ver as alternativas.</p>
                  <Button className="mt-4" variant="soft" onClick={() => setOptionsRevealed(true)}>
                    Mostrar alternativas
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <Options
                    card={current}
                    selected={selected}
                    onSelect={setSelected}
                    result={result}
                    disabled={busy || answered}
                  />
                  {!answered && (
                    <Button onClick={() => void submitAnswer()} disabled={selected === null} loading={phase === 'submitting'}>
                      Confirmar
                    </Button>
                  )}
                </div>
              )}
            </div>

            {!answered && (
              <div className="mt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void submitAnswer({ gaveUp: true })}
                  className="text-sm text-subtle underline-offset-2 hover:text-fg hover:underline"
                >
                  Não sei
                </button>
              </div>
            )}

            {answered && result && (
              <div className="mt-6 border-t border-line pt-6">
                <FeedbackPanel
                  card={current}
                  result={result}
                  userText={text}
                  gaveUp={gaveUp}
                  onFlag={() => setFlagId(current.id)}
                />
              </div>
            )}
          </CardBody>
        </Card>

        {answered && result && (
          <Card className="mt-4">
            <CardBody>
              <RatingPanel
                suggested={result.suggestedQuality}
                practice={mode === 'practice'}
                onRate={(q) => void rate(q)}
                disabled={phase === 'rating'}
              />
            </CardBody>
          </Card>
        )}

        <div className="mt-6 hidden flex-wrap items-center gap-x-5 gap-y-2 text-xs text-subtle md:flex">
          {!answered ? (
            current.type === 'short_answer' ? (
              <span>
                <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd> verificar
              </span>
            ) : (
              <>
                <span>
                  {current.type === 'true_false' ? (
                    <>
                      <Kbd>V</Kbd> / <Kbd>F</Kbd>
                    </>
                  ) : (
                    <>
                      <Kbd>A</Kbd>–<Kbd>{String.fromCharCode(64 + (current.options?.length ?? 4))}</Kbd>
                    </>
                  )}{' '}
                  escolher
                </span>
                <span>
                  <Kbd>Enter</Kbd> confirmar
                </span>
                {hideOptions && !optionsRevealed && (
                  <span>
                    <Kbd>Espaço</Kbd> mostrar alternativas
                  </span>
                )}
              </>
            )
          ) : (
            <>
              <span>
                <Kbd>0</Kbd>–<Kbd>5</Kbd> dar nota
              </span>
              {result?.suggestedQuality !== null && (
                <span>
                  <Kbd>Enter</Kbd> aceitar sugerida
                </span>
              )}
            </>
          )}
        </div>
      </main>

      <FlagModal cardId={flagId} onClose={() => setFlagId(null)} defaultSuspend={false} />
      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title="Sair da sessão?"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setExitOpen(false)}>
              Continuar estudando
            </Button>
            <Button variant="soft" onClick={() => navigate('/estudar')}>
              Sair
            </Button>
            <Button
              onClick={() => {
                setExitOpen(false);
                void finish();
              }}
            >
              Encerrar e ver resumo
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          Suas respostas já foram salvas. Se sair agora, você pode continuar esta sessão depois pela página “Estudar”.
        </p>
        {counts.answered === 0 && (
          <Alert tone="info" className="mt-3">
            Você ainda não respondeu nenhuma pergunta.
          </Alert>
        )}
      </Modal>
    </div>
  );
}
