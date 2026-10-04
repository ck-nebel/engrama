/**
 * Grupos de estudo: convites, participação, resumo de atividade, compartilhamento
 * e importação de materiais, privacidade, grupo de controle, LGPD e exportação.
 */
import { and, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/client.js';
import { SAMPLE_INDUSTRIAL_REVOLUTION, SAMPLE_MEMORY, SAMPLE_PHOTOSYNTHESIS } from '../../src/db/sample-texts.js';
import { cards, materials, reviews, studyGroupMembers, studyGroups, users } from '../../src/db/schema.js';
import { DAY_MS } from '../../src/lib/time.js';
import { MAX_GROUP_MEMBERS, MAX_GROUPS_PER_USER } from '../../src/modules/groups/groups.service.js';
import type { Quality } from '../../src/modules/srs/sm2.js';
import { answerCard, rateReview, startSession } from '../../src/modules/study/study.service.js';
import { createMaterialWithCards, newAgent, PASSWORD, resetDb } from '../helpers.js';

type Session = Awaited<ReturnType<typeof newAgent>>;
type Agent = Session['agent'];

interface MemberDto {
  userId: string;
  name: string;
  isOwner: boolean;
  isMe: boolean;
  daysThisWeek: number;
  reviews7d: number;
  accuracy7d: number | null;
  currentStreak: number;
  lastStudiedAt: string | null;
  goalMet: boolean;
}

interface SharedDto {
  shareId: string;
  materialId: string;
  title: string;
  activeCardCount: number;
  sharedBy: { id: string; name: string };
  isMine: boolean;
  importedMaterialId: string | null;
}

async function createGroup(agent: Agent, body: Record<string, unknown> = { name: 'Turma de Biologia' }) {
  const res = await agent.post('/api/groups').send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.group as { id: string; inviteCode: string; name: string; weeklyGoalDays: number; ownerId: string };
}

async function join(agent: Agent, code: string) {
  const res = await agent.post('/api/groups/join').send({ code });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.group as { id: string };
}

async function detail(agent: Agent, groupId: string) {
  const res = await agent.get(`/api/groups/${groupId}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as {
    group: { id: string; inviteCode: string; ownerId: string; owner: { id: string; name: string }; isOwner: boolean };
    summary: { memberCount: number; membersMeetingGoal: number; reviews7d: number; activeDays7d: number; goalProgress: number };
    members: MemberDto[];
    sharedMaterials: SharedDto[];
  };
}

async function loadUser(id: string) {
  const [u] = await db.select().from(users).where(eq(users.id, id));
  return u!;
}

/** Estuda pelo motor de sessões em uma data passada (até `limit` perguntas, todas com a mesma nota). */
async function studyDaysAgo(userId: string, daysAgo: number, limit = 3, quality: Quality = 4) {
  const u = await loadUser(userId);
  const at = new Date(Date.now() - daysAgo * DAY_MS);
  const s = await startSession(u, { limit }, at);
  for (const c of s.cards) {
    const a = await answerCard(u, s.session!.id, { cardId: c.id, selectedOption: 0, userAnswer: 'x', responseTimeMs: 5000 }, at);
    await rateReview(u, a.reviewId, quality, at);
  }
  return s.cards.length;
}

describe('grupos de estudo', () => {
  beforeEach(resetDb);

  it('cria e lista grupos; valida os dados', async () => {
    const { agent, user } = await newAgent('ana@teste.com', 'Ana');
    await agent.post('/api/groups').send({ name: 'AB' }).expect(400);
    await agent.post('/api/groups').send({ name: 'Grupo', weeklyGoalDays: 8 }).expect(400);
    await agent
      .post('/api/groups')
      .send({ name: 'Grupo', description: 'x'.repeat(301) })
      .expect(400);

    const group = await createGroup(agent, { name: '  Turma de ADS  ', description: 'Revisões diárias', weeklyGoalDays: 5 });
    expect(group).toMatchObject({ name: 'Turma de ADS', description: 'Revisões diárias', weeklyGoalDays: 5, ownerId: user.id });
    expect(group.inviteCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
    const defaults = await createGroup(agent, { name: 'Outro grupo' });
    expect(defaults.weeklyGoalDays).toBe(4);
    expect(defaults.inviteCode).not.toBe(group.inviteCode);

    const list = await agent.get('/api/groups');
    expect(list.status).toBe(200);
    expect(list.body.items.map((g: { name: string }) => g.name)).toEqual(['Outro grupo', 'Turma de ADS']);
    expect(list.body.items[1]).toMatchObject({
      id: group.id,
      inviteCode: group.inviteCode,
      weeklyGoalDays: 5,
      memberCount: 1,
      isOwner: true,
      daysThisWeek: 0,
      reviews7d: 0,
      membersMeetingGoal: 0,
    });

    const d = await detail(agent, group.id);
    expect(d.group.owner).toEqual({ id: user.id, name: 'Ana' });
    expect(d.members).toHaveLength(1);
    expect(d.members[0]).toMatchObject({ userId: user.id, isOwner: true, isMe: true, goalMet: false });
    expect(d.sharedMaterials).toEqual([]);
  });

  it('entra pelo código (sem diferenciar maiúsculas, com hífen ou espaços) e recusa duplicidade', async () => {
    const owner = await newAgent('dono@teste.com', 'Dono');
    const b = await newAgent('b@teste.com', 'Bruna');
    const c = await newAgent('c@teste.com', 'Caio');
    const group = await createGroup(owner.agent);
    const code = group.inviteCode;

    const withHyphen = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();
    expect((await join(b.agent, withHyphen)).id).toBe(group.id);
    expect((await join(c.agent, ` ${code.slice(0, 4)} ${code.slice(4)} `)).id).toBe(group.id);

    const dup = await b.agent.post('/api/groups/join').send({ code });
    expect(dup.status).toBe(409);
    expect(dup.body.error.message).toBe('Você já participa deste grupo.');
    await b.agent.post('/api/groups/join').send({ code: 'ZZZZ-ZZZZ' }).expect(404);
    await b.agent.post('/api/groups/join').send({ code: 'curto' }).expect(404);
    await b.agent.post('/api/groups/join').send({ code: '' }).expect(400);

    const d = await detail(b.agent, group.id);
    expect(d.summary.memberCount).toBe(3);
    expect(d.members.map((m) => m.name).sort()).toEqual(['Bruna', 'Caio', 'Dono']);
    expect(d.members.find((m) => m.isMe)?.name).toBe('Bruna');
    expect(d.group.isOwner).toBe(false);
  });

  it('esconde o grupo de quem não é membro (404) e restringe as ações do responsável (403)', async () => {
    const owner = await newAgent('dono@teste.com', 'Dono');
    const member = await newAgent('membro@teste.com', 'Membro');
    const outsider = await newAgent('fora@teste.com', 'De Fora');
    const group = await createGroup(owner.agent);
    await join(member.agent, group.inviteCode);

    await outsider.agent.get(`/api/groups/${group.id}`).expect(404);
    await outsider.agent.patch(`/api/groups/${group.id}`).send({ name: 'Invadido' }).expect(404);
    await outsider.agent.post(`/api/groups/${group.id}/leave`).expect(404);
    await outsider.agent.post(`/api/groups/${group.id}/invite-code`).expect(404);
    await outsider.agent.delete(`/api/groups/${group.id}`).expect(404);
    await outsider.agent.get('/api/groups/00000000-0000-4000-8000-000000000000').expect(404);
    await outsider.agent.get('/api/groups/nao-e-uuid').expect(400);
    expect((await outsider.agent.get('/api/groups')).body.items).toEqual([]);

    await member.agent.patch(`/api/groups/${group.id}`).send({ name: 'Novo nome' }).expect(403);
    await member.agent.post(`/api/groups/${group.id}/invite-code`).expect(403);
    await member.agent.delete(`/api/groups/${group.id}`).expect(403);

    const upd = await owner.agent
      .patch(`/api/groups/${group.id}`)
      .send({ name: 'Turma renomeada', description: '', weeklyGoalDays: 2 });
    expect(upd.status).toBe(200);
    expect(upd.body.group).toMatchObject({ name: 'Turma renomeada', description: null, weeklyGoalDays: 2 });
    await owner.agent.patch(`/api/groups/${group.id}`).send({ weeklyGoalDays: 0 }).expect(400);

    // O responsável exclui o grupo: ninguém mais o vê.
    await owner.agent.delete(`/api/groups/${group.id}`).expect(204);
    await member.agent.get(`/api/groups/${group.id}`).expect(404);
    expect((await member.agent.get('/api/groups')).body.items).toEqual([]);
  });

  it('resume a atividade de cada membro (dias na semana, revisões, acertos, sequência) sem expor dados pessoais', async () => {
    const ana = await newAgent('ana@teste.com', 'Ana');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const group = await createGroup(ana.agent, { name: 'Meta de 3 dias', weeklyGoalDays: 3 });
    await join(bia.agent, group.inviteCode);
    await createMaterialWithCards(ana.agent, 'Memória', SAMPLE_MEMORY, 10);

    // Histórico: um dia fora da semana e dois dias seguidos antes de hoje.
    await studyDaysAgo(ana.user.id, 9);
    const twoDaysAgo = await studyDaysAgo(ana.user.id, 2);
    const yesterday = await studyDaysAgo(ana.user.id, 1);
    expect(twoDaysAgo).toBe(3);
    expect(yesterday).toBe(3);

    // Hoje: uma sessão real pelos endpoints de estudo — um acerto (nota 5) e um "Não sei" (nota 1).
    const started = await ana.agent.post('/api/study/sessions').send({});
    expect(started.status).toBe(201);
    const [first, second] = started.body.cards as { id: string; type: string }[];
    const full = (await ana.agent.get(`/api/cards/${first!.id}`)).body.card as { correctOption: number | null; answer: string };
    const correct = await ana.agent
      .post(`/api/study/sessions/${started.body.session.id}/answers`)
      .send(
        first!.type === 'short_answer'
          ? { cardId: first!.id, userAnswer: full.answer, responseTimeMs: 6000 }
          : { cardId: first!.id, selectedOption: full.correctOption, responseTimeMs: 4000 },
      );
    expect(correct.status).toBe(201);
    await ana.agent.post(`/api/study/reviews/${correct.body.reviewId}/rate`).send({ quality: 5 }).expect(200);
    const gaveUp = await ana.agent
      .post(`/api/study/sessions/${started.body.session.id}/answers`)
      .send({ cardId: second!.id, gaveUp: true, responseTimeMs: 2000 });
    await ana.agent.post(`/api/study/reviews/${gaveUp.body.reviewId}/rate`).send({ quality: 1 }).expect(200);
    // Repetição no mesmo dia (re-drill) não conta como revisão da semana.
    const redrill = await ana.agent
      .post(`/api/study/sessions/${started.body.session.id}/answers`)
      .send({ cardId: second!.id, gaveUp: true, isRedrill: true });
    await ana.agent.post(`/api/study/reviews/${redrill.body.reviewId}/rate`).send({ quality: 4 }).expect(200);

    const d = await detail(bia.agent, group.id);
    const [anaRow, biaRow] = d.members;
    expect(anaRow).toMatchObject({
      userId: ana.user.id,
      name: 'Ana',
      isOwner: true,
      isMe: false,
      daysThisWeek: 3,
      reviews7d: twoDaysAgo + yesterday + 2,
      currentStreak: 3,
      goalMet: true,
    });
    expect(anaRow!.accuracy7d).toBeCloseTo((twoDaysAgo + yesterday + 1) / (twoDaysAgo + yesterday + 2), 10);
    expect(Date.now() - new Date(anaRow!.lastStudiedAt!).getTime()).toBeLessThan(60_000);
    expect(biaRow).toMatchObject({
      name: 'Bia',
      isMe: true,
      daysThisWeek: 0,
      reviews7d: 0,
      accuracy7d: null,
      currentStreak: 0,
      lastStudiedAt: null,
      goalMet: false,
    });
    expect(d.summary).toEqual({
      memberCount: 2,
      membersMeetingGoal: 1,
      reviews7d: twoDaysAgo + yesterday + 2,
      activeDays7d: 3,
      goalProgress: 0.5,
    });

    // Privacidade: só o nome e o resumo — nada de e-mail, código de participante, respostas ou dias exatos.
    expect(Object.keys(anaRow!).sort()).toEqual(
      [
        'accuracy7d',
        'currentStreak',
        'daysThisWeek',
        'goalMet',
        'isMe',
        'isOwner',
        'joinedAt',
        'lastStudiedAt',
        'name',
        'reviews7d',
        'userId',
      ].sort(),
    );
    const raw = JSON.stringify(d);
    expect(raw).not.toContain('ana@teste.com');
    expect(raw).not.toContain(ana.user.participantCode);

    const list = await ana.agent.get('/api/groups');
    expect(list.body.items[0]).toMatchObject({ daysThisWeek: 3, membersMeetingGoal: 1, memberCount: 2 });
    expect(list.body.items[0].reviews7d).toBe(twoDaysAgo + yesterday + 2);
    expect((await bia.agent.get('/api/groups')).body.items[0]).toMatchObject({ daysThisWeek: 0, isOwner: false });
  });

  it('compartilha e importa: copia o material e as perguntas ativas com o SM-2 zerado, sem o histórico', async () => {
    const ana = await newAgent('ana@teste.com', 'Ana');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const group = await createGroup(ana.agent);
    await join(bia.agent, group.inviteCode);
    const { materialId } = await createMaterialWithCards(ana.agent, 'Fotossíntese', SAMPLE_PHOTOSYNTHESIS, 8);
    await ana.agent.patch(`/api/materials/${materialId}`).send({ subject: 'Biologia' }).expect(200);

    // O original tem histórico, uma pergunta suspensa e uma sinalizada (ainda ativa).
    const studied = await studyDaysAgo(ana.user.id, 1, 4, 5);
    expect(studied).toBe(4);
    const original = await db.select().from(cards).where(eq(cards.materialId, materialId));
    await ana.agent.post(`/api/cards/${original[0]!.id}/flag`).send({ reason: 'Ambígua', suspend: true }).expect(200);
    await ana.agent.post(`/api/cards/${original[1]!.id}/flag`).send({ reason: 'Fácil demais', suspend: false }).expect(200);
    const active = original.length - 1;

    // Só quem é dono do material pode compartilhá-lo.
    await bia.agent.post(`/api/groups/${group.id}/materials`).send({ materialId }).expect(404);
    const shared = await ana.agent.post(`/api/groups/${group.id}/materials`).send({ materialId });
    expect(shared.status).toBe(201);
    const shareId = shared.body.share.id as string;
    await ana.agent.post(`/api/groups/${group.id}/materials`).send({ materialId }).expect(409);

    const before = (await detail(bia.agent, group.id)).sharedMaterials[0]!;
    expect(before).toMatchObject({
      shareId,
      materialId,
      title: 'Fotossíntese',
      activeCardCount: active,
      sharedBy: { id: ana.user.id, name: 'Ana' },
      isMine: false,
      importedMaterialId: null,
    });
    expect((await detail(ana.agent, group.id)).sharedMaterials[0]).toMatchObject({ isMine: true, importedMaterialId: null });
    await ana.agent.post(`/api/groups/${group.id}/materials/${shareId}/import`).expect(400);

    const imported = await bia.agent.post(`/api/groups/${group.id}/materials/${shareId}/import`);
    expect(imported.status, JSON.stringify(imported.body)).toBe(201);
    expect(imported.body).toMatchObject({ cardsImported: active, alreadyImported: false });
    const copyId = imported.body.materialId as string;

    const [origMaterial] = await db.select().from(materials).where(eq(materials.id, materialId));
    const copy = await bia.agent.get(`/api/materials/${copyId}`);
    expect(copy.status).toBe(200);
    expect(copy.body.material).toMatchObject({
      title: origMaterial!.title,
      subject: 'Biologia',
      content: origMaterial!.content,
      wordCount: origMaterial!.wordCount,
      sourceType: origMaterial!.sourceType,
      copiedFromId: materialId,
      evaluationPool: false,
    });
    expect(copy.body.stats).toMatchObject({ total: active, active, new: active, flagged: 0, reviews: 0 });

    const copied = await db.select().from(cards).where(eq(cards.materialId, copyId));
    expect(copied).toHaveLength(active);
    for (const c of copied) {
      expect(c).toMatchObject({
        userId: bia.user.id,
        generationJobId: null,
        status: 'active',
        flagged: false,
        flagReason: null,
        repetitions: 0,
        easeFactor: 2.5,
        intervalDays: 0,
        dueAt: null,
        lastReviewedAt: null,
        reviewCount: 0,
        lapses: 0,
      });
    }
    const activeOriginals = original.filter((c) => c.id !== original[0]!.id);
    expect(copied.map((c) => c.question).sort()).toEqual(activeOriginals.map((c) => c.question).sort());
    const src = activeOriginals.find((c) => c.question === copied[0]!.question)!;
    expect(copied[0]).toMatchObject({
      type: src.type,
      bloomLevel: src.bloomLevel,
      difficulty: src.difficulty,
      topic: src.topic,
      options: src.options,
      correctOption: src.correctOption,
      answer: src.answer,
      keyPoints: src.keyPoints,
      explanation: src.explanation,
      sourceExcerpt: src.sourceExcerpt,
      fidelityScore: src.fidelityScore,
      origin: src.origin,
    });
    // O histórico de revisões da Ana não vai junto; as perguntas chegam como novas.
    const [biaReviews] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(reviews)
      .where(eq(reviews.userId, bia.user.id));
    expect(biaReviews!.n).toBe(0);
    expect((await bia.agent.get('/api/study/summary')).body.newAvailable).toBe(active);
    // O original da Ana continua intacto.
    const [anaReviews] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(reviews)
      .where(eq(reviews.userId, ana.user.id));
    expect(anaReviews!.n).toBeGreaterThanOrEqual(studied);

    // Importar de novo devolve a cópia existente.
    const again = await bia.agent.post(`/api/groups/${group.id}/materials/${shareId}/import`);
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ materialId: copyId, alreadyImported: true });
    const biaMaterials = await db.select().from(materials).where(eq(materials.userId, bia.user.id));
    expect(biaMaterials).toHaveLength(1);
    expect((await detail(bia.agent, group.id)).sharedMaterials[0]!.importedMaterialId).toBe(copyId);

    // Excluir o original tira o material do grupo, mas a cópia continua com quem importou.
    await ana.agent.delete(`/api/materials/${materialId}`).expect(204);
    expect((await detail(bia.agent, group.id)).sharedMaterials).toEqual([]);
    const orphan = await bia.agent.get(`/api/materials/${copyId}`);
    expect(orphan.status).toBe(200);
    expect(orphan.body.material.copiedFromId).toBeNull();
  });

  it('remove materiais do grupo: quem compartilhou ou o responsável', async () => {
    const owner = await newAgent('dono@teste.com', 'Dono');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const caio = await newAgent('caio@teste.com', 'Caio');
    const group = await createGroup(owner.agent);
    await join(bia.agent, group.inviteCode);
    await join(caio.agent, group.inviteCode);
    const m1 = await bia.agent.post('/api/materials').send({ title: 'Memória', content: SAMPLE_MEMORY });
    const m2 = await bia.agent.post('/api/materials').send({ title: 'Revolução', content: SAMPLE_INDUSTRIAL_REVOLUTION });
    const s1 = (await bia.agent.post(`/api/groups/${group.id}/materials`).send({ materialId: m1.body.material.id })).body.share;
    const s2 = (await bia.agent.post(`/api/groups/${group.id}/materials`).send({ materialId: m2.body.material.id })).body.share;

    await caio.agent.delete(`/api/groups/${group.id}/materials/${s1.id}`).expect(403);
    await bia.agent.delete(`/api/groups/${group.id}/materials/${s1.id}`).expect(204);
    await owner.agent.delete(`/api/groups/${group.id}/materials/${s2.id}`).expect(204);
    await owner.agent.delete(`/api/groups/${group.id}/materials/${s2.id}`).expect(404);
    expect((await detail(caio.agent, group.id)).sharedMaterials).toEqual([]);
    // Os materiais continuam na conta de quem os compartilhou.
    expect((await bia.agent.get('/api/materials')).body.items).toHaveLength(2);
  });

  it('quando o responsável sai, o membro mais antigo assume; os materiais de quem sai deixam o grupo', async () => {
    const ana = await newAgent('ana@teste.com', 'Ana');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const caio = await newAgent('caio@teste.com', 'Caio');
    const group = await createGroup(ana.agent);
    await join(bia.agent, group.inviteCode);
    await join(caio.agent, group.inviteCode);
    // Caio entrou depois, mas registramos a entrada dele como mais antiga: vale a data de entrada.
    await db
      .update(studyGroupMembers)
      .set({ joinedAt: new Date(Date.now() - 3 * DAY_MS) })
      .where(and(eq(studyGroupMembers.groupId, group.id), eq(studyGroupMembers.userId, caio.user.id)));
    const m = await ana.agent.post('/api/materials').send({ title: 'Memória', content: SAMPLE_MEMORY });
    await ana.agent.post(`/api/groups/${group.id}/materials`).send({ materialId: m.body.material.id }).expect(201);

    await ana.agent.post(`/api/groups/${group.id}/leave`).expect(204);
    await ana.agent.get(`/api/groups/${group.id}`).expect(404);
    const d = await detail(bia.agent, group.id);
    expect(d.group.owner).toEqual({ id: caio.user.id, name: 'Caio' });
    expect(d.summary.memberCount).toBe(2);
    expect(d.sharedMaterials).toEqual([]);
    expect((await detail(caio.agent, group.id)).group.isOwner).toBe(true);

    // Membro comum sai: a responsabilidade não muda.
    await bia.agent.post(`/api/groups/${group.id}/leave`).expect(204);
    expect((await detail(caio.agent, group.id)).group.owner.id).toBe(caio.user.id);
  });

  it('o último membro a sair exclui o grupo', async () => {
    const ana = await newAgent('ana@teste.com', 'Ana');
    const group = await createGroup(ana.agent);
    await ana.agent.post(`/api/groups/${group.id}/leave`).expect(204);
    await ana.agent.get(`/api/groups/${group.id}`).expect(404);
    expect(await db.select().from(studyGroups).where(eq(studyGroups.id, group.id))).toEqual([]);
  });

  it('o responsável remove membros; os demais não podem', async () => {
    const owner = await newAgent('dono@teste.com', 'Dono');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const caio = await newAgent('caio@teste.com', 'Caio');
    const outsider = await newAgent('fora@teste.com', 'De Fora');
    const group = await createGroup(owner.agent);
    await join(bia.agent, group.inviteCode);
    await join(caio.agent, group.inviteCode);

    await bia.agent.delete(`/api/groups/${group.id}/members/${caio.user.id}`).expect(403);
    await owner.agent.delete(`/api/groups/${group.id}/members/${owner.user.id}`).expect(400);
    await owner.agent.delete(`/api/groups/${group.id}/members/${outsider.user.id}`).expect(404);
    await owner.agent.delete(`/api/groups/${group.id}/members/${bia.user.id}`).expect(204);

    await bia.agent.get(`/api/groups/${group.id}`).expect(404);
    const d = await detail(caio.agent, group.id);
    expect(d.members.map((m) => m.name).sort()).toEqual(['Caio', 'Dono']);
  });

  it('gerar um novo código invalida o anterior', async () => {
    const owner = await newAgent('dono@teste.com', 'Dono');
    const late = await newAgent('atrasado@teste.com', 'Atrasado');
    const group = await createGroup(owner.agent);
    const res = await owner.agent.post(`/api/groups/${group.id}/invite-code`);
    expect(res.status).toBe(200);
    const newCode = res.body.group.inviteCode as string;
    expect(newCode).toMatch(/^[A-Z2-9]{8}$/);
    expect(newCode).not.toBe(group.inviteCode);

    await late.agent.post('/api/groups/join').send({ code: group.inviteCode }).expect(404);
    expect((await join(late.agent, newCode)).id).toBe(group.id);
    expect((await detail(owner.agent, group.id)).group.inviteCode).toBe(newCode);
  });

  it('respeita os limites de membros por grupo e de grupos por pessoa', async () => {
    const owner = await newAgent('dono@teste.com', 'Dono');
    const late = await newAgent('atrasado@teste.com', 'Atrasado');
    const group = await createGroup(owner.agent);
    // Completa o grupo diretamente no banco (mais rápido do que cadastrar 49 contas pela API).
    const fillers = await db
      .insert(users)
      .values(
        Array.from({ length: MAX_GROUP_MEMBERS - 1 }, (_, i) => ({
          name: `Colega ${i + 1}`,
          email: `colega${i + 1}@teste.com`,
          passwordHash: 'x',
          participantCode: `P-FIL${String(i).padStart(2, '0')}`,
        })),
      )
      .returning({ id: users.id });
    await db.insert(studyGroupMembers).values(fillers.map((u) => ({ groupId: group.id, userId: u.id })));
    const full = await late.agent.post('/api/groups/join').send({ code: group.inviteCode });
    expect(full.status).toBe(409);
    expect(full.body.error.message).toContain(`${MAX_GROUP_MEMBERS} membros`);

    for (let i = 0; i < MAX_GROUPS_PER_USER; i++) await createGroup(late.agent, { name: `Grupo ${i + 1}` });
    const tooMany = await late.agent.post('/api/groups').send({ name: 'Mais um grupo' });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.message).toContain(`${MAX_GROUPS_PER_USER} grupos`);
    const other = await createGroup(owner.agent, { name: 'Grupo com vaga' });
    await late.agent.post('/api/groups/join').send({ code: other.inviteCode }).expect(409);
  });

  it('bloqueia os grupos para o grupo de controle da pesquisa (403)', async () => {
    const researcher = await newAgent('pesquisador@teste.com', 'Pesquisadora');
    const participant = await newAgent('controle@teste.com', 'Participante');
    const owner = await newAgent('dono@teste.com', 'Dono');
    const group = await createGroup(owner.agent);
    await join(participant.agent, group.inviteCode);

    await researcher.agent.patch(`/api/research/participants/${participant.user.id}`).send({ studyGroup: 'control' }).expect(200);
    for (const res of [
      await participant.agent.get('/api/groups'),
      await participant.agent.get(`/api/groups/${group.id}`),
      await participant.agent.post('/api/groups').send({ name: 'Grupo novo' }),
      await participant.agent.post('/api/groups/join').send({ code: group.inviteCode }),
      await participant.agent.post(`/api/groups/${group.id}/leave`),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('control_group');
    }

    await researcher.agent.patch(`/api/research/participants/${participant.user.id}`).send({ studyGroup: null }).expect(200);
    await participant.agent.get(`/api/groups/${group.id}`).expect(200);
  });

  it('ao excluir a conta, a responsabilidade pelo grupo passa ao membro mais antigo', async () => {
    const ana = await newAgent('ana@teste.com', 'Ana');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const caio = await newAgent('caio@teste.com', 'Caio');
    const shared = await createGroup(ana.agent, { name: 'Grupo da turma' });
    const alone = await createGroup(ana.agent, { name: 'Só da Ana' });
    await join(bia.agent, shared.inviteCode);
    await join(caio.agent, shared.inviteCode);

    await ana.agent.delete('/api/me').send({ password: PASSWORD }).expect(204);
    const d = await detail(caio.agent, shared.id);
    expect(d.group.owner).toEqual({ id: bia.user.id, name: 'Bia' });
    expect(d.summary.memberCount).toBe(2);
    expect(await db.select().from(studyGroups).where(eq(studyGroups.id, alone.id))).toEqual([]);
  });

  it('inclui os grupos na exportação de dados pessoais (LGPD)', async () => {
    const ana = await newAgent('ana@teste.com', 'Ana');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const mine = await createGroup(ana.agent, { name: 'Grupo da Ana' });
    const theirs = await createGroup(bia.agent, { name: 'Grupo da Bia' });
    await join(ana.agent, theirs.inviteCode);
    const m = await ana.agent.post('/api/materials').send({ title: 'Memória', content: SAMPLE_MEMORY });
    await ana.agent.post(`/api/groups/${theirs.id}/materials`).send({ materialId: m.body.material.id }).expect(201);

    const exp = await ana.agent.get('/api/me/export');
    expect(exp.status).toBe(200);
    expect(exp.body.studyGroupMemberships).toHaveLength(2);
    expect(exp.body.studyGroupMemberships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ groupId: mine.id, groupName: 'Grupo da Ana', role: 'owner' }),
        expect.objectContaining({ groupId: theirs.id, groupName: 'Grupo da Bia', role: 'member' }),
      ]),
    );
    expect(exp.body.ownedStudyGroups).toHaveLength(1);
    expect(exp.body.ownedStudyGroups[0]).toMatchObject({ id: mine.id, inviteCode: mine.inviteCode, weeklyGoalDays: 4 });
    expect(exp.body.studyGroupShares).toEqual([
      expect.objectContaining({ groupId: theirs.id, materialId: m.body.material.id, materialTitle: 'Memória' }),
    ]);
    // Só os dados da própria pessoa: nada sobre os colegas.
    expect(JSON.stringify(exp.body)).not.toContain('bia@teste.com');
  });

  it('exporta a quantidade de grupos de estudo de cada participante (grupos_estudo)', async () => {
    const researcher = await newAgent('pesquisador@teste.com', 'Pesquisadora');
    const ana = await newAgent('ana@teste.com', 'Ana');
    const bia = await newAgent('bia@teste.com', 'Bia');
    const g1 = await createGroup(ana.agent, { name: 'Grupo 1' });
    await createGroup(ana.agent, { name: 'Grupo 2' });
    await join(bia.agent, g1.inviteCode);

    const csv = await researcher.agent.get('/api/research/export/participantes');
    expect(csv.status).toBe(200);
    const [header, ...rows] = csv.text.replace('﻿', '').trim().split('\r\n');
    const cols = header!.split(',');
    expect(cols.at(-1)).toBe('grupos_estudo');
    const value = (code: string) => rows.find((r) => r.startsWith(`${code},`))!.split(',')[cols.indexOf('grupos_estudo')];
    expect(value(ana.user.participantCode)).toBe('2');
    expect(value(bia.user.participantCode)).toBe('1');
    expect(value(researcher.user.participantCode)).toBe('0');
  });
});
