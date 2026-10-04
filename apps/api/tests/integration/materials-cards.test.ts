import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_MEMORY, SAMPLE_PHOTOSYNTHESIS } from '../../src/db/sample-texts.js';
import { createMaterialWithCards, newAgent, resetDb } from '../helpers.js';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures');

describe('materiais', () => {
  beforeEach(resetDb);

  it('cria, lista, detalha, edita e exclui', async () => {
    const { agent } = await newAgent();
    const created = await agent
      .post('/api/materials')
      .send({ title: '  Memória  ', subject: 'Psicologia', content: SAMPLE_MEMORY });
    expect(created.status).toBe(201);
    expect(created.body.material.title).toBe('Memória');
    expect(created.body.material.wordCount).toBeGreaterThan(400);
    expect(created.body.suggestedQuestionCount).toBeGreaterThanOrEqual(5);
    const id = created.body.material.id;

    const list = await agent.get('/api/materials');
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).not.toHaveProperty('content');
    expect(list.body.items[0].stats.total).toBe(0);

    const detail = await agent.get(`/api/materials/${id}`);
    expect(detail.body.material.content).toContain('Ebbinghaus');

    const upd = await agent.patch(`/api/materials/${id}`).send({ title: 'Memória humana' });
    expect(upd.body.material.title).toBe('Memória humana');

    await agent.delete(`/api/materials/${id}`).expect(204);
    await agent.get(`/api/materials/${id}`).expect(404);
  });

  it('recusa materiais curtos demais e identificadores inválidos', async () => {
    const { agent } = await newAgent();
    const r = await agent.post('/api/materials').send({ title: 'Curto', content: 'Texto com poucas palavras.' });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/curto demais/);
    await agent.get('/api/materials/nao-e-uuid').expect(400);
  });

  it('isola os dados entre usuários', async () => {
    const a = await newAgent('a@teste.com');
    const b = await newAgent('b@teste.com');
    const m = await a.agent.post('/api/materials').send({ title: 'Privado', content: SAMPLE_MEMORY });
    await b.agent.get(`/api/materials/${m.body.material.id}`).expect(404);
    await b.agent.patch(`/api/materials/${m.body.material.id}`).send({ title: 'x' }).expect(404);
    await b.agent.post(`/api/materials/${m.body.material.id}/generate`).send({}).expect(404);
    expect((await b.agent.get('/api/materials')).body.items).toHaveLength(0);
  });

  it.each([
    ['revolucao.pdf', 'pdf', 'James Watt'],
    ['resumo.docx', 'docx', 'cloroplastos'],
    ['anotacoes.txt', 'txt', 'rubisco'],
  ])('extrai texto de %s', async (file, type, expected) => {
    const { agent } = await newAgent();
    const res = await agent.post('/api/materials/extract').attach('file', path.join(fixtures, file));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.sourceType).toBe(type);
    expect(res.body.text).toContain(expected);
    expect(res.body.wordCount).toBeGreaterThan(20);
    expect(res.body.suggestedTitle.length).toBeGreaterThan(0);
  });

  it('recusa formatos não suportados', async () => {
    const { agent } = await newAgent();
    const res = await agent.post('/api/materials/extract').attach('file', Buffer.from('conteúdo'), 'planilha.xlsx');
    expect(res.status).toBe(422);
  });
});

describe('geração de perguntas e cartões', () => {
  beforeEach(resetDb);

  it('gera perguntas (modo demonstração), registra o job e cria cartões novos', async () => {
    const { agent } = await newAgent();
    const { materialId, job } = await createMaterialWithCards(agent, 'Fotossíntese', SAMPLE_PHOTOSYNTHESIS, 8);
    expect(job.provider).toBe('demo');
    expect(job.promptVersion).toBe('v1.0');
    expect(job.questionsCreated).toBeGreaterThanOrEqual(6);
    expect(job.params.resolvedDifficulty).toBe('standard');
    expect(job.keyConcepts.length).toBeGreaterThan(0);

    const cards = await agent.get('/api/cards').query({ materialId });
    expect(cards.body.total).toBe(job.questionsCreated);
    for (const c of cards.body.items) {
      expect(c.origin).toBe('demo');
      expect(c.srs.maturity).toBe('new');
      expect(c.srs.dueAt).toBeNull();
      expect(c.fidelityScore).toBe(1);
      expect(c.sourceExcerpt.length).toBeGreaterThan(10);
    }

    const detail = await agent.get(`/api/materials/${materialId}`);
    expect(detail.body.stats.new).toBe(job.questionsCreated);
    expect(detail.body.jobs).toHaveLength(1);

    // Uma segunda geração evita repetir as perguntas existentes.
    const again = await createMaterialWithCards(agent, 'Fotossíntese 2', SAMPLE_PHOTOSYNTHESIS, 5);
    expect(again.job.status).toBe('succeeded');
  });

  it('valida os parâmetros de geração', async () => {
    const { agent } = await newAgent();
    const m = await agent.post('/api/materials').send({ title: 'M', content: SAMPLE_MEMORY });
    await agent
      .post(`/api/materials/${m.body.material.id}/generate`)
      .send({ bloomLevels: ['memorizar'] })
      .expect(400);
    await agent.post(`/api/materials/${m.body.material.id}/generate`).send({ count: 0 }).expect(400);
  });

  it('opções de geração informam o modo demonstração e os níveis de Bloom', async () => {
    const { agent } = await newAgent();
    const res = await agent.get('/api/generation/options');
    expect(res.body.llm.demo).toBe(true);
    expect(res.body.bloomLevels.map((b: { id: string }) => b.id)).toEqual([
      'remember',
      'understand',
      'apply',
      'analyze',
      'evaluate',
      'create',
    ]);
  });

  it('edita, valida, sinaliza, suspende, reinicia e exclui cartões', async () => {
    const { agent } = await newAgent();
    const { materialId } = await createMaterialWithCards(agent, 'Memória', SAMPLE_MEMORY, 8);

    // Criação manual
    const manual = await agent.post('/api/cards').send({
      materialId,
      type: 'multiple_choice',
      question: 'Quem descreveu a curva do esquecimento?',
      options: ['Ebbinghaus', 'Bjork', 'Woźniak'],
      correctOption: 0,
      explanation: 'Ebbinghaus, no século XIX.',
      topic: 'Curva do esquecimento',
    });
    expect(manual.status, JSON.stringify(manual.body)).toBe(201);
    expect(manual.body.card.origin).toBe('user');
    expect(manual.body.card.answer).toBe('Ebbinghaus');
    const id = manual.body.card.id;

    await agent
      .patch(`/api/cards/${id}`)
      .send({ options: ['A', 'B'] })
      .expect(400);
    await agent.patch(`/api/cards/${id}`).send({ correctOption: 5 }).expect(400);
    const upd = await agent.patch(`/api/cards/${id}`).send({ correctOption: 1, bloomLevel: 'understand', difficulty: 4 });
    expect(upd.body.card.answer).toBe('Bjork');
    expect(upd.body.card.bloomLevel).toBe('understand');

    const tf = await agent
      .post('/api/cards')
      .send({ materialId, type: 'true_false', question: 'O SM-2 foi criado em 1987.', answer: 'verdadeiro' });
    expect(tf.body.card.options).toEqual(['Verdadeiro', 'Falso']);
    expect(tf.body.card.correctOption).toBe(0);

    const flagged = await agent.post(`/api/cards/${id}/flag`).send({ reason: 'Ambígua', suspend: true });
    expect(flagged.body.card.flagged).toBe(true);
    expect(flagged.body.card.status).toBe('suspended');
    expect((await agent.get('/api/cards').query({ flagged: 'true' })).body.total).toBe(1);
    const unflagged = await agent.post(`/api/cards/${id}/unflag`);
    expect(unflagged.body.card.flagged).toBe(false);

    const search = await agent.get('/api/cards').query({ q: 'curva do esquecimento' });
    expect(search.body.total).toBeGreaterThanOrEqual(1);

    const reset = await agent.post(`/api/cards/${id}/reset`);
    expect(reset.body.card.srs.repetitions).toBe(0);

    const all = await agent.get('/api/cards').query({ materialId });
    const ids = all.body.items.slice(0, 3).map((c: { id: string }) => c.id);
    const bulk = await agent.post('/api/cards/bulk').send({ ids, action: 'suspend' });
    expect(bulk.body.affected).toBe(3);
    expect((await agent.get('/api/cards').query({ materialId, status: 'suspended' })).body.total).toBeGreaterThanOrEqual(3);

    await agent.delete(`/api/cards/${id}`).expect(204);
    await agent.get(`/api/cards/${id}`).expect(404);
  });
});
