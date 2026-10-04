import { CircleCheck, ClipboardCheck, Lock } from 'lucide-react';
import { LinkButton } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { EmptyState, PageLoader } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/misc';
import { Badge } from '@/components/ui/badge';
import { useMyTests } from '@/lib/queries';

export function MyTestsPage() {
  const tests = useMyTests();
  if (tests.isLoading) return <PageLoader />;
  const items = tests.data ?? [];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Testes de retenção"
        description="Testes da pesquisa, liberados pelo pesquisador em momentos específicos (antes e depois do período de estudo)."
      />
      {items.length === 0 ? (
        <Card>
          <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title="Nenhum teste atribuído a você" />
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((t) => (
            <Card key={t.assignmentId}>
              <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-semibold text-fg">{t.title}</h2>
                  {t.description && <p className="mt-0.5 text-sm text-muted">{t.description}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge tone={t.completed.pre ? 'success' : 'neutral'}>
                      {t.completed.pre && <CircleCheck className="h-3 w-3" />} Pré-teste{' '}
                      {t.completed.pre ? 'respondido' : 'pendente'}
                    </Badge>
                    <Badge tone={t.completed.post ? 'success' : 'neutral'}>
                      {t.completed.post && <CircleCheck className="h-3 w-3" />} Pós-teste{' '}
                      {t.completed.post ? 'respondido' : 'pendente'}
                    </Badge>
                  </div>
                </div>
                {t.available ? (
                  <LinkButton to={`/testes/${t.assignmentId}`}>
                    Responder {t.phase === 'pre' ? 'pré-teste' : 'pós-teste'}
                  </LinkButton>
                ) : (
                  <span className="flex items-center gap-1.5 text-sm text-subtle">
                    <Lock className="h-4 w-4" /> {t.phase ? 'Já respondido' : 'Aguardando liberação'}
                  </span>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
