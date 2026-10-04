import { CircleCheck, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Alert, PageLoader, ProgressBar } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/form';
import { ConfirmDialog } from '@/components/ui/modal';
import { errorMessage } from '@/components/ui/toast';
import { cn } from '@/lib/format';
import { useStartTest, useSubmitTest } from '@/lib/queries';
import type { TestToTake } from '@/lib/types';

/**
 * Aplicação do teste de retenção. As respostas corretas NÃO são exibidas ao
 * final: mostrar o gabarito seria, por si só, uma intervenção de aprendizagem
 * (efeito de teste) e contaminaria a comparação entre os grupos.
 */
export function TakeTestPage() {
  const { assignmentId } = useParams();
  const start = useStartTest();
  const submit = useSubmitTest();
  const [test, setTest] = useState<TestToTake | null>(null);
  const [answers, setAnswers] = useState<Record<string, { selectedOption?: number; userAnswer?: string }>>({});
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!assignmentId || started.current) return;
    started.current = true;
    start.mutate(assignmentId, { onSuccess: setTest });
  }, [assignmentId, start]);

  if (start.error) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <Alert tone="danger" title="Não foi possível abrir o teste">
          {errorMessage(start.error)}
        </Alert>
        <Link to="/testes" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">
          Voltar aos testes
        </Link>
      </div>
    );
  }
  if (!test) return <PageLoader />;

  if (done) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <Card>
          <CardBody className="p-8 text-center">
            <CircleCheck className="mx-auto h-12 w-12 text-success" />
            <h1 className="mt-4 text-2xl font-semibold">Respostas enviadas!</h1>
            <p className="mt-2 text-muted">
              Obrigado por participar. Para não interferir nos resultados da pesquisa, as respostas corretas não são mostradas.
            </p>
            <LinkButton to="/" className="mt-6">
              Voltar ao início
            </LinkButton>
          </CardBody>
        </Card>
      </div>
    );
  }

  const answeredCount = test.items.filter((it) => {
    const a = answers[it.id];
    return a && (a.selectedOption !== undefined || (a.userAnswer ?? '').trim());
  }).length;

  const send = () =>
    submit.mutate(
      {
        attemptId: test.attempt.id,
        answers: test.items.map((it) => ({
          itemId: it.id,
          selectedOption: answers[it.id]?.selectedOption ?? null,
          userAnswer: answers[it.id]?.userAnswer ?? null,
        })),
      },
      {
        onSuccess: () => {
          setConfirm(false);
          setDone(true);
        },
      },
    );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="sticky top-0 z-10 -mx-4 mb-6 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-b-xl">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-medium uppercase tracking-wide text-primary">
              {test.attempt.phase === 'pre' ? 'Pré-teste' : 'Pós-teste'}
            </div>
            <h1 className="truncate font-semibold">{test.title}</h1>
          </div>
          <span className="shrink-0 text-sm text-muted tabular">
            {answeredCount}/{test.items.length}
          </span>
        </div>
        <ProgressBar className="mt-2" value={answeredCount} max={test.items.length} label="Questões respondidas" />
      </div>

      <Alert tone="info" className="mb-6">
        Responda sem consultar o material. Se não souber, deixe em branco ou escreva o que lembrar — respostas parciais também
        contam.
      </Alert>

      <ol className="space-y-4">
        {test.items.map((it, i) => (
          <li key={it.id}>
            <Card>
              <CardBody>
                <p className="font-medium text-fg">
                  <span className="mr-2 text-subtle tabular">{i + 1}.</span>
                  {it.question}
                </p>
                <div className="mt-4">
                  {it.type === 'short_answer' ? (
                    <Textarea
                      rows={3}
                      value={answers[it.id]?.userAnswer ?? ''}
                      onChange={(e) => setAnswers((a) => ({ ...a, [it.id]: { userAnswer: e.target.value } }))}
                      aria-label={`Resposta da questão ${i + 1}`}
                    />
                  ) : (
                    <div className="grid gap-2" role="radiogroup">
                      {(it.options ?? []).map((o, j) => (
                        <button
                          key={j}
                          type="button"
                          role="radio"
                          aria-checked={answers[it.id]?.selectedOption === j}
                          onClick={() => setAnswers((a) => ({ ...a, [it.id]: { selectedOption: j } }))}
                          className={cn(
                            'flex items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors',
                            answers[it.id]?.selectedOption === j
                              ? 'border-primary bg-primary-soft'
                              : 'border-line hover:bg-surface-2',
                          )}
                        >
                          <span className="font-semibold text-muted">
                            {it.type === 'true_false' ? (j === 0 ? 'V' : 'F') : String.fromCharCode(65 + j)}
                          </span>
                          <span className="flex-1">{o}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </CardBody>
            </Card>
          </li>
        ))}
      </ol>

      {submit.error && (
        <Alert tone="danger" className="mt-4">
          {errorMessage(submit.error)}
        </Alert>
      )}
      <div className="mt-6 flex justify-end">
        <Button size="lg" icon={<Send className="h-4 w-4" />} onClick={() => setConfirm(true)}>
          Enviar respostas
        </Button>
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={send}
        tone="primary"
        loading={submit.isPending}
        title="Enviar as respostas?"
        description={
          answeredCount < test.items.length
            ? `Você deixou ${test.items.length - answeredCount} questão(ões) em branco. Depois de enviar, não será possível alterar.`
            : 'Depois de enviar, não será possível alterar as respostas.'
        }
        confirmLabel="Enviar"
      />
    </div>
  );
}
