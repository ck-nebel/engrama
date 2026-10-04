/**
 * Grupo de controle: durante a pesquisa, a API bloqueia sessões de estudo e geração
 * de perguntas, mas mantém testes, questionários e materiais disponíveis.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { SAMPLE_PHOTOSYNTHESIS } from '../../src/db/sample-texts.js';
import { createMaterialWithCards, newAgent, resetDb } from '../helpers.js';

describe('grupo de controle', () => {
  let researcher: Awaited<ReturnType<typeof newAgent>>;
  let participant: Awaited<ReturnType<typeof newAgent>>;
  let materialId: string;

  beforeAll(async () => {
    await resetDb();
    researcher = await newAgent('pesquisador@teste.com', 'Pesquisadora');
    participant = await newAgent('controle@teste.com', 'Participante do Controle');
    ({ materialId } = await createMaterialWithCards(participant.agent, 'Fotossíntese', SAMPLE_PHOTOSYNTHESIS, 6));
  });

  it('bloqueia estudo e geração enquanto o participante está no grupo de controle', async () => {
    await researcher.agent.patch(`/api/research/participants/${participant.user.id}`).send({ studyGroup: 'control' }).expect(200);

    const start = await participant.agent.post('/api/study/sessions').send({});
    expect(start.status).toBe(403);
    expect(start.body.error.code).toBe('control_group');

    const practice = await participant.agent.post('/api/study/sessions').send({ mode: 'practice' });
    expect(practice.status).toBe(403);

    const generate = await participant.agent.post(`/api/materials/${materialId}/generate`).send({ count: 4 });
    expect(generate.status).toBe(403);
    expect(generate.body.error.code).toBe('control_group');

    // Continua podendo responder testes e questionários e consultar os materiais.
    await participant.agent.get('/api/tests').expect(200);
    await participant.agent.get('/api/sus').expect(200);
    await participant.agent.get('/api/materials').expect(200);
  });

  it('libera o uso quando o pesquisador retira o participante do grupo (lista de espera)', async () => {
    await researcher.agent.patch(`/api/research/participants/${participant.user.id}`).send({ studyGroup: null }).expect(200);
    const start = await participant.agent.post('/api/study/sessions').send({});
    expect(start.status).toBe(201);
    expect(start.body.session.id).toBeTruthy();
  });

  it('não afeta o grupo experimental', async () => {
    await researcher.agent
      .patch(`/api/research/participants/${participant.user.id}`)
      .send({ studyGroup: 'experimental' })
      .expect(200);
    const start = await participant.agent.post('/api/study/sessions').send({ mode: 'practice' });
    expect(start.status).toBe(201);
  });
});
