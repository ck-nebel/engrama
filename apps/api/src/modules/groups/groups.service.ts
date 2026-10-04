/**
 * Grupos de estudo: colegas combinam uma meta semanal de dias com estudo,
 * acompanham um resumo da atividade uns dos outros e compartilham materiais
 * (com as perguntas geradas), que cada membro pode importar para a própria conta.
 *
 * Regras de acesso e privacidade:
 *  - quem não é membro recebe 404 em qualquer rota do grupo (não se revela que ele existe);
 *  - as ações do responsável (editar, excluir, trocar o código, remover membros) dão 403 aos demais;
 *  - os membros veem só o nome e o resumo de atividade dos colegas (`activity.ts`) — nunca
 *    respostas, perguntas ou materiais que não foram compartilhados;
 *  - quem sai do grupo (ou é removido) leva junto os materiais que compartilhou; as cópias já
 *    importadas pelos colegas continuam com eles.
 *
 * As operações que dependem de contagens ou do responsável (entrar, sair, remover, importar)
 * rodam em transação com bloqueio da linha do grupo ou do usuário, para que requisições
 * simultâneas (ex.: clique duplo) não furem os limites nem dupliquem registros.
 */
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, type DbOrTx } from '../../db/client.js';
import {
  cards,
  materials,
  studyGroupMaterials,
  studyGroupMembers,
  studyGroups,
  users,
  type NewCard,
  type StudyGroupRow,
  type User,
} from '../../db/schema.js';
import { badRequest, conflict, forbidden, isUniqueViolation, notFound } from '../../lib/errors.js';
import { secureRandomCode } from '../../lib/random.js';
import { EMPTY_ACTIVITY, memberActivity, summarizeGroup } from './activity.js';

export const MAX_GROUP_MEMBERS = 50;
export const MAX_GROUPS_PER_USER = 20;
export const INVITE_CODE_LENGTH = 8;
const INVITE_CODE_ATTEMPTS = 5;
const INSERT_BATCH = 500;

export interface GroupInput {
  name: string;
  description?: string | null;
  weeklyGoalDays?: number;
}

function toGroupDto(g: StudyGroupRow) {
  return {
    id: g.id,
    name: g.name,
    description: g.description,
    inviteCode: g.inviteCode,
    weeklyGoalDays: g.weeklyGoalDays,
    ownerId: g.ownerId,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
  };
}

export type GroupDto = ReturnType<typeof toGroupDto>;

/** Aceita o código em qualquer caixa, com espaços ou hífens ("abcd-efgh" → "ABCDEFGH"). */
export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[\s\-‐‑‒–—―−]+/g, '');
}

// ---------------------------------------------------------------------------
// Acesso
// ---------------------------------------------------------------------------

const groupNotFound = () => notFound('Grupo não encontrado.');

async function isMember(tx: DbOrTx, groupId: string, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ userId: studyGroupMembers.userId })
    .from(studyGroupMembers)
    .where(and(eq(studyGroupMembers.groupId, groupId), eq(studyGroupMembers.userId, userId)))
    .limit(1);
  return Boolean(row);
}

/** O grupo, se o usuário for membro; senão, 404 — para quem está de fora, o grupo não existe. */
async function getGroupForMember(groupId: string, userId: string): Promise<StudyGroupRow> {
  const [row] = await db
    .select({ group: studyGroups })
    .from(studyGroups)
    .innerJoin(studyGroupMembers, and(eq(studyGroupMembers.groupId, studyGroups.id), eq(studyGroupMembers.userId, userId)))
    .where(eq(studyGroups.id, groupId))
    .limit(1);
  if (!row) throw groupNotFound();
  return row.group;
}

/** Como `getGroupForMember`, mas dentro de uma transação e bloqueando a linha do grupo. */
async function lockGroupForMember(tx: DbOrTx, groupId: string, userId: string): Promise<StudyGroupRow> {
  const [group] = await tx.select().from(studyGroups).where(eq(studyGroups.id, groupId)).for('no key update');
  if (!group || !(await isMember(tx, groupId, userId))) throw groupNotFound();
  return group;
}

/** Serializa as operações de um mesmo usuário que dependem de contagens (limite de grupos, importações). */
async function lockUser(tx: DbOrTx, userId: string): Promise<void> {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('no key update');
}

function assertOwner(group: StudyGroupRow, userId: string): void {
  if (group.ownerId !== userId) throw forbidden('Somente o responsável pelo grupo pode fazer isso.');
}

async function assertBelowGroupLimit(tx: DbOrTx, userId: string): Promise<void> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(studyGroupMembers)
    .where(eq(studyGroupMembers.userId, userId));
  if ((row?.n ?? 0) >= MAX_GROUPS_PER_USER) {
    throw conflict(
      `Você já participa de ${MAX_GROUPS_PER_USER} grupos, o limite por pessoa. Saia de um deles para entrar em outro.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Criação, convite e participação
// ---------------------------------------------------------------------------

export async function createGroup(user: User, input: GroupInput): Promise<GroupDto> {
  return db.transaction(async (tx) => {
    await lockUser(tx, user.id);
    await assertBelowGroupLimit(tx, user.id);
    let group: StudyGroupRow | undefined;
    // O código é aleatório (32⁸ combinações); se colidir com um existente, sorteia outro.
    for (let attempt = 0; attempt < INVITE_CODE_ATTEMPTS && !group; attempt++) {
      [group] = await tx
        .insert(studyGroups)
        .values({
          name: input.name.trim(),
          description: input.description?.trim() || null,
          weeklyGoalDays: input.weeklyGoalDays ?? 4,
          ownerId: user.id,
          inviteCode: secureRandomCode(INVITE_CODE_LENGTH),
        })
        .onConflictDoNothing({ target: studyGroups.inviteCode })
        .returning();
    }
    if (!group) throw new Error('Não foi possível gerar um código de convite único.');
    await tx.insert(studyGroupMembers).values({ groupId: group.id, userId: user.id });
    return toGroupDto(group);
  });
}

const unknownCode = () => notFound('Nenhum grupo encontrado com este código. Confira o código com quem convidou você.');

export async function joinGroupByCode(user: User, rawCode: string): Promise<GroupDto> {
  const code = normalizeInviteCode(rawCode);
  if (code.length !== INVITE_CODE_LENGTH) throw unknownCode();
  return db.transaction(async (tx) => {
    await lockUser(tx, user.id);
    const [group] = await tx.select().from(studyGroups).where(eq(studyGroups.inviteCode, code)).for('no key update');
    if (!group) throw unknownCode();
    if (await isMember(tx, group.id, user.id)) throw conflict('Você já participa deste grupo.');
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(studyGroupMembers)
      .where(eq(studyGroupMembers.groupId, group.id));
    if ((count?.n ?? 0) >= MAX_GROUP_MEMBERS) {
      throw conflict(`Este grupo já atingiu o limite de ${MAX_GROUP_MEMBERS} membros.`);
    }
    await assertBelowGroupLimit(tx, user.id);
    await tx.insert(studyGroupMembers).values({ groupId: group.id, userId: user.id });
    return toGroupDto(group);
  });
}

export async function updateGroup(user: User, groupId: string, input: Partial<GroupInput>): Promise<GroupDto> {
  const group = await getGroupForMember(groupId, user.id);
  assertOwner(group, user.id);
  const patch: Partial<typeof studyGroups.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.weeklyGoalDays !== undefined) patch.weeklyGoalDays = input.weeklyGoalDays;
  if (Object.keys(patch).length === 0) return toGroupDto(group);
  const [updated] = await db.update(studyGroups).set(patch).where(eq(studyGroups.id, groupId)).returning();
  return toGroupDto(updated!);
}

/** Troca o código de convite: o anterior deixa de funcionar (quem já é membro continua). */
export async function regenerateInviteCode(user: User, groupId: string): Promise<GroupDto> {
  const group = await getGroupForMember(groupId, user.id);
  assertOwner(group, user.id);
  for (let attempt = 0; attempt < INVITE_CODE_ATTEMPTS; attempt++) {
    let code = secureRandomCode(INVITE_CODE_LENGTH);
    while (code === group.inviteCode) code = secureRandomCode(INVITE_CODE_LENGTH);
    try {
      const [updated] = await db.update(studyGroups).set({ inviteCode: code }).where(eq(studyGroups.id, groupId)).returning();
      return toGroupDto(updated!);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new Error('Não foi possível gerar um código de convite único.');
}

export async function deleteGroup(user: User, groupId: string): Promise<void> {
  const group = await getGroupForMember(groupId, user.id);
  assertOwner(group, user.id);
  await db.delete(studyGroups).where(eq(studyGroups.id, groupId));
}

/**
 * Retira o membro e os materiais que ele compartilhou no grupo. Se ninguém mais
 * restar, o grupo é excluído; se ele era o responsável, a responsabilidade passa
 * ao membro mais antigo.
 */
async function removeMembership(tx: DbOrTx, group: StudyGroupRow, userId: string): Promise<void> {
  await tx.delete(studyGroupMembers).where(and(eq(studyGroupMembers.groupId, group.id), eq(studyGroupMembers.userId, userId)));
  await tx
    .delete(studyGroupMaterials)
    .where(and(eq(studyGroupMaterials.groupId, group.id), eq(studyGroupMaterials.sharedById, userId)));
  const [oldest] = await tx
    .select({ userId: studyGroupMembers.userId })
    .from(studyGroupMembers)
    .where(eq(studyGroupMembers.groupId, group.id))
    .orderBy(asc(studyGroupMembers.joinedAt), asc(studyGroupMembers.userId))
    .limit(1);
  if (!oldest) {
    await tx.delete(studyGroups).where(eq(studyGroups.id, group.id));
  } else if (group.ownerId === userId) {
    await tx.update(studyGroups).set({ ownerId: oldest.userId }).where(eq(studyGroups.id, group.id));
  }
}

export async function leaveGroup(user: User, groupId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const group = await lockGroupForMember(tx, groupId, user.id);
    await removeMembership(tx, group, user.id);
  });
}

export async function removeMember(user: User, groupId: string, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const group = await lockGroupForMember(tx, groupId, user.id);
    assertOwner(group, user.id);
    if (memberId === user.id) throw badRequest('Para deixar o grupo, use a opção “Sair do grupo”.');
    if (!(await isMember(tx, groupId, memberId))) throw notFound('Membro não encontrado neste grupo.');
    await removeMembership(tx, group, memberId);
  });
}

/**
 * Exclusão da conta: sai de todos os grupos antes de o usuário ser apagado, para que
 * os grupos de que ele era responsável passem ao membro mais antigo em vez de sumirem.
 */
export async function leaveAllGroups(tx: DbOrTx, userId: string): Promise<void> {
  const memberships = await tx
    .select({ groupId: studyGroupMembers.groupId })
    .from(studyGroupMembers)
    .where(eq(studyGroupMembers.userId, userId))
    .orderBy(asc(studyGroupMembers.groupId));
  for (const { groupId } of memberships) {
    const [group] = await tx.select().from(studyGroups).where(eq(studyGroups.id, groupId)).for('no key update');
    if (group) await removeMembership(tx, group, userId);
  }
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

export async function listGroups(user: User, now = new Date()) {
  const mine = await db
    .select({ group: studyGroups, joinedAt: studyGroupMembers.joinedAt })
    .from(studyGroupMembers)
    .innerJoin(studyGroups, eq(studyGroups.id, studyGroupMembers.groupId))
    .where(eq(studyGroupMembers.userId, user.id));
  if (mine.length === 0) return [];

  const members = await db
    .select({
      groupId: studyGroupMembers.groupId,
      userId: studyGroupMembers.userId,
      timezone: users.timezone,
      dayStartHour: users.dayStartHour,
    })
    .from(studyGroupMembers)
    .innerJoin(users, eq(users.id, studyGroupMembers.userId))
    .where(
      inArray(
        studyGroupMembers.groupId,
        mine.map((m) => m.group.id),
      ),
    );
  const activity = await memberActivity(members, now);
  const mineActivity = activity.get(user.id) ?? EMPTY_ACTIVITY;

  return mine
    .map(({ group, joinedAt }) => {
      const summary = summarizeGroup(
        members.filter((m) => m.groupId === group.id).map((m) => activity.get(m.userId) ?? EMPTY_ACTIVITY),
        group.weeklyGoalDays,
      );
      return {
        id: group.id,
        name: group.name,
        description: group.description,
        inviteCode: group.inviteCode,
        weeklyGoalDays: group.weeklyGoalDays,
        memberCount: summary.memberCount,
        isOwner: group.ownerId === user.id,
        joinedAt,
        /** Dias com estudo do próprio usuário na semana. */
        daysThisWeek: mineActivity.daysThisWeek,
        /** Revisões do grupo todo nos últimos 7 dias. */
        reviews7d: summary.reviews7d,
        membersMeetingGoal: summary.membersMeetingGoal,
        goalProgress: summary.goalProgress,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export async function getGroupDetail(user: User, groupId: string, now = new Date()) {
  const group = await getGroupForMember(groupId, user.id);
  const [memberRows, shareRows] = await Promise.all([
    db
      .select({
        userId: studyGroupMembers.userId,
        joinedAt: studyGroupMembers.joinedAt,
        name: users.name,
        timezone: users.timezone,
        dayStartHour: users.dayStartHour,
      })
      .from(studyGroupMembers)
      .innerJoin(users, eq(users.id, studyGroupMembers.userId))
      .where(eq(studyGroupMembers.groupId, groupId)),
    db
      .select({
        shareId: studyGroupMaterials.id,
        materialId: studyGroupMaterials.materialId,
        sharedAt: studyGroupMaterials.sharedAt,
        sharedById: studyGroupMaterials.sharedById,
        sharedByName: users.name,
        ownerId: materials.userId,
        title: materials.title,
        subject: materials.subject,
        wordCount: materials.wordCount,
      })
      .from(studyGroupMaterials)
      .innerJoin(materials, eq(materials.id, studyGroupMaterials.materialId))
      .innerJoin(users, eq(users.id, studyGroupMaterials.sharedById))
      .where(eq(studyGroupMaterials.groupId, groupId))
      .orderBy(desc(studyGroupMaterials.sharedAt)),
  ]);

  const materialIds = shareRows.map((s) => s.materialId);
  const [activity, cardCounts, myCopies] = await Promise.all([
    memberActivity(memberRows, now),
    materialIds.length
      ? db
          .select({ materialId: cards.materialId, n: sql<number>`count(*)::int` })
          .from(cards)
          .where(and(inArray(cards.materialId, materialIds), eq(cards.status, 'active')))
          .groupBy(cards.materialId)
      : [],
    materialIds.length
      ? db
          .select({ id: materials.id, copiedFromId: materials.copiedFromId })
          .from(materials)
          .where(and(eq(materials.userId, user.id), inArray(materials.copiedFromId, materialIds)))
          .orderBy(asc(materials.createdAt))
      : [],
  ]);
  const cardsByMaterial = new Map(cardCounts.map((c) => [c.materialId, c.n]));
  const copyByOriginal = new Map<string, string>();
  for (const c of myCopies) if (c.copiedFromId && !copyByOriginal.has(c.copiedFromId)) copyByOriginal.set(c.copiedFromId, c.id);

  const members = memberRows
    .map((m) => {
      const a = activity.get(m.userId) ?? EMPTY_ACTIVITY;
      return {
        userId: m.userId,
        name: m.name,
        isOwner: m.userId === group.ownerId,
        isMe: m.userId === user.id,
        joinedAt: m.joinedAt,
        daysThisWeek: a.daysThisWeek,
        reviews7d: a.reviews7d,
        accuracy7d: a.accuracy7d,
        currentStreak: a.currentStreak,
        lastStudiedAt: a.lastStudiedAt,
        goalMet: a.daysThisWeek >= group.weeklyGoalDays,
      };
    })
    .sort((a, b) => b.daysThisWeek - a.daysThisWeek || b.reviews7d - a.reviews7d || a.name.localeCompare(b.name, 'pt-BR'));
  const owner = members.find((m) => m.isOwner);

  return {
    group: {
      ...toGroupDto(group),
      owner: owner ? { id: owner.userId, name: owner.name } : null,
      isOwner: group.ownerId === user.id,
    },
    summary: summarizeGroup(
      memberRows.map((m) => activity.get(m.userId) ?? EMPTY_ACTIVITY),
      group.weeklyGoalDays,
    ),
    members,
    sharedMaterials: shareRows.map((s) => ({
      shareId: s.shareId,
      materialId: s.materialId,
      title: s.title,
      subject: s.subject,
      wordCount: s.wordCount,
      activeCardCount: cardsByMaterial.get(s.materialId) ?? 0,
      sharedBy: { id: s.sharedById, name: s.sharedByName },
      sharedAt: s.sharedAt,
      isMine: s.ownerId === user.id,
      importedMaterialId: copyByOriginal.get(s.materialId) ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------
// Materiais compartilhados
// ---------------------------------------------------------------------------

export async function shareMaterial(user: User, groupId: string, materialId: string) {
  await getGroupForMember(groupId, user.id);
  const [material] = await db
    .select({ id: materials.id })
    .from(materials)
    .where(and(eq(materials.id, materialId), eq(materials.userId, user.id)))
    .limit(1);
  if (!material) throw notFound('Material não encontrado entre os seus materiais.');
  const [share] = await db
    .insert(studyGroupMaterials)
    .values({ groupId, materialId, sharedById: user.id })
    .onConflictDoNothing({ target: [studyGroupMaterials.groupId, studyGroupMaterials.materialId] })
    .returning();
  if (!share) throw conflict('Este material já está compartilhado neste grupo.');
  return share;
}

async function getShare(groupId: string, shareId: string) {
  const [share] = await db
    .select()
    .from(studyGroupMaterials)
    .where(and(eq(studyGroupMaterials.id, shareId), eq(studyGroupMaterials.groupId, groupId)))
    .limit(1);
  if (!share) throw notFound('Material compartilhado não encontrado neste grupo.');
  return share;
}

/** Tira o material do grupo (quem compartilhou ou o responsável); as cópias já importadas continuam. */
export async function unshareMaterial(user: User, groupId: string, shareId: string): Promise<void> {
  const group = await getGroupForMember(groupId, user.id);
  const share = await getShare(groupId, shareId);
  if (share.sharedById !== user.id && group.ownerId !== user.id) {
    throw forbidden('Só quem compartilhou o material ou o responsável pelo grupo pode removê-lo.');
  }
  await db.delete(studyGroupMaterials).where(eq(studyGroupMaterials.id, shareId));
}

export type ImportResult =
  { materialId: string; alreadyImported: true } | { materialId: string; cardsImported: number; alreadyImported: false };

/**
 * Importa para a conta do usuário uma cópia do material compartilhado e das suas
 * perguntas ATIVAS — só o conteúdo, com o SM-2 zerado (perguntas novas): o
 * histórico de revisões de quem compartilhou nunca é copiado.
 */
export async function importSharedMaterial(user: User, groupId: string, shareId: string): Promise<ImportResult> {
  await getGroupForMember(groupId, user.id);
  const share = await getShare(groupId, shareId);
  const [original] = await db.select().from(materials).where(eq(materials.id, share.materialId)).limit(1);
  if (!original) throw notFound('Material compartilhado não encontrado neste grupo.');
  if (original.userId === user.id) throw badRequest('Este material já é seu: ele está em Materiais.');

  return db.transaction(async (tx) => {
    // Importações simultâneas do mesmo estudante (ex.: clique duplo) são serializadas.
    await lockUser(tx, user.id);
    const [existing] = await tx
      .select({ id: materials.id })
      .from(materials)
      .where(and(eq(materials.userId, user.id), eq(materials.copiedFromId, original.id)))
      .orderBy(asc(materials.createdAt))
      .limit(1);
    if (existing) return { materialId: existing.id, alreadyImported: true as const };

    const [copy] = await tx
      .insert(materials)
      .values({
        userId: user.id,
        title: original.title,
        subject: original.subject,
        content: original.content,
        wordCount: original.wordCount,
        sourceType: original.sourceType,
        sourceFilename: original.sourceFilename,
        copiedFromId: original.id,
      })
      .returning({ id: materials.id });

    const source = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.materialId, original.id), eq(cards.status, 'active')))
      .orderBy(asc(cards.createdAt));
    const copies: NewCard[] = source.map((c) => ({
      userId: user.id,
      materialId: copy!.id,
      origin: c.origin,
      type: c.type,
      bloomLevel: c.bloomLevel,
      difficulty: c.difficulty,
      topic: c.topic,
      question: c.question,
      options: c.options,
      correctOption: c.correctOption,
      answer: c.answer,
      keyPoints: c.keyPoints,
      explanation: c.explanation,
      sourceExcerpt: c.sourceExcerpt,
      fidelityScore: c.fidelityScore,
      // Estado do SM-2, sinalizações e histórico ficam nos valores iniciais (pergunta nova).
    }));
    for (let i = 0; i < copies.length; i += INSERT_BATCH) {
      await tx.insert(cards).values(copies.slice(i, i + INSERT_BATCH));
    }
    return { materialId: copy!.id, cardsImported: copies.length, alreadyImported: false as const };
  });
}

// ---------------------------------------------------------------------------
// Portabilidade de dados (LGPD) e pesquisa
// ---------------------------------------------------------------------------

/** Dados de grupos que pertencem ao usuário (sem dados dos colegas). */
export async function exportGroupData(userId: string) {
  const [memberships, owned, shares] = await Promise.all([
    db
      .select({
        groupId: studyGroups.id,
        groupName: studyGroups.name,
        ownerId: studyGroups.ownerId,
        joinedAt: studyGroupMembers.joinedAt,
      })
      .from(studyGroupMembers)
      .innerJoin(studyGroups, eq(studyGroups.id, studyGroupMembers.groupId))
      .where(eq(studyGroupMembers.userId, userId))
      .orderBy(asc(studyGroupMembers.joinedAt)),
    db.select().from(studyGroups).where(eq(studyGroups.ownerId, userId)).orderBy(asc(studyGroups.createdAt)),
    db
      .select({
        id: studyGroupMaterials.id,
        groupId: studyGroupMaterials.groupId,
        groupName: studyGroups.name,
        materialId: studyGroupMaterials.materialId,
        materialTitle: materials.title,
        sharedAt: studyGroupMaterials.sharedAt,
      })
      .from(studyGroupMaterials)
      .innerJoin(studyGroups, eq(studyGroups.id, studyGroupMaterials.groupId))
      .innerJoin(materials, eq(materials.id, studyGroupMaterials.materialId))
      .where(eq(studyGroupMaterials.sharedById, userId))
      .orderBy(asc(studyGroupMaterials.sharedAt)),
  ]);
  return {
    studyGroupMemberships: memberships.map((m) => ({
      groupId: m.groupId,
      groupName: m.groupName,
      role: m.ownerId === userId ? ('owner' as const) : ('member' as const),
      joinedAt: m.joinedAt,
    })),
    ownedStudyGroups: owned,
    studyGroupShares: shares,
  };
}

/** Quantidade de grupos de estudo de cada usuário (exportação da pesquisa). */
export async function groupCountsByUser(): Promise<Map<string, number>> {
  const rows = await db
    .select({ userId: studyGroupMembers.userId, n: sql<number>`count(*)::int` })
    .from(studyGroupMembers)
    .groupBy(studyGroupMembers.userId);
  return new Map(rows.map((r) => [r.userId, r.n]));
}
