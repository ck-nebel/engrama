import {
  ArrowLeft,
  CalendarCheck,
  Check,
  CircleCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  ListChecks,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Target,
  Trash2,
  UserMinus,
  Users,
} from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader, ProgressBar, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { Section, StatTile } from '@/components/ui/misc';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { isStudyBlocked } from '@/lib/access';
import { ApiError } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import {
  cn,
  firstName,
  formatDate,
  formatInviteCode,
  formatNumber,
  formatPercent,
  formatRelative,
  pluralize,
} from '@/lib/format';
import {
  useDeleteGroup,
  useGroup,
  useImportSharedMaterial,
  useLeaveGroup,
  useMaterials,
  useMe,
  useRegenerateInviteCode,
  useRemoveGroupMember,
  useShareMaterial,
  useUnshareMaterial,
} from '@/lib/queries';
import type { GroupDetail, GroupMember, GroupSharedMaterial } from '@/lib/types';
import { GroupFormModal } from './GroupFormModal';
import { GroupsUnavailable, MemberAvatar, weeklyGoalLabel } from './shared';

const dias = (n: number) => (n === 1 ? 'dia' : 'dias');

function BackLink() {
  return (
    <Link to="/grupos" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
      <ArrowLeft className="h-4 w-4" /> Grupos
    </Link>
  );
}

function InviteCodeCard({ group }: { group: GroupDetail['group'] }) {
  const inputId = useId();
  const toast = useToast();
  const regenerate = useRegenerateInviteCode(group.id);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const code = formatInviteCode(group.inviteCode);

  const copy = async () => {
    if (await copyText(code)) toast.success(`Código ${code} copiado.`);
    else toast.error('Não foi possível copiar automaticamente. Selecione o código e copie.');
  };

  return (
    <div className="w-full rounded-2xl border border-line bg-surface p-4 shadow-card lg:w-80">
      <label htmlFor={inputId} className="text-xs font-semibold uppercase tracking-wide text-subtle">
        Código de convite
      </label>
      <div className="mt-2 flex gap-2">
        <Input
          id={inputId}
          readOnly
          value={code}
          onFocus={(e) => e.currentTarget.select()}
          className="h-11 bg-surface-2 text-center font-mono text-lg font-semibold tracking-[0.2em]"
        />
        <Button variant="outline" className="h-11" icon={<Copy className="h-4 w-4" />} onClick={() => void copy()}>
          Copiar
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">Envie aos colegas: eles entram em Grupos → Entrar com código.</p>
      {group.isOwner && (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 mt-1"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => setConfirmOpen(true)}
          >
            Gerar novo código
          </Button>
          <ConfirmDialog
            open={confirmOpen}
            onClose={() => setConfirmOpen(false)}
            tone="primary"
            title="Gerar um novo código?"
            description={`O código atual (${code}) deixará de funcionar. Quem já está no grupo continua participando.`}
            confirmLabel="Gerar novo código"
            loading={regenerate.isPending}
            onConfirm={() =>
              regenerate.mutate(undefined, {
                onSuccess: (r) => {
                  toast.success(`Novo código de convite: ${formatInviteCode(r.group.inviteCode)}.`);
                  setConfirmOpen(false);
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          />
        </>
      )}
    </div>
  );
}

function WeekSummary({ detail }: { detail: GroupDetail }) {
  const { summary, group, members } = detail;
  const goal = group.weeklyGoalDays;
  const me = members.find((m) => m.isMe);
  const myDays = me?.daysThisWeek ?? 0;
  const missing = Math.max(0, goal - myDays);
  return (
    <Section title="Semana do grupo" description={`Últimos 7 dias. A meta de cada membro é estudar ${weeklyGoalLabel(goal)}.`}>
      <Card className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-fg">Progresso coletivo rumo à meta</span>
          <span className="text-sm font-semibold tabular text-fg">{formatPercent(summary.goalProgress)}</span>
        </div>
        <ProgressBar
          className="mt-2"
          value={summary.goalProgress}
          tone={summary.goalProgress >= 1 ? 'success' : 'primary'}
          label="Progresso coletivo rumo à meta da semana"
        />
        <p className="mt-2 text-xs text-muted">
          Soma dos dias de estudo de cada membro nesta semana, até a meta de cada um: o grupo chega a 100% quando todos a cumprem.
        </p>
      </Card>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile
          label="Atingiram a meta"
          icon={<Target className="h-4 w-4" />}
          value={`${summary.membersMeetingGoal} de ${summary.memberCount}`}
          hint={summary.memberCount === 1 ? 'membro do grupo' : 'membros do grupo'}
        />
        <StatTile
          label="Revisões do grupo"
          icon={<ListChecks className="h-4 w-4" />}
          value={formatNumber(summary.reviews7d)}
          hint="nos últimos 7 dias"
        />
        <StatTile
          label="Dias com estudo"
          icon={<CalendarCheck className="h-4 w-4" />}
          value={`${summary.activeDays7d} de 7`}
          hint="dias em que alguém do grupo estudou"
        />
        <StatTile
          label="Sua semana"
          icon={<Flame className="h-4 w-4" />}
          value={`${myDays} de ${goal} ${dias(goal)}`}
          hint={
            me?.goalMet
              ? `Meta cumprida! Sequência de ${pluralize(me.currentStreak, 'dia', 'dias')}.`
              : `${missing === 1 ? 'Falta' : 'Faltam'} ${pluralize(missing, 'dia', 'dias')} para a meta`
          }
        />
      </div>
    </Section>
  );
}

function MemberStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-2 py-1.5">
      <dt className="text-[11px] text-subtle">{label}</dt>
      <dd className="text-sm font-semibold tabular text-fg">{value}</dd>
    </div>
  );
}

function MemberRow({
  member: m,
  goal,
  manage,
  onRemove,
}: {
  member: GroupMember;
  goal: number;
  manage: boolean;
  onRemove: () => void;
}) {
  return (
    <li
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 py-4 md:gap-x-6',
        manage ? 'md:grid-cols-[minmax(0,1fr)_11rem_15rem_2.25rem]' : 'md:grid-cols-[minmax(0,1fr)_11rem_15rem]',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <MemberAvatar id={m.userId} name={m.name} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-fg">{m.name}</span>
            {m.isMe && <Badge tone="primary">você</Badge>}
            {m.isOwner && <Badge tone="info">responsável</Badge>}
            {m.goalMet && (
              <Badge tone="success">
                <Check className="h-3 w-3" aria-hidden /> Meta cumprida
              </Badge>
            )}
          </div>
          <div className="mt-0.5 text-xs text-muted">
            {m.lastStudiedAt ? `Último estudo ${formatRelative(m.lastStudiedAt)}` : 'Ainda não estudou'}
          </div>
        </div>
      </div>
      {manage &&
        (m.isMe ? (
          <span aria-hidden className="md:order-last" />
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="md:order-last"
            aria-label={`Remover ${m.name} do grupo`}
            title="Remover do grupo"
            onClick={onRemove}
          >
            <UserMinus className="h-4 w-4" />
          </Button>
        ))}
      <div className="col-span-2 md:col-span-1">
        <div className="mb-1.5 flex items-baseline justify-between text-xs">
          <span className="text-muted">Semana</span>
          <span className="font-medium tabular text-fg">
            {m.daysThisWeek}/{goal} {dias(goal)}
          </span>
        </div>
        <ProgressBar
          value={m.daysThisWeek}
          max={goal}
          tone={m.goalMet ? 'success' : 'primary'}
          label={`${m.name}: ${m.daysThisWeek} de ${goal} dias de estudo na semana`}
        />
      </div>
      <dl className="col-span-2 grid grid-cols-3 gap-2 text-center md:col-span-1">
        <MemberStat label="Revisões" value={formatNumber(m.reviews7d)} />
        <MemberStat label="Acertos" value={formatPercent(m.accuracy7d)} />
        <MemberStat label="Sequência" value={pluralize(m.currentStreak, 'dia', 'dias')} />
      </dl>
    </li>
  );
}

function MembersCard({ detail, onRemove }: { detail: GroupDetail; onRemove: (m: GroupMember) => void }) {
  const { group, members } = detail;
  return (
    <Card>
      <CardHeader
        icon={<Users className="h-5 w-5" />}
        title={
          <span className="flex items-center gap-2">
            Membros
            <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted tabular">
              {members.length}
            </span>
          </span>
        }
        description="Cada membro vê apenas o nome e este resumo dos últimos 7 dias — nunca as respostas."
      />
      <CardBody className="pt-2">
        <ul aria-label="Membros do grupo" className="divide-y divide-line">
          {members.map((m) => (
            <MemberRow
              key={m.userId}
              member={m}
              goal={group.weeklyGoalDays}
              manage={group.isOwner}
              onRemove={() => onRemove(m)}
            />
          ))}
        </ul>
        {members.length === 1 && (
          <p className="mt-2 rounded-xl bg-surface-2 px-4 py-3 text-sm text-muted">
            Por enquanto, só você. Envie o código de convite para os colegas entrarem no grupo.
          </p>
        )}
      </CardBody>
    </Card>
  );
}

function SharedMaterialsCard({
  detail,
  onShare,
  onUnshare,
}: {
  detail: GroupDetail;
  onShare: () => void;
  onUnshare: (s: GroupSharedMaterial) => void;
}) {
  const { group, sharedMaterials } = detail;
  const toast = useToast();
  const importMaterial = useImportSharedMaterial(group.id);

  const doImport = (s: GroupSharedMaterial) =>
    importMaterial.mutate(s.shareId, {
      onSuccess: (r) =>
        toast.success(
          r.alreadyImported
            ? `Você já tinha importado “${s.title}”.`
            : `“${s.title}” foi importado com ${pluralize(r.cardsImported, 'pergunta', 'perguntas')} e já está nos seus materiais.`,
        ),
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <Card>
      <div className="flex flex-col gap-3 px-5 pt-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 text-primary">
            <Share2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-fg">Materiais compartilhados</h2>
            <p className="mt-0.5 text-sm text-muted">
              Importe uma cópia com as perguntas já geradas: ela vai para os seus materiais e segue o seu próprio agendamento.
            </p>
          </div>
        </div>
        <Button variant="soft" size="sm" className="self-start" icon={<Plus className="h-4 w-4" />} onClick={onShare}>
          Compartilhar um material
        </Button>
      </div>
      <CardBody className="pt-2">
        {sharedMaterials.length === 0 ? (
          <EmptyState
            className="py-8"
            icon={<FileText className="h-6 w-6" />}
            title="Nenhum material compartilhado ainda"
            description="Compartilhe um resumo ou uma apostila: os colegas importam o texto com as perguntas e estudam no próprio ritmo."
          />
        ) : (
          <ul aria-label="Materiais compartilhados" className="divide-y divide-line">
            {sharedMaterials.map((s) => (
              <li key={s.shareId} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-fg">{s.title}</span>
                      {s.subject && <Badge>{s.subject}</Badge>}
                    </div>
                    <div className="mt-0.5 text-xs text-muted">
                      {pluralize(s.activeCardCount, 'pergunta', 'perguntas')} · {pluralize(s.wordCount, 'palavra', 'palavras')}
                    </div>
                    <div className="text-xs text-subtle">
                      Compartilhado por {s.isMine ? 'você' : s.sharedBy.name} {formatRelative(s.sharedAt)}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-[3.25rem] sm:justify-end sm:pl-0">
                  {s.isMine ? (
                    <LinkButton
                      to={`/materiais/${s.materialId}`}
                      size="sm"
                      variant="outline"
                      icon={<ExternalLink className="h-3.5 w-3.5" />}
                    >
                      Abrir
                    </LinkButton>
                  ) : s.importedMaterialId ? (
                    <LinkButton
                      to={`/materiais/${s.importedMaterialId}`}
                      size="sm"
                      variant="outline"
                      icon={<CircleCheck className="h-3.5 w-3.5 text-success" />}
                    >
                      Já importado · abrir
                    </LinkButton>
                  ) : (
                    <Button
                      size="sm"
                      variant="soft"
                      icon={<Download className="h-3.5 w-3.5" />}
                      loading={importMaterial.isPending && importMaterial.variables === s.shareId}
                      disabled={importMaterial.isPending}
                      onClick={() => doImport(s)}
                    >
                      Importar para meus materiais
                    </Button>
                  )}
                  {(s.isMine || group.isOwner) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger hover:text-danger"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => onUnshare(s)}
                    >
                      Remover do grupo
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function ShareMaterialModal({ detail, onClose }: { detail: GroupDetail; onClose: () => void }) {
  const materials = useMaterials();
  const share = useShareMaterial(detail.group.id);
  const toast = useToast();
  const sharedIds = new Set(detail.sharedMaterials.map((s) => s.materialId));
  const items = materials.data ?? [];

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Compartilhar um material"
      description="Os membros poderão importar uma cópia do texto e das perguntas ativas. Suas respostas e o seu progresso continuam só seus."
      footer={
        <Button variant="outline" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      {materials.isLoading ? (
        <Skeleton className="h-40" />
      ) : materials.error ? (
        <ErrorState error={materials.error} onRetry={() => materials.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          className="py-8"
          icon={<FileText className="h-6 w-6" />}
          title="Você ainda não tem materiais"
          description="Envie um material e gere as perguntas para compartilhá-lo com o grupo."
          action={
            <LinkButton to="/materiais/novo" icon={<Plus className="h-4 w-4" />}>
              Novo material
            </LinkButton>
          }
        />
      ) : (
        <ul aria-label="Seus materiais" className="space-y-2">
          {items.map((m) => (
            <li key={m.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-fg">{m.title}</div>
                <div className="text-xs text-muted">
                  {[m.subject, pluralize(m.stats.active, 'pergunta', 'perguntas')].filter(Boolean).join(' · ')}
                </div>
              </div>
              {sharedIds.has(m.id) ? (
                <Badge tone="success">
                  <Check className="h-3 w-3" aria-hidden /> Já compartilhado
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="soft"
                  icon={<Share2 className="h-3.5 w-3.5" />}
                  loading={share.isPending && share.variables === m.id}
                  disabled={share.isPending}
                  onClick={() =>
                    share.mutate(m.id, {
                      onSuccess: () => toast.success(`“${m.title}” foi compartilhado com o grupo.`),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  Compartilhar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function GroupNotFound() {
  return (
    <div className="space-y-4">
      <BackLink />
      <Card>
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Grupo não encontrado"
          description="O grupo pode ter sido excluído, ou você não faz mais parte dele."
          action={
            <LinkButton to="/grupos" variant="outline">
              Ver meus grupos
            </LinkButton>
          }
        />
      </Card>
    </div>
  );
}

export function GroupDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const me = useMe();
  const blocked = isStudyBlocked(me.data);
  const detail = useGroup(id, !blocked);
  const leave = useLeaveGroup(id);
  const del = useDeleteGroup(id);
  const removeMember = useRemoveGroupMember(id);
  const unshare = useUnshareMaterial(id);
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirm, setConfirm] = useState<'leave' | 'delete' | null>(null);
  const [removing, setRemoving] = useState<GroupMember | null>(null);
  const [unsharing, setUnsharing] = useState<GroupSharedMaterial | null>(null);

  if (blocked) return <GroupsUnavailable />;
  if (detail.isLoading) return <PageLoader />;
  if (detail.error instanceof ApiError && detail.error.status === 404) return <GroupNotFound />;
  if (detail.error || !detail.data) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />;

  const d = detail.data;
  const { group, summary, members } = d;
  // Mesmo critério da API: quem entrou primeiro assume o grupo quando o responsável sai.
  const successor = members
    .filter((m) => !m.isMe)
    .sort((a, b) => (a.joinedAt === b.joinedAt ? (a.userId < b.userId ? -1 : 1) : a.joinedAt < b.joinedAt ? -1 : 1))[0];
  const leaveDescription = !group.isOwner
    ? 'Você deixará de ver o grupo, e os colegas deixarão de ver a sua atividade. Os materiais que você compartilhou saem do grupo (as cópias já importadas continuam com quem importou). Para voltar, será preciso um código de convite.'
    : successor
      ? `Você é o responsável por este grupo: ao sair, a responsabilidade passa para ${successor.name}, o membro mais antigo. Os materiais que você compartilhou saem do grupo.`
      : 'Você é o único membro: ao sair, o grupo será excluído.';
  const exit = (message: string) => {
    toast.success(message);
    navigate('/grupos', { replace: true });
  };

  return (
    <div className="space-y-6">
      <div>
        <BackLink />
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">
                <Users className="h-3 w-3" aria-hidden /> {pluralize(summary.memberCount, 'membro', 'membros')}
              </Badge>
              <Badge>
                <Target className="h-3 w-3" aria-hidden /> Meta: {weeklyGoalLabel(group.weeklyGoalDays)}
              </Badge>
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{group.name}</h1>
            {group.description && <p className="mt-1 max-w-2xl text-sm text-muted sm:text-base">{group.description}</p>}
            <p className="mt-2 text-xs text-subtle">
              Responsável: {group.isOwner ? 'você' : (group.owner?.name ?? '—')} · criado em {formatDate(group.createdAt)}
            </p>
          </div>
          <InviteCodeCard group={group} />
        </div>
      </div>

      <WeekSummary detail={d} />
      <MembersCard detail={d} onRemove={setRemoving} />
      <SharedMaterialsCard detail={d} onShare={() => setShareOpen(true)} onUnshare={setUnsharing} />

      <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="outline"
          className="self-start"
          icon={<LogOut className="h-4 w-4" />}
          onClick={() => setConfirm('leave')}
        >
          Sair do grupo
        </Button>
        {group.isOwner && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditOpen(true)}>
              Editar grupo
            </Button>
            <Button
              variant="ghost"
              className="text-danger hover:text-danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => setConfirm('delete')}
            >
              Excluir grupo
            </Button>
          </div>
        )}
      </div>

      <GroupFormModal open={editOpen} onClose={() => setEditOpen(false)} group={group} />
      {shareOpen && <ShareMaterialModal detail={d} onClose={() => setShareOpen(false)} />}
      <ConfirmDialog
        open={confirm === 'leave'}
        onClose={() => setConfirm(null)}
        title="Sair do grupo?"
        description={leaveDescription}
        confirmLabel="Sair do grupo"
        loading={leave.isPending}
        onConfirm={() =>
          leave.mutate(undefined, {
            onSuccess: () =>
              exit(group.isOwner && !successor ? 'Você saiu e o grupo foi excluído.' : `Você saiu do grupo “${group.name}”.`),
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onClose={() => setConfirm(null)}
        title="Excluir o grupo?"
        description="Todos os membros perdem o acesso ao grupo. Os materiais originais e as cópias já importadas continuam na conta de cada um. Esta ação não pode ser desfeita."
        confirmLabel="Excluir grupo"
        loading={del.isPending}
        onConfirm={() =>
          del.mutate(undefined, {
            onSuccess: () => exit(`O grupo “${group.name}” foi excluído.`),
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={`Remover ${removing?.name ?? ''} do grupo?`}
        description={
          removing
            ? `${firstName(removing.name)} deixará de ver o grupo, e os materiais que compartilhou saem da lista. Com o código de convite, poderá entrar de novo — gere um novo código se quiser evitar isso.`
            : undefined
        }
        confirmLabel="Remover"
        loading={removeMember.isPending}
        onConfirm={() =>
          removing &&
          removeMember.mutate(removing.userId, {
            onSuccess: () => {
              toast.success(`${removing.name} não faz mais parte do grupo.`);
              setRemoving(null);
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
      <ConfirmDialog
        open={Boolean(unsharing)}
        onClose={() => setUnsharing(null)}
        title={`Remover “${unsharing?.title ?? ''}” do grupo?`}
        description="O material deixa de aparecer para os membros. O original continua na conta de quem o compartilhou, e as cópias já importadas não são afetadas."
        confirmLabel="Remover do grupo"
        loading={unshare.isPending}
        onConfirm={() =>
          unsharing &&
          unshare.mutate(unsharing.shareId, {
            onSuccess: () => {
              toast.success('Material removido do grupo.');
              setUnsharing(null);
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
    </div>
  );
}
