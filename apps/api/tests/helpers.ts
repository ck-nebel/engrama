import request from 'supertest';
import { expect } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/client.js';
import { awaitJob } from '../src/modules/generation/generation.service.js';

export const app = createApp();

export const PASSWORD = 'senha-segura-123';

export async function resetDb(): Promise<void> {
  await pool.query(`TRUNCATE
    retention_test_answers, retention_test_attempts, retention_test_assignments, retention_test_items, retention_tests,
    study_group_materials, study_group_members, study_groups,
    question_evaluations, sus_responses, reviews, study_sessions, cards, generation_jobs, materials, users
    RESTART IDENTITY CASCADE`);
}

export async function newAgent(email = 'aluno@teste.com', name = 'Aluno Teste') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ name, email, password: PASSWORD, consent: true });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { agent, user: res.body.user as { id: string; role: string; participantCode: string } };
}

export async function createMaterialWithCards(
  agent: ReturnType<typeof request.agent>,
  title: string,
  content: string,
  count = 8,
) {
  const m = await agent.post('/api/materials').send({ title, content });
  expect(m.status, JSON.stringify(m.body)).toBe(201);
  const g = await agent.post(`/api/materials/${m.body.material.id}/generate`).send({ count });
  expect(g.status, JSON.stringify(g.body)).toBe(202);
  await awaitJob(g.body.job.id);
  const job = await agent.get(`/api/generation-jobs/${g.body.job.id}`);
  expect(job.body.job.status, JSON.stringify(job.body.job)).toBe('succeeded');
  return { materialId: m.body.material.id as string, job: job.body.job };
}
