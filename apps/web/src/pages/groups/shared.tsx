import { FlaskConical } from 'lucide-react';
import { LinkButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/misc';
import { cn } from '@/lib/format';

/** "1 dia por semana", "4 dias por semana", "todos os dias". */
export function weeklyGoalLabel(days: number): string {
  if (days >= 7) return 'todos os dias';
  return `${days} ${days === 1 ? 'dia' : 'dias'} por semana`;
}

/** O que os colegas veem — mostrado ao criar um grupo e ao entrar em um, antes de confirmar. */
export function SharingNotice() {
  return (
    <Alert tone="info" title="O que os colegas do grupo veem">
      Seu nome e um resumo da sua atividade de estudo: dias com estudo na semana, número de revisões, taxa de acerto, sequência de
      dias e quando você estudou pela última vez. Suas respostas, perguntas e materiais continuam privados — um material só
      aparece no grupo se você o compartilhar.
    </Alert>
  );
}

/** Grupo de controle da pesquisa: os grupos de estudo ficam indisponíveis (a API também os bloqueia). */
export function GroupsUnavailable() {
  return (
    <div>
      <PageHeader title="Grupos de estudo" />
      <Card>
        <EmptyState
          icon={<FlaskConical className="h-6 w-6" />}
          title="Área indisponível para o grupo de controle"
          description="Durante a pesquisa, estude com os seus métodos habituais. Os grupos de estudo são usados apenas fora do grupo de controle."
          action={
            <LinkButton to="/testes" variant="outline">
              Ver meus testes
            </LinkButton>
          }
        />
      </Card>
    </div>
  );
}

const AVATAR_TONES = [
  'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
  'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
];

/** Inicial do nome, com uma cor fixa por pessoa (só para identificar; a cor não tem significado). */
export function MemberAvatar({ id, name, className }: { id: string; name: string; className?: string }) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <div
      aria-hidden
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
        AVATAR_TONES[hash % AVATAR_TONES.length],
        className,
      )}
    >
      {name.trim().charAt(0).toUpperCase()}
    </div>
  );
}
