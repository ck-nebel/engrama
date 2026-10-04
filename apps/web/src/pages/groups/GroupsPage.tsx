import { KeyRound, Plus, Share2, Target, Users } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Alert, EmptyState, ErrorState, ProgressBar, Skeleton } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/misc';
import { Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { isStudyBlocked } from '@/lib/access';
import { cn, normalizeInviteCode, pluralize } from '@/lib/format';
import { useGroups, useJoinGroup, useMe } from '@/lib/queries';
import type { GroupListItem } from '@/lib/types';
import { GroupFormModal } from './GroupFormModal';
import { GroupsUnavailable, SharingNotice } from './shared';

function JoinGroupModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const formId = useId();
  const inputId = useId();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const join = useJoinGroup();
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setCode('');
      setError(null);
    }
  }, [open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (normalizeInviteCode(code).length !== 8) return setError('O código tem 8 letras e números, como ABCD-EFGH.');
    join.mutate(code, {
      onSuccess: (r) => {
        toast.success(`Você entrou no grupo “${r.group.name}”.`);
        onClose();
        navigate(`/grupos/${r.group.id}`);
      },
      onError: (err) => setError(errorMessage(err)),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Entrar em um grupo"
      description="Peça o código de convite a alguém que já participa do grupo."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} loading={join.isPending}>
            Entrar no grupo
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4" noValidate>
        <Field
          label="Código de convite"
          htmlFor={inputId}
          hint="8 letras e números. Não faz diferença usar maiúsculas, minúsculas ou hífen."
        >
          <Input
            id={inputId}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD-EFGH"
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="h-12 text-center font-mono text-lg tracking-[0.2em]"
          />
        </Field>
        <SharingNotice />
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Modal>
  );
}

function GroupCard({ group: g }: { group: GroupListItem }) {
  const met = g.daysThisWeek >= g.weeklyGoalDays;
  return (
    <Link to={`/grupos/${g.id}`} className="group">
      <Card className="flex h-full flex-col p-5 transition-shadow group-hover:shadow-md">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Users className="h-5 w-5" />
          </div>
          <div className="flex flex-wrap justify-end gap-1">
            {g.isOwner && <Badge tone="info">Responsável</Badge>}
            <Badge>{pluralize(g.memberCount, 'membro', 'membros')}</Badge>
          </div>
        </div>
        <h3 className="mt-4 line-clamp-2 font-semibold text-fg group-hover:text-primary">{g.name}</h3>
        {g.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{g.description}</p>}
        <div className="mt-auto pt-5">
          <div className="mb-1.5 flex justify-between gap-2 text-xs text-muted">
            <span>Sua semana</span>
            <span className={cn('tabular', met && 'font-medium text-success')}>
              {g.daysThisWeek} de {pluralize(g.weeklyGoalDays, 'dia', 'dias')}
            </span>
          </div>
          <ProgressBar
            value={g.daysThisWeek}
            max={g.weeklyGoalDays}
            tone={met ? 'success' : 'primary'}
            label={`Sua semana em ${g.name}: ${g.daysThisWeek} de ${g.weeklyGoalDays} dias com estudo`}
          />
          <div className="mt-3 space-y-0.5 text-xs text-subtle">
            <div>{pluralize(g.reviews7d, 'revisão', 'revisões')} do grupo nos últimos 7 dias</div>
            <div>
              {g.membersMeetingGoal} de {g.memberCount} {g.memberCount === 1 ? 'atingiu' : 'atingiram'} a meta
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}

const STEPS = [
  {
    icon: <Target className="h-5 w-5" />,
    title: 'Combinem uma meta',
    text: 'Em quantos dias da semana cada um vai estudar. Constância rende mais do que maratonas na véspera da prova.',
  },
  {
    icon: <Users className="h-5 w-5" />,
    title: 'Acompanhem a semana',
    text: 'Cada membro vê um resumo da atividade dos colegas — dias com estudo, revisões e sequência —, nunca as respostas.',
  },
  {
    icon: <Share2 className="h-5 w-5" />,
    title: 'Compartilhem materiais',
    text: 'Importe o material de um colega com as perguntas já geradas e estude no seu próprio ritmo.',
  },
];

function NoGroups({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  return (
    <div className="space-y-4">
      <Card>
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Você ainda não participa de nenhum grupo"
          description="Crie um grupo e convide colegas com um código, ou entre no grupo de alguém com o código que recebeu."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" icon={<KeyRound className="h-4 w-4" />} onClick={onJoin}>
                Tenho um código
              </Button>
              <Button icon={<Plus className="h-4 w-4" />} onClick={onCreate}>
                Criar o primeiro grupo
              </Button>
            </div>
          }
        />
      </Card>
      <Card>
        <CardBody className="grid gap-6 p-6 md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.title} className="flex gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                {s.icon}
              </div>
              <div>
                <div className="font-semibold text-fg">{s.title}</div>
                <div className="text-sm text-muted">{s.text}</div>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

export function GroupsPage() {
  const me = useMe();
  const blocked = isStudyBlocked(me.data);
  const groups = useGroups(!blocked);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  if (blocked) return <GroupsUnavailable />;

  return (
    <div>
      <PageHeader
        title="Grupos de estudo"
        description="Estudar com colegas ajuda a manter a constância: o grupo combina uma meta de dias de estudo por semana, cada um acompanha o progresso de todos e vocês podem compartilhar materiais já com as perguntas."
        actions={
          <>
            <Button variant="outline" icon={<KeyRound className="h-4 w-4" />} onClick={() => setJoinOpen(true)}>
              Entrar com código
            </Button>
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreateOpen(true)}>
              Criar grupo
            </Button>
          </>
        }
      />

      {groups.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : groups.error ? (
        <ErrorState error={groups.error} onRetry={() => groups.refetch()} />
      ) : groups.data!.length === 0 ? (
        <NoGroups onCreate={() => setCreateOpen(true)} onJoin={() => setJoinOpen(true)} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.data!.map((g) => (
            <GroupCard key={g.id} group={g} />
          ))}
        </div>
      )}

      <GroupFormModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <JoinGroupModal open={joinOpen} onClose={() => setJoinOpen(false)} />
    </div>
  );
}
