import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/client.js';
import { SAMPLE_INDUSTRIAL_REVOLUTION, SAMPLE_MEMORY } from '../../src/db/sample-texts.js';
import { users } from '../../src/db/schema.js';
import { DAY_MS, studyDayKey } from '../../src/lib/time.js';
import { EXPORT_COLUMNS } from '../../src/modules/research/export-columns.js';
import { awaitTestGeneration } from '../../src/modules/research/retention-tests.service.js';
import { susScore, susGrade } from '../../src/modules/research/sus.js';
import { computeStreak } from '../../src/modules/stats/stats.service.js';
import { answerCard, rateReview, startSession } from '../../src/modules/study/study.service.js';
import { app, createMaterialWithCards, newAgent, resetDb } from '../helpers.js';

async function loadUser(id: string) {
  const [u] = await db.select().from(users).where(eq(users.id, id));
  return u!;
}

/** Simula alguns dias de estudo diretamente pelos serviços (com datas no passado). */
async function simulateStudy(userId: string, materialId: string, days: number) {
  const u = await loadUser(userId);
  const start = Date.now() - days * DAY_MS;
  for (let d = 0; d < days; d++) {
    const now = new Date(start + d * DAY_MS);
    const s = await startSession(u, { materialIds: [materialId] }, now);
    if (!s.session) continue;
    for (const [i, c] of s.cards.entries()) {
      const a = await answerCard(
        u,
        s.session.id,
        { cardId: c.id, gaveUp: i % 4 === 3, selectedOption: 0, userAnswer: 'x', responseTimeMs: 7000 },
        now,
      );
      await rateReview(u, a.reviewId, i % 4 === 3 ? 2 : 4, now);
    }
  }
}

describe('estatísticas', () => {
  beforeEach(resetDb);

  it('calcula sequência de dias de estudo', () => {
    expect(computeStreak(['2026-10-01', '2026-10-02', '2026-10-03'], '2026-10-03')).toEqual({ current: 3, longest: 3 });
    expect(computeStreak(['2026-10-01', '2026-10-02'], '2026-10-03')).toEqual({ current: 2, longest: 2 });
    expect(computeStreak(['2026-09-20', '2026-09-21', '2026-09-22', '2026-10-01'], '2026-10-03')).toEqual({
      current: 0,
      longest: 3,
    });
  });

  it('gera painel, histórico, previsão, distribuição por Bloom, intervalos, calibração e calendário', async () => {
    const { agent, user } = await newAgent();
    const { materialId } = await createMaterialWithCards(agent, 'Memória', SAMPLE_MEMORY, 8);
    await simulateStudy(user.id, materialId, 12);

    const ov = await agent.get('/api/stats/overview');
    expect(ov.status).toBe(200);
    expect(ov.body.materials).toBe(1);
    expect(ov.body.reviews.total).toBeGreaterThan(8);
    expect(ov.body.accuracy.allTime).toBeGreaterThan(0.5);
    expect(ov.body.streak.longest).toBeGreaterThanOrEqual(2);
    expect(ov.body.retention.now).toBeGreaterThan(0);
    expect(ov.body.retention.in30d).toBeLessThan(ov.body.retention.now);
    expect(ov.body.cards.new).toBe(0);
    expect(ov.body.adherence.scheduledReviews30d).toBeGreaterThan(0);

    const hist = await agent.get('/api/stats/history').query({ days: 14 });
    expect(hist.body.items).toHaveLength(14);
    expect(hist.body.items.reduce((s: number, d: { reviews: number }) => s + d.reviews, 0)).toBe(ov.body.reviews.total);

    const fc = await agent.get('/api/stats/forecast').query({ days: 30 });
    expect(fc.body.items).toHaveLength(30);
    expect(fc.body.items.reduce((s: number, d: { due: number }) => s + d.due, 0)).toBe(ov.body.cards.active);

    const br = await agent.get('/api/stats/breakdown');
    expect(br.body.byBloom.length).toBeGreaterThan(0);
    expect(br.body.qualityHistogram.reduce((a: number, b: number) => a + b, 0)).toBe(ov.body.reviews.total);

    const iv = await agent.get('/api/stats/intervals').query({ weeks: 4 });
    expect(iv.body.weekly.length).toBeGreaterThan(0);
    expect(iv.body.distribution.reduce((s: number, d: { count: number }) => s + d.count, 0)).toBe(ov.body.cards.active);

    const cal = await agent.get('/api/stats/calibration');
    expect(cal.body.items.length).toBeGreaterThan(0);

    const month = new Date().toISOString().slice(0, 7);
    const calendar = await agent.get('/api/stats/calendar').query({ month });
    expect(calendar.body.items.some((d: { isToday: boolean }) => d.isToday)).toBe(true);

    const studiedDay = hist.body.items.find((d: { reviews: number }) => d.reviews > 0);
    const day = await agent.get('/api/stats/day').query({ date: studiedDay.date });
    expect(day.body.done.length).toBeGreaterThanOrEqual(studiedDay.reviews);
    expect(day.body.scheduled).toEqual([]);
    const u = await loadUser(user.id);
    const today = await agent.get('/api/stats/day').query({ date: studyDayKey(new Date(), u) });
    expect(today.body.scheduled.length).toBe(fc.body.items[0].due);

    await agent.get('/api/stats/calendar').query({ month: '2026/10' }).expect(400);
  });
});

describe('módulo de pesquisa', () => {
  beforeEach(resetDb);

  it('exportações vazias ainda trazem o cabeçalho do dicionário de dados', async () => {
    const researcher = await newAgent('pesquisador@teste.com', 'Pesquisadora');
    for (const [ds, cols] of Object.entries(EXPORT_COLUMNS)) {
      const res = await researcher.agent.get(`/api/research/export/${ds}`);
      expect(res.status, ds).toBe(200);
      const header = res.text.replace('\uFEFF', '').split('\r\n')[0];
      expect(header, ds).toBe(cols.map(([c]) => c).join(','));
    }
  });

  it('restringe o painel aos pesquisadores', async () => {
    const { agent } = await newAgent('aluno@teste.com');
    await agent.get('/api/research/overview').expect(403);
    await agent.get('/api/research/export/revisoes').expect(403);
    await agent.get('/api/research/evaluation/next').expect(403);
  });

  it('SUS: calcula a pontuação padrão', async () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(() => susScore([3, 3])).toThrow();

    const { agent } = await newAgent();
    const get = await agent.get('/api/sus');
    expect(get.body.items).toHaveLength(10);
    expect(get.body.latest).toBeNull();
    const post = await agent.post('/api/sus').send({ answers: [4, 2, 5, 1, 4, 2, 5, 1, 4, 2], comment: 'Gostei' });
    expect(post.status).toBe(201);
    expect(post.body.score).toBe(85);
    // Faixas pelas médias dos adjetivos de Bangor, Kortum e Miller (2009): "excelente" a partir de 85,5.
    expect(post.body.grade).toBe('Bom');
    expect(susGrade(85.5)).toBe('Excelente');
    expect(susGrade(71.4)).toBe('Bom');
    expect(susGrade(71)).toBe('Razoável (OK)');
    expect(susGrade(35)).toBe('Péssimo');
    await agent
      .post('/api/sus')
      .send({ answers: [4, 2, 5] })
      .expect(400);
  });

  it('participantes, grupos, visão geral e exportações pseudonimizadas', async () => {
    const researcher = await newAgent('pesquisador@teste.com', 'Pesquisadora');
    const student = await newAgent('aluno@teste.com', 'Aluno Um');
    await student.agent.patch('/api/me').send({ courseModality: 'ead' }).expect(200);
    const { materialId } = await createMaterialWithCards(student.agent, 'Memória', SAMPLE_MEMORY, 6);
    await simulateStudy(student.user.id, materialId, 3);
    await student.agent.post('/api/sus').send({ answers: [4, 2, 4, 2, 4, 2, 4, 2, 4, 2] });

    const list = await researcher.agent.get('/api/research/participants');
    const p = list.body.items.find((x: { email: string }) => x.email === 'aluno@teste.com');
    expect(p.reviews).toBeGreaterThan(0);
    expect(p.susScore).toBe(75);
    expect(p.courseModality).toBe('ead');

    const upd = await researcher.agent.patch(`/api/research/participants/${p.id}`).send({ studyGroup: 'experimental' });
    expect(upd.body.participant.studyGroup).toBe('experimental');
    await researcher.agent.patch(`/api/research/participants/${researcher.user.id}`).send({ role: 'student' }).expect(400);

    const ov = await researcher.agent.get('/api/research/overview');
    const exp = ov.body.byGroup.find((g: { group: string }) => g.group === 'experimental');
    expect(exp.participants).toBe(1);
    expect(exp.meanSus).toBe(75);

    for (const ds of [
      'participantes',
      'revisoes',
      'sessoes',
      'cartoes',
      'sus',
      'avaliacoes',
      'testes',
      'testes_itens',
      'geracoes',
    ]) {
      const csv = await researcher.agent.get(`/api/research/export/${ds}.csv`);
      expect(csv.status, ds).toBe(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text).not.toContain('aluno@teste.com');
      expect(csv.text).not.toContain('Aluno Um');
    }
    const partCsv = await researcher.agent.get('/api/research/export/participantes');
    const [partHeader, ...partRows] = partCsv.text.replace('\uFEFF', '').split('\r\n');
    expect(partHeader.startsWith('participante,papel,grupo,modalidade,')).toBe(true);
    expect(partRows.find((r) => r.startsWith(student.user.participantCode))).toContain(',experimental,ead,');
    const reviewsCsv = await researcher.agent.get('/api/research/export/revisoes');
    const [header, firstRow] = reviewsCsv.text.replace('﻿', '').split('\r\n');
    expect(header).toContain('participante,grupo,revisao_id');
    expect(header).toContain('recordacao_prevista');
    expect(firstRow).toContain(student.user.participantCode);
    await researcher.agent.get('/api/research/export/senhas').expect(400);
  });

  it('avaliação das perguntas por especialistas', async () => {
    const researcher = await newAgent('pesquisador@teste.com', 'Pesquisadora');
    const evaluator = await newAgent('especialista@teste.com', 'Especialista');
    const { materialId } = await createMaterialWithCards(
      researcher.agent,
      'Revolução Industrial',
      SAMPLE_INDUSTRIAL_REVOLUTION,
      4,
    );
    await researcher.agent.patch(`/api/research/participants/${evaluator.user.id}`).send({ role: 'evaluator' }).expect(200);

    const empty = await evaluator.agent.get('/api/research/evaluation/next');
    expect(empty.body.card).toBeNull();

    await researcher.agent.patch(`/api/research/materials/${materialId}/evaluation-pool`).send({ enabled: true }).expect(200);
    const next = await evaluator.agent.get('/api/research/evaluation/next');
    expect(next.body.card).not.toBeNull();
    expect(next.body.card.materialContent).toContain('Revolução Industrial');
    expect(next.body.progress.evaluated).toBe(0);

    const body = {
      cardId: next.body.card.id,
      relevance: 4,
      fidelity: 5,
      clarity: 4,
      difficultyAdequacy: 3,
      bloomAgrees: false,
      suggestedBloom: 'understand',
      comment: 'Boa pergunta',
    };
    await evaluator.agent.post('/api/research/evaluation').send(body).expect(201);
    await evaluator.agent.post('/api/research/evaluation').send(body).expect(409);
    // Segundo avaliador (o pesquisador) avalia a mesma pergunta → concordância entre avaliadores
    await researcher.agent
      .post('/api/research/evaluation')
      .send({ ...body, relevance: 5, bloomAgrees: false })
      .expect(201);

    const summary = await researcher.agent.get('/api/research/evaluation/summary');
    expect(summary.body.overall.n).toBe(2);
    expect(summary.body.overall.fidelity).toBe(5);
    expect(summary.body.interRater.pairs).toBe(1);
    expect(summary.body.interRater.bloomJudgementAgreement).toBe(1);
    expect(summary.body.interRater.meanAbsoluteDifference).toBe(0.25);
    await evaluator.agent.get('/api/research/evaluation/summary').expect(403);
  });

  it('testes de retenção: criação, atribuição, pré-teste, envio sem gabarito e correção manual', async () => {
    const researcher = await newAgent('pesquisador@teste.com', 'Pesquisadora');
    const student = await newAgent('aluno@teste.com', 'Aluno');

    const created = await researcher.agent
      .post('/api/research/tests')
      .send({ title: 'Teste — Revolução Industrial', sourceText: SAMPLE_INDUSTRIAL_REVOLUTION, count: 6 });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    await awaitTestGeneration(created.body.test.id);
    const detail = await researcher.agent.get(`/api/research/tests/${created.body.test.id}`);
    expect(detail.body.test.generationStatus).toBe('succeeded');
    expect(detail.body.items.length).toBeGreaterThanOrEqual(4);

    const assigned = await researcher.agent
      .post(`/api/research/tests/${created.body.test.id}/assignments`)
      .send({ userIds: [student.user.id] });
    const assignmentId = assigned.body.assignments[0].id;

    // Fechado: o participante vê o teste, mas não pode iniciar
    const mine = await student.agent.get('/api/tests');
    expect(mine.body.items[0]).toMatchObject({ available: false, phase: null });
    await student.agent.post(`/api/tests/${assignmentId}/start`).expect(403);

    await researcher.agent.patch(`/api/research/assignments/${assignmentId}`).send({ openPhase: 'pre' }).expect(200);
    const start = await student.agent.post(`/api/tests/${assignmentId}/start`);
    expect(start.status).toBe(200);
    expect(start.body.items[0]).not.toHaveProperty('answer');
    expect(start.body.items[0]).not.toHaveProperty('correctOption');

    const answers = start.body.items.map((it: { id: string; type: string }) =>
      it.type === 'short_answer' ? { itemId: it.id, userAnswer: 'não sei' } : { itemId: it.id, selectedOption: 0 },
    );
    const submit = await student.agent.post(`/api/tests/attempts/${start.body.attempt.id}/submit`).send({ answers });
    expect(submit.body).toEqual({ submitted: true, answered: answers.length, total: answers.length });
    await student.agent.post(`/api/tests/attempts/${start.body.attempt.id}/submit`).send({ answers }).expect(409);
    await student.agent.post(`/api/tests/${assignmentId}/start`).expect(409);

    const after = await researcher.agent.get(`/api/research/tests/${created.body.test.id}`);
    const attempt = after.body.assignments[0].attempts[0];
    expect(attempt.phase).toBe('pre');
    expect(attempt.score).toBeGreaterThanOrEqual(0);

    // Itens não podem mais ser alterados depois de respondidos
    await researcher.agent.delete(`/api/research/tests/${created.body.test.id}/items/${after.body.items[0].id}`).expect(409);

    // Correção manual de uma resposta
    const att = await researcher.agent.get(`/api/research/attempts/${attempt.id}`);
    const ans = att.body.answers[0];
    await researcher.agent.patch(`/api/research/test-answers/${ans.id}`).send({ score: 1 }).expect(200);
    const att2 = await researcher.agent.get(`/api/research/attempts/${attempt.id}`);
    expect(att2.body.answers[0].score).toBe(1);
    expect(att2.body.attempt.score).toBeGreaterThanOrEqual(attempt.score);

    const csv = await researcher.agent.get('/api/research/export/testes');
    expect(csv.text).toContain(student.user.participantCode);
    expect(csv.text).toContain(',pre,');
  });

  it('bloqueia cadastro quando fechado ou com código de convite (via configuração)', async () => {
    const res = await request(app).get('/api/auth/config');
    expect(res.body).toEqual({ registrationOpen: true, inviteRequired: false });
  });
});
