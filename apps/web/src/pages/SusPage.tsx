import { ClipboardList, PartyPopper } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Alert, PageLoader } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/misc';
import { errorMessage } from '@/components/ui/toast';
import { cn, formatDate, formatNumber } from '@/lib/format';
import { useSubmitSus, useSus } from '@/lib/queries';

const SCALE = [
  { value: 1, label: 'Discordo totalmente' },
  { value: 2, label: 'Discordo' },
  { value: 3, label: 'Neutro' },
  { value: 4, label: 'Concordo' },
  { value: 5, label: 'Concordo totalmente' },
];

/** Questionário System Usability Scale (SUS), 10 itens, escala de 1 a 5. */
export function SusPage() {
  const sus = useSus();
  const submit = useSubmitSus();
  const [answers, setAnswers] = useState<(number | null)[]>(Array(10).fill(null));
  const [comment, setComment] = useState('');
  const [result, setResult] = useState<{ score: number; grade: string } | null>(null);

  if (sus.isLoading || !sus.data) return <PageLoader />;
  const complete = answers.every((a) => a !== null);

  if (result) {
    return (
      <div className="mx-auto max-w-xl">
        <Card>
          <CardBody className="p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <PartyPopper className="h-7 w-7" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold">Obrigado pela avaliação!</h1>
            <p className="mt-2 text-muted">Sua opinião ajuda a melhorar a plataforma e faz parte da validação da pesquisa.</p>
            <div className="mt-6 text-sm text-muted">Pontuação SUS desta resposta</div>
            <div className="text-5xl font-semibold tracking-tight">{formatNumber(result.score, 1)}</div>
            <div className="mt-1 text-sm text-muted">{result.grade} (a média de referência é 68)</div>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Avaliar a plataforma"
        description="Questionário de usabilidade SUS (System Usability Scale). Responda pensando na sua experiência até agora — não há respostas certas ou erradas."
      />
      {sus.data.latest && (
        <Alert tone="info" className="mb-6">
          Você já respondeu em {formatDate(sus.data.latest.createdAt)}. Pode responder de novo se a pesquisa solicitar.
        </Alert>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!complete) return;
          submit.mutate(
            { answers: answers as number[], comment: comment.trim() || undefined },
            { onSuccess: (r) => setResult(r) },
          );
        }}
      >
        {sus.data.items.map((item, i) => (
          <Card key={i}>
            <CardBody>
              <fieldset>
                <legend className="text-[15px] font-medium text-fg">
                  <span className="mr-2 text-subtle tabular">{i + 1}.</span>
                  {item}
                </legend>
                <div className="mt-4 grid grid-cols-5 gap-2">
                  {SCALE.map((s) => (
                    <label
                      key={s.value}
                      className={cn(
                        'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-center transition-colors',
                        answers[i] === s.value ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2',
                      )}
                    >
                      <input
                        type="radio"
                        name={`q${i}`}
                        value={s.value}
                        checked={answers[i] === s.value}
                        onChange={() => setAnswers((a) => a.map((x, j) => (j === i ? s.value : x)))}
                        className="sr-only"
                      />
                      <span className="text-lg font-semibold tabular">{s.value}</span>
                      <span className="hidden text-[11px] leading-tight text-muted sm:block">{s.label}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] text-subtle sm:hidden">
                  <span>Discordo totalmente</span>
                  <span>Concordo totalmente</span>
                </div>
              </fieldset>
            </CardBody>
          </Card>
        ))}
        <Card>
          <CardBody>
            <Field label="Comentários (opcional)" hint="O que funcionou bem? O que poderia melhorar?">
              <Textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={3000} />
            </Field>
          </CardBody>
        </Card>
        {submit.error && <Alert tone="danger">{errorMessage(submit.error)}</Alert>}
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-muted tabular">{answers.filter((a) => a !== null).length}/10 respondidas</span>
          <Button
            type="submit"
            size="lg"
            icon={<ClipboardList className="h-4 w-4" />}
            disabled={!complete}
            loading={submit.isPending}
          >
            Enviar respostas
          </Button>
        </div>
      </form>
    </div>
  );
}
