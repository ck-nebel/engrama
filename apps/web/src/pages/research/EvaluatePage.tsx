import { Check, ClipboardCheck, Quote } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BloomBadge, TypeBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, EmptyState, PageLoader, ProgressBar } from '@/components/ui/feedback';
import { Field, Segmented, Select, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/misc';
import { errorMessage, useToast } from '@/components/ui/toast';
import { BLOOM, BLOOM_ORDER, DIFFICULTY_LABELS } from '@/lib/constants';
import { cn } from '@/lib/format';
import { useNextEvaluation, useSubmitEvaluation } from '@/lib/queries';
import type { BloomLevel } from '@/lib/types';

const CRITERIA = [
  {
    key: 'relevance',
    label: 'Relevância semântica',
    help: 'A pergunta trata de uma ideia importante do texto (e não de um detalhe irrelevante)?',
  },
  {
    key: 'fidelity',
    label: 'Fidelidade ao texto',
    help: 'A pergunta e a resposta estão corretas e sustentadas pelo material, sem informação externa?',
  },
  { key: 'clarity', label: 'Clareza', help: 'O enunciado é claro, sem ambiguidade, e as alternativas são bem construídas?' },
  {
    key: 'difficultyAdequacy',
    label: 'Adequação da dificuldade',
    help: 'Exige esforço de recuperação sem ser trivial nem impossível (dificuldade desejável)?',
  },
] as const;

type CriterionKey = (typeof CRITERIA)[number]['key'];

/** Avaliação da qualidade das perguntas geradas por especialistas em conteúdo (etapa 3 da metodologia). */
export function EvaluatePage() {
  const next = useNextEvaluation();
  const submit = useSubmitEvaluation();
  const toast = useToast();
  const [ratings, setRatings] = useState<Record<CriterionKey, number | null>>({
    relevance: null,
    fidelity: null,
    clarity: null,
    difficultyAdequacy: null,
  });
  const [bloomAgrees, setBloomAgrees] = useState<'yes' | 'no' | null>(null);
  const [suggested, setSuggested] = useState<BloomLevel | ''>('');
  const [comment, setComment] = useState('');
  const [showText, setShowText] = useState(false);
  const card = next.data?.card;

  useEffect(() => {
    setRatings({ relevance: null, fidelity: null, clarity: null, difficultyAdequacy: null });
    setBloomAgrees(null);
    setSuggested('');
    setComment('');
    setShowText(false);
    window.scrollTo({ top: 0 });
  }, [card?.id]);

  if (next.isLoading) return <PageLoader />;
  const progress = next.data?.progress;
  const complete =
    Object.values(ratings).every((v) => v !== null) && bloomAgrees !== null && (bloomAgrees === 'yes' || suggested);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Avaliar perguntas geradas"
        description="Avalie cada pergunta com base no material de origem. As perguntas aparecem em ordem aleatória."
      />
      {progress && progress.pool > 0 && (
        <div>
          <div className="mb-1.5 flex justify-between text-sm text-muted">
            <span>Seu progresso</span>
            <span className="tabular">
              {progress.evaluated}/{progress.pool}
            </span>
          </div>
          <ProgressBar value={progress.evaluated} max={progress.pool} label="Perguntas avaliadas" />
        </div>
      )}

      {!card ? (
        <Card>
          <EmptyState
            icon={<ClipboardCheck className="h-6 w-6" />}
            title={progress && progress.pool > 0 ? 'Você avaliou todas as perguntas!' : 'Nenhuma pergunta para avaliar'}
            description={
              progress && progress.pool > 0
                ? 'Obrigado pela contribuição.'
                : 'O pesquisador ainda não disponibilizou materiais para avaliação.'
            }
          />
        </Card>
      ) : (
        <>
          <Card>
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <TypeBadge type={card.type} />
                <BloomBadge level={card.bloomLevel} />
                <span className="text-muted">
                  Dificuldade estimada: {card.difficulty} ({DIFFICULTY_LABELS[card.difficulty]}) · Tópico: {card.topic} ·
                  Material: {card.materialTitle}
                </span>
              </div>
              <p className="text-lg font-medium leading-relaxed">{card.question}</p>
              {card.options && (
                <ul className="space-y-1.5">
                  {card.options.map((o, i) => (
                    <li
                      key={i}
                      className={cn(
                        'flex items-start gap-2 rounded-lg px-3 py-2 text-sm',
                        i === card.correctOption ? 'bg-success-soft' : 'bg-surface-2 text-muted',
                      )}
                    >
                      <span className="font-semibold">{card.type === 'multiple_choice' ? String.fromCharCode(65 + i) : ''}</span>
                      <span className="flex-1">{o}</span>
                      {i === card.correctOption && <Check className="h-4 w-4 text-success" aria-label="Correta" />}
                    </li>
                  ))}
                </ul>
              )}
              {card.type === 'short_answer' && (
                <div className="rounded-lg bg-success-soft px-3 py-2 text-sm">
                  <span className="font-medium">Resposta esperada: </span>
                  {card.answer}
                  {card.keyPoints.length > 1 && <div className="mt-1 text-muted">Pontos-chave: {card.keyPoints.join('; ')}</div>}
                </div>
              )}
              {card.explanation && (
                <p className="text-sm text-muted">
                  <span className="font-medium text-fg">Explicação: </span>
                  {card.explanation}
                </p>
              )}
              {card.sourceExcerpt && (
                <blockquote className="flex gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted">
                  <Quote className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="italic">{card.sourceExcerpt}</span>
                </blockquote>
              )}
              <button
                type="button"
                className="text-sm font-medium text-primary hover:underline"
                onClick={() => setShowText(!showText)}
              >
                {showText ? 'Ocultar o material completo' : 'Ver o material completo'}
              </button>
              {showText && (
                <div className="prose-material max-h-96 overflow-y-auto rounded-xl border border-line p-4 text-sm">
                  {card.materialContent}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Sua avaliação" description="1 = muito inadequado · 5 = excelente" />
            <CardBody className="space-y-5">
              {CRITERIA.map((c) => (
                <Field key={c.key} label={c.label} hint={c.help}>
                  <Segmented
                    ariaLabel={c.label}
                    value={ratings[c.key] === null ? '' : String(ratings[c.key])}
                    onChange={(v) => setRatings((r) => ({ ...r, [c.key]: Number(v) }))}
                    options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
                  />
                </Field>
              ))}
              <Field label={`O nível de Bloom indicado (${BLOOM[card.bloomLevel].label}) está correto?`}>
                <div className="flex flex-wrap items-center gap-3">
                  <Segmented
                    ariaLabel="Concorda com o nível de Bloom"
                    value={bloomAgrees ?? ''}
                    onChange={(v) => setBloomAgrees(v as 'yes' | 'no')}
                    options={[
                      { value: 'yes', label: 'Sim' },
                      { value: 'no', label: 'Não' },
                    ]}
                  />
                  {bloomAgrees === 'no' && (
                    <Select
                      value={suggested}
                      onChange={(e) => setSuggested(e.target.value as BloomLevel)}
                      className="w-56"
                      aria-label="Nível sugerido"
                    >
                      <option value="">Qual seria o nível?</option>
                      {BLOOM_ORDER.filter((l) => l !== card.bloomLevel).map((l) => (
                        <option key={l} value={l}>
                          {BLOOM[l].label}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              </Field>
              <Field label="Comentário (opcional)">
                <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
              </Field>
              {submit.error && <Alert tone="danger">{errorMessage(submit.error)}</Alert>}
              <Button
                disabled={!complete}
                loading={submit.isPending}
                onClick={() =>
                  submit.mutate(
                    {
                      cardId: card.id,
                      ...ratings,
                      bloomAgrees: bloomAgrees === 'yes',
                      suggestedBloom: bloomAgrees === 'no' ? suggested : null,
                      comment: comment || null,
                    },
                    { onSuccess: () => toast.success('Avaliação registrada.') },
                  )
                }
              >
                Enviar e ir para a próxima
              </Button>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
