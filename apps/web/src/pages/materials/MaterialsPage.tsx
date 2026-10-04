import { BookOpen, FileText, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { LinkButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, ProgressBar, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/misc';
import { Badge } from '@/components/ui/badge';
import { formatPercent, formatRelative, pluralize } from '@/lib/format';
import { useMaterials } from '@/lib/queries';

export function MaterialsPage() {
  const materials = useMaterials();
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (materials.data ?? []).filter(
      (m) => !term || m.title.toLowerCase().includes(term) || (m.subject ?? '').toLowerCase().includes(term),
    );
  }, [materials.data, q]);

  return (
    <div>
      <PageHeader
        title="Materiais"
        description="Seus textos de estudo. Cada material vira um conjunto de perguntas para revisar."
        actions={
          <LinkButton to="/materiais/novo" icon={<Plus className="h-4 w-4" />}>
            Novo material
          </LinkButton>
        }
      />

      {materials.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      ) : materials.error ? (
        <ErrorState error={materials.error} onRetry={() => materials.refetch()} />
      ) : materials.data!.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="Nenhum material ainda"
            description="Envie um resumo, uma apostila ou as anotações da aula. A plataforma cria as perguntas para você."
            action={
              <LinkButton to="/materiais/novo" icon={<Plus className="h-4 w-4" />}>
                Adicionar o primeiro material
              </LinkButton>
            }
          />
        </Card>
      ) : (
        <>
          {materials.data!.length > 3 && (
            <div className="relative mb-4 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar por título ou disciplina"
                className="pl-9"
              />
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((m) => (
              <Link key={m.id} to={`/materiais/${m.id}`} className="group">
                <Card className="flex h-full flex-col p-5 transition-shadow group-hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      {m.subject && <Badge>{m.subject}</Badge>}
                      {m.stats.dueNow > 0 && <Badge tone="primary">{m.stats.dueNow} para revisar</Badge>}
                    </div>
                  </div>
                  <h3 className="mt-4 line-clamp-2 font-semibold text-fg group-hover:text-primary">{m.title}</h3>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{m.preview}</p>
                  <div className="mt-auto pt-5">
                    <div className="mb-1.5 flex justify-between text-xs text-muted">
                      <span>{pluralize(m.stats.active, 'pergunta', 'perguntas')}</span>
                      <span className="tabular">Retenção {formatPercent(m.stats.estimatedRetention)}</span>
                    </div>
                    <ProgressBar value={m.stats.estimatedRetention ?? 0} label={`Retenção estimada de ${m.title}`} />
                    <div className="mt-3 text-xs text-subtle">
                      {pluralize(m.wordCount, 'palavra', 'palavras')} · atualizado {formatRelative(m.updatedAt)}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          {filtered.length === 0 && <p className="mt-6 text-sm text-muted">Nenhum material encontrado para “{q}”.</p>}
        </>
      )}
    </div>
  );
}
