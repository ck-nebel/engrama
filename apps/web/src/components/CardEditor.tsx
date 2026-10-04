import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { BLOOM, BLOOM_ORDER, DIFFICULTY_LABELS, QUESTION_TYPE } from '@/lib/constants';
import { useCreateCard, useUpdateCard } from '@/lib/queries';
import type { BloomLevel, Card, QuestionType } from '@/lib/types';

interface Draft {
  type: QuestionType;
  question: string;
  options: string[];
  correctOption: number;
  answer: string;
  keyPoints: string;
  explanation: string;
  topic: string;
  bloomLevel: BloomLevel;
  difficulty: number;
}

function fromCard(c?: Card): Draft {
  return {
    type: c?.type ?? 'multiple_choice',
    question: c?.question ?? '',
    options: c?.type === 'multiple_choice' && c.options ? [...c.options] : ['', '', '', ''],
    correctOption: c?.correctOption ?? 0,
    answer: c?.type === 'short_answer' ? c.answer : '',
    keyPoints: c?.keyPoints?.join('\n') ?? '',
    explanation: c?.explanation ?? '',
    topic: c?.topic ?? '',
    bloomLevel: c?.bloomLevel ?? 'remember',
    difficulty: c?.difficulty ?? 3,
  };
}

/** Criação/edição manual de perguntas (o estudante tem a palavra final sobre o conteúdo). */
export function CardEditor({
  open,
  onClose,
  card,
  materialId,
}: {
  open: boolean;
  onClose: () => void;
  card?: Card;
  materialId: string;
}) {
  const [d, setD] = useState<Draft>(() => fromCard(card));
  const [error, setError] = useState<string | null>(null);
  const create = useCreateCard();
  const update = useUpdateCard();
  const toast = useToast();

  useEffect(() => {
    if (open) {
      setD(fromCard(card));
      setError(null);
    }
  }, [open, card]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const save = () => {
    setError(null);
    const body: Record<string, unknown> = {
      question: d.question,
      explanation: d.explanation,
      topic: d.topic || null,
      bloomLevel: d.bloomLevel,
      difficulty: d.difficulty,
    };
    if (d.type === 'multiple_choice') {
      body.options = d.options.map((o) => o.trim());
      body.correctOption = d.correctOption;
    } else if (d.type === 'true_false') {
      body.correctOption = d.correctOption;
    } else {
      body.answer = d.answer;
      body.keyPoints = d.keyPoints
        .split('\n')
        .map((k) => k.trim())
        .filter(Boolean);
    }
    const onError = (e: unknown) => setError(errorMessage(e));
    if (card) {
      update.mutate(
        { id: card.id, ...body },
        {
          onSuccess: () => {
            toast.success('Pergunta atualizada.');
            onClose();
          },
          onError,
        },
      );
    } else {
      create.mutate(
        { ...body, materialId, type: d.type },
        {
          onSuccess: () => {
            toast.success('Pergunta criada.');
            onClose();
          },
          onError,
        },
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={card ? 'Editar pergunta' : 'Nova pergunta'}
      description={
        card ? 'Corrija o que for preciso. O progresso de revisão é mantido.' : 'Adicione uma pergunta própria a este material.'
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} loading={create.isPending || update.isPending}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {!card && (
          <Field label="Tipo">
            <Segmented
              value={d.type}
              onChange={(t) => set('type', t)}
              options={(Object.keys(QUESTION_TYPE) as QuestionType[]).map((t) => ({ value: t, label: QUESTION_TYPE[t].label }))}
            />
          </Field>
        )}
        <Field label={d.type === 'true_false' ? 'Afirmação' : 'Enunciado'}>
          <Textarea rows={3} value={d.question} onChange={(e) => set('question', e.target.value)} />
        </Field>

        {d.type === 'multiple_choice' && (
          <Field label="Alternativas" hint="Marque a alternativa correta. De 3 a 5 alternativas.">
            <div className="space-y-2">
              {d.options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct"
                    checked={d.correctOption === i}
                    onChange={() => set('correctOption', i)}
                    className="h-4 w-4 accent-[var(--app-primary)]"
                    aria-label={`Alternativa ${String.fromCharCode(65 + i)} é a correta`}
                  />
                  <span className="w-5 text-sm font-semibold text-muted">{String.fromCharCode(65 + i)}</span>
                  <Input
                    value={o}
                    onChange={(e) =>
                      set(
                        'options',
                        d.options.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remover alternativa"
                    disabled={d.options.length <= 3}
                    onClick={() =>
                      setD((x) => ({
                        ...x,
                        options: x.options.filter((_, j) => j !== i),
                        correctOption: x.correctOption === i ? 0 : x.correctOption > i ? x.correctOption - 1 : x.correctOption,
                      }))
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {d.options.length < 5 && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Plus className="h-4 w-4" />}
                  onClick={() => set('options', [...d.options, ''])}
                >
                  Adicionar alternativa
                </Button>
              )}
            </div>
          </Field>
        )}

        {d.type === 'true_false' && (
          <Field label="A afirmação é…">
            <Segmented
              value={String(d.correctOption) as '0' | '1'}
              onChange={(v) => set('correctOption', Number(v))}
              options={[
                { value: '0', label: 'Verdadeira' },
                { value: '1', label: 'Falsa' },
              ]}
            />
          </Field>
        )}

        {d.type === 'short_answer' && (
          <>
            <Field label="Resposta esperada">
              <Textarea rows={2} value={d.answer} onChange={(e) => set('answer', e.target.value)} />
            </Field>
            <Field label="Pontos-chave (um por linha)" hint="Usados para corrigir a sua resposta.">
              <Textarea rows={3} value={d.keyPoints} onChange={(e) => set('keyPoints', e.target.value)} />
            </Field>
          </>
        )}

        <Field label="Explicação (feedback)">
          <Textarea rows={2} value={d.explanation} onChange={(e) => set('explanation', e.target.value)} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Tópico">
            <Input value={d.topic} onChange={(e) => set('topic', e.target.value)} placeholder="Geral" />
          </Field>
          <Field label="Nível de Bloom">
            <Select value={d.bloomLevel} onChange={(e) => set('bloomLevel', e.target.value as BloomLevel)}>
              {BLOOM_ORDER.map((l) => (
                <option key={l} value={l}>
                  {BLOOM[l].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Dificuldade">
            <Select value={d.difficulty} onChange={(e) => set('difficulty', Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} — {DIFFICULTY_LABELS[n]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
