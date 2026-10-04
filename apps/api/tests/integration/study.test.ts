import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/client.js';
import { SAMPLE_MEMORY, SAMPLE_PHOTOSYNTHESIS } from '../../src/db/sample-texts.js';
import { cards, reviews, users } from '../../src/db/schema.js';
import { DAY_MS, studyDayStart } from '../../src/lib/time.js';
import { adjacentSameRatio } from '../../src/modules/srs/interleave.js';
import { answerCard, getStudySummary, rateReview, startSession } from '../../src/modules/study/study.service.js';
import { createMaterialWithCards, newAgent, resetDb } from '../helpers.js';

type Agent = Awaited<ReturnType<typeof newAgent>>['agent'];

interface StudyCard {
  id: string;
  materialId: string;
  type: 'multiple_choice' | 'true_false' | 'short_answer';
  options: string[] | null;
  topic: string;
}

async function correctAnswerFor(agent: Agent, cardId: string) {
  const res = await agent.get(`/api/cards/${cardId}`);
  return res.body.card as { correctOption: number | null; answer: string; type: string };
}

async function answerCorrectly(agent: Agent, sessionId: string, card: StudyCard, extra: Record<string, unknown> = {}) {
  const full = await correctAnswerFor(agent, card.id);
  const body =
    card.type === 'short_answer'
      ? { cardId: card.id, userAnswer: full.answer, responseTimeMs: 6000, ...extra }
      : { cardId: card.id, selectedOption: full.correctOption, responseTimeMs: 4000, ...extra };
  const res = await agent.post(`/api/study/sessions/${sessionId}/answers`).send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

async function loadUser(id: string) {
  const [u] = await db.select().from(users).where(eq(users.id, id));
  return u!;
}

describe('sessões de estudo e SM-2', () => {
  beforeEach(resetDb);

  it('fluxo completo: fila intercalada, correção, nota, agendamento e resumo', async () => {
    const { agent, user } = await newAgent();
    const a = await createMaterialWithCards(agent, 'Memória', SAMPLE_MEMORY, 8);
    const b = await createMaterialWithCards(agent, 'Fotossíntese', SAMPLE_PHOTOSYNTHESIS, 8);
    const total = a.job.questionsCreated + b.job.questionsCreated;

    const before = await agent.get('/api/study/summary');
    expect(before.body.dueCount).toBe(0);
    expect(before.body.newAvailable).toBe(total);
    expect(before.body.newToday).toBe(Math.min(total, 20));

    const started = await agent.post('/api/study/sessions').send({});
    expect(started.status).toBe(201);
    const queue: StudyCard[] = started.body.cards;
    const sessionId = started.body.session.id;
    expect(queue).toHaveLength(Math.min(total, 20));
    // Intercalação: nunca duas perguntas seguidas do mesmo material (quantidades equilibradas).
    expect(adjacentSameRatio(queue, (c) => c.materialId)).toBeLessThanOrEqual(0.1);
    // A resposta não vai para o cliente antes da tentativa.
    for (const c of queue) {
      expect(c).not.toHaveProperty('answer');
      expect(c).not.toHaveProperty('correctOption');
      expect(c).not.toHaveProperty('explanation');
      expect(c).not.toHaveProperty('sourceExcerpt');
    }

    // 1ª pergunta: resposta correta → feedback + nota sugerida
    const first = queue[0]!;
    const ans = await answerCorrectly(agent, sessionId, first);
    expect(ans.isCorrect).toBe(true);
    expect(ans.verdict).toBe('correct');
    expect(ans.suggestedQuality).toBeGreaterThanOrEqual(4);
    expect(ans.explanation).toBeDefined();
    expect(ans.sourceExcerpt.length).toBeGreaterThan(0);

    // Nota 4 → intervalo de 1 dia, vencimento no início do próximo dia de estudo
    const rated = await agent.post(`/api/study/reviews/${ans.reviewId}/rate`).send({ quality: 4 });
    expect(rated.status).toBe(200);
    expect(rated.body).toMatchObject({
      rescheduled: true,
      needsRedrill: false,
      repetitions: 1,
      intervalDays: 1,
      easeFactor: 2.5,
    });
    const u = await loadUser(user.id);
    const expectedDue = studyDayStart(new Date(), u).plus({ days: 1 }).toJSDate();
    expect(new Date(rated.body.nextDueAt).toISOString()).toBe(expectedDue.toISOString());

    // Avaliar duas vezes a mesma resposta é proibido
    await agent.post(`/api/study/reviews/${ans.reviewId}/rate`).send({ quality: 5 }).expect(409);
    await agent.post(`/api/study/reviews/${ans.reviewId}/rate`).send({ quality: 7 }).expect(400);

    // 2ª pergunta: desistência → sugere 0; nota 1 → pede repetição na sessão
    const second = queue[1]!;
    const gaveUp = await agent
      .post(`/api/study/sessions/${sessionId}/answers`)
      .send({ cardId: second.id, gaveUp: true, responseTimeMs: 2000 });
    expect(gaveUp.body.suggestedQuality).toBe(0);
    expect(gaveUp.body.isCorrect).toBe(false);
    const r2 = await agent.post(`/api/study/reviews/${gaveUp.body.reviewId}/rate`).send({ quality: 1 });
    expect(r2.body).toMatchObject({ rescheduled: true, needsRedrill: true, repetitions: 0, intervalDays: 1 });
    expect(r2.body.easeFactor).toBeCloseTo(1.96, 5);

    // Repetição no mesmo dia (re-drill): registrada, mas não altera o agendamento
    const redrill = await answerCorrectly(agent, sessionId, second, { isRedrill: true });
    expect(redrill.isRedrill).toBe(true);
    const r3 = await agent.post(`/api/study/reviews/${redrill.reviewId}/rate`).send({ quality: 4 });
    expect(r3.body.rescheduled).toBe(false);
    expect(r3.body.needsRedrill).toBe(false);
    const [card2] = await db.select().from(cards).where(eq(cards.id, second.id));
    expect(card2!.reviewCount).toBe(1);
    expect(card2!.easeFactor).toBeCloseTo(1.96, 5);

    // Mesmo sem a marcação do cliente, o servidor não reagenda duas vezes no mesmo dia
    const again = await answerCorrectly(agent, sessionId, first);
    expect(again.isRedrill).toBe(true);

    // Validações
    await agent
      .post(`/api/study/sessions/${sessionId}/answers`)
      .send({ cardId: '00000000-0000-4000-8000-000000000000' })
      .expect(400);
    const mc = queue.find((c) => c.type === 'multiple_choice');
    if (mc) await agent.post(`/api/study/sessions/${sessionId}/answers`).send({ cardId: mc.id }).expect(400);

    // Resposta curta: correção heurística ou autoavaliação (sem texto)
    const sa = queue.find((c) => c.type === 'short_answer' && c.id !== first.id && c.id !== second.id);
    if (sa) {
      const selfRes = await agent.post(`/api/study/sessions/${sessionId}/answers`).send({ cardId: sa.id, responseTimeMs: 9000 });
      expect(selfRes.body.gradingMethod).toBe('self');
      expect(selfRes.body.suggestedQuality).toBeNull();
      const wrong = await agent
        .post(`/api/study/sessions/${sessionId}/answers`)
        .send({ cardId: sa.id, userAnswer: 'não faço ideia xyz', isRedrill: true });
      expect(wrong.body.gradingMethod).toBe('heuristic');
      expect(wrong.body.verdict).toBe('incorrect');
    }

    // Retomada (página recarregada): só os cartões ainda sem nota
    const resume = await agent.get(`/api/study/sessions/${sessionId}/queue`);
    expect(resume.body.answered).toBe(2);
    expect(resume.body.cards.map((c: StudyCard) => c.id)).toEqual(queue.slice(2).map((c) => c.id));
    expect(resume.body.cards.some((c: StudyCard) => c.id === first.id)).toBe(false);

    // Resumo da sessão
    const finished = await agent.post(`/api/study/sessions/${sessionId}/finish`);
    expect(finished.status).toBe(200);
    expect(finished.body.answered).toBe(2);
    expect(finished.body.passed).toBe(1);
    expect(finished.body.accuracy).toBe(0.5);
    expect(finished.body.redrills).toBe(1);
    expect(finished.body.newCards).toBe(2);
    expect(finished.body.qualityHistogram).toEqual([0, 1, 0, 0, 1, 0]);
    await agent.post(`/api/study/sessions/${sessionId}/answers`).send({ cardId: queue[3]!.id, gaveUp: true }).expect(400);

    const after = await agent.get('/api/study/summary');
    expect(after.body.today.answered).toBe(2);
    expect(after.body.today.newIntroduced).toBe(2);
    expect(after.body.newAvailable).toBe(total - 2);
    expect(new Date(after.body.nextDueAt).toISOString()).toBe(expectedDue.toISOString());

    const sessions = await agent.get('/api/study/sessions');
    expect(sessions.body.items[0]).toMatchObject({ id: sessionId, answered: 2, passed: 1 });
  });

  it('respeita o limite diário de cartões novos e retorna fila vazia quando está tudo em dia', async () => {
    const { agent } = await newAgent();
    await agent.patch('/api/me').send({ newCardsPerDay: 3 });
    await createMaterialWithCards(agent, 'Memória', SAMPLE_MEMORY, 8);
    const s = await agent.post('/api/study/sessions').send({});
    expect(s.body.cards).toHaveLength(3);
    await agent.patch('/api/me').send({ newCardsPerDay: 0 });
    const empty = await agent.post('/api/study/sessions').send({});
    expect(empty.status).toBe(200);
    expect(empty.body.session).toBeNull();
    expect(empty.body.cards).toEqual([]);
  });

  it('agenda ao longo dos dias: 1 → 6 → 15 dias, com atraso e lapsos registrados', async () => {
    const { agent, user } = await newAgent();
    const { materialId } = await createMaterialWithCards(agent, 'Fotossíntese', SAMPLE_PHOTOSYNTHESIS, 5);
    let u = await loadUser(user.id);
    const t0 = new Date();

    // Dia 0: estuda os cartões novos com nota 4
    const s0 = await startSession(u, { materialIds: [materialId] }, t0);
    const target = s0.cards[0]!;
    for (const c of s0.cards) {
      const a = await answerCard(
        u,
        s0.session!.id,
        { cardId: c.id, gaveUp: false, selectedOption: 0, userAnswer: 'x', responseTimeMs: 5000 },
        t0,
      );
      await rateReview(u, a.reviewId, 4, t0);
    }

    // Dia 1: os cartões vencem; nota 4 → intervalo 6
    const t1 = new Date(t0.getTime() + DAY_MS);
    const sum1 = await getStudySummary(u, t1);
    expect(sum1.dueCount).toBe(s0.cards.length);
    const s1 = await startSession(u, { materialIds: [materialId] }, t1);
    expect(s1.cards.map((c) => c.id).sort()).toEqual(s0.cards.map((c) => c.id).sort());
    expect(s1.cards.every((c) => !c.isNew)).toBe(true);
    const a1 = await answerCard(u, s1.session!.id, { cardId: target.id, selectedOption: 0, userAnswer: 'x' }, t1);
    const r1 = await rateReview(u, a1.reviewId, 4, t1);
    expect(r1.intervalDays).toBe(6);

    // Dia 9 (3 dias de atraso): nota 4 → intervalo ceil(6 × 2,5) = 15; atraso registrado
    const t9 = new Date(t0.getTime() + 10 * DAY_MS);
    u = await loadUser(user.id);
    const s9 = await startSession(u, { materialIds: [materialId] }, t9);
    expect(s9.cards.some((c) => c.id === target.id)).toBe(true);
    const a9 = await answerCard(u, s9.session!.id, { cardId: target.id, selectedOption: 0, userAnswer: 'x' }, t9);
    expect(a9.isRedrill).toBe(false);
    const r9 = await rateReview(u, a9.reviewId, 4, t9);
    expect(r9.intervalDays).toBe(15);
    const [log] = await db.select().from(reviews).where(eq(reviews.id, a9.reviewId));
    expect(log!.daysLate).toBe(3);
    expect(log!.prevIntervalDays).toBe(6);
    expect(log!.newIntervalDays).toBe(15);
    expect(log!.predictedRecall).toBeGreaterThan(0.8);
    expect(log!.predictedRecall).toBeLessThan(0.9);

    // Dia 30: esquece (nota 1) → lapso, volta a 1 dia
    const t30 = new Date(t0.getTime() + 30 * DAY_MS);
    const s30 = await startSession(u, { materialIds: [materialId] }, t30);
    const a30 = await answerCard(u, s30.session!.id, { cardId: target.id, gaveUp: true }, t30);
    const r30 = await rateReview(u, a30.reviewId, 1, t30);
    expect(r30).toMatchObject({ repetitions: 0, intervalDays: 1, needsRedrill: true });
    const [c] = await db.select().from(cards).where(eq(cards.id, target.id));
    expect(c!.lapses).toBe(1);
    expect(c!.reviewCount).toBe(4);
  });

  it('prática livre não altera o agendamento', async () => {
    const { agent, user } = await newAgent();
    await createMaterialWithCards(agent, 'Memória', SAMPLE_MEMORY, 5);
    const s = await agent.post('/api/study/sessions').send({});
    const card: StudyCard = s.body.cards[0];
    const ans = await answerCorrectly(agent, s.body.session.id, card);
    await agent.post(`/api/study/reviews/${ans.reviewId}/rate`).send({ quality: 5 });
    const [before] = await db.select().from(cards).where(eq(cards.id, card.id));

    const p = await agent.post('/api/study/sessions').send({ mode: 'practice', limit: 5 });
    expect(p.status).toBe(201);
    expect(p.body.cards.length).toBeGreaterThanOrEqual(1);
    const pc: StudyCard = p.body.cards.find((c: StudyCard) => c.id === card.id) ?? p.body.cards[0];
    const pa = await answerCorrectly(agent, p.body.session.id, pc);
    expect(pa.isPractice).toBe(true);
    const pr = await agent.post(`/api/study/reviews/${pa.reviewId}/rate`).send({ quality: 2 });
    expect(pr.body.rescheduled).toBe(false);
    expect(pr.body.needsRedrill).toBe(false);
    const [after] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(after!.dueAt?.toISOString()).toBe(before!.dueAt?.toISOString());
    expect(after!.easeFactor).toBe(before!.easeFactor);
    void user;
  });

  it('não permite usar a sessão de outro usuário', async () => {
    const a = await newAgent('a@teste.com');
    const b = await newAgent('b@teste.com');
    await createMaterialWithCards(a.agent, 'Memória', SAMPLE_MEMORY, 5);
    const s = await a.agent.post('/api/study/sessions').send({});
    await b.agent
      .post(`/api/study/sessions/${s.body.session.id}/answers`)
      .send({ cardId: s.body.cards[0].id, gaveUp: true })
      .expect(404);
    const ans = await a.agent
      .post(`/api/study/sessions/${s.body.session.id}/answers`)
      .send({ cardId: s.body.cards[0].id, gaveUp: true });
    await b.agent.post(`/api/study/reviews/${ans.body.reviewId}/rate`).send({ quality: 1 }).expect(404);
  });
});
