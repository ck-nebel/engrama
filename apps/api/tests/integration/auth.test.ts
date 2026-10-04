import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, newAgent, PASSWORD, resetDb } from '../helpers.js';

describe('autenticação e conta', () => {
  beforeEach(resetDb);

  it('cadastra, mantém a sessão por cookie e sai', async () => {
    const { agent, user } = await newAgent();
    expect(user.participantCode).toMatch(/^P-[A-Z0-9]{5}$/);
    expect(user.role).toBe('student');
    expect(user).not.toHaveProperty('passwordHash');

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('aluno@teste.com');

    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('exige consentimento e rejeita e-mail duplicado (sem diferenciar maiúsculas)', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Sem Termo', email: 'x@teste.com', password: PASSWORD, consent: false })
      .expect(400);
    await newAgent('dup@teste.com');
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Outro', email: 'DUP@teste.com', password: PASSWORD, consent: true });
    expect(res.status).toBe(409);
  });

  it('valida senha fraca e e-mail inválido', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Fulano', email: 'invalido', password: '123', consent: true });
    expect(res.status).toBe(400);
  });

  it('entra com e-mail em qualquer caixa e recusa senha errada', async () => {
    await newAgent('login@teste.com');
    await request(app).post('/api/auth/login').send({ email: 'LOGIN@teste.com', password: PASSWORD }).expect(200);
    const bad = await request(app).post('/api/auth/login').send({ email: 'login@teste.com', password: 'errada-123' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.message).toBe('E-mail ou senha incorretos.');
  });

  it('e-mails configurados em RESEARCHER_EMAILS recebem o papel de pesquisador', async () => {
    const { user } = await newAgent('pesquisador@teste.com', 'Pesquisador');
    expect(user.role).toBe('researcher');
  });

  it('rotas protegidas exigem autenticação', async () => {
    await request(app).get('/api/materials').expect(401);
    await request(app).get('/api/study/summary').expect(401);
  });

  it('atualiza preferências, troca a senha, exporta e exclui a conta', async () => {
    const { agent } = await newAgent();
    const upd = await agent.patch('/api/me').send({ newCardsPerDay: 5, timezone: 'America/Manaus', hideOptionsFirst: true });
    expect(upd.status).toBe(200);
    expect(upd.body.user.newCardsPerDay).toBe(5);
    expect(upd.body.user.timezone).toBe('America/Manaus');
    await agent.patch('/api/me').send({ timezone: 'Lua/Crateras' }).expect(400);

    await agent.post('/api/me/password').send({ currentPassword: 'errada', newPassword: 'nova-senha-123' }).expect(400);
    await agent.post('/api/me/password').send({ currentPassword: PASSWORD, newPassword: 'nova-senha-123' }).expect(204);

    const exp = await agent.get('/api/me/export');
    expect(exp.status).toBe(200);
    expect(exp.body.user.email).toBe('aluno@teste.com');
    expect(Array.isArray(exp.body.materials)).toBe(true);

    await agent.delete('/api/me').send({ password: 'nova-senha-123' }).expect(204);
    await request(app).post('/api/auth/login').send({ email: 'aluno@teste.com', password: 'nova-senha-123' }).expect(401);
  });

  it('registra a modalidade do curso (opcional) e permite alterá-la ou removê-la', async () => {
    const semModalidade = await newAgent('sem@teste.com');
    expect(semModalidade.user).toHaveProperty('courseModality', null);

    const ead = request.agent(app);
    const res = await ead
      .post('/api/auth/register')
      .send({ name: 'Aluna EAD', email: 'ead@teste.com', password: PASSWORD, consent: true, courseModality: 'ead' });
    expect(res.status).toBe(201);
    expect(res.body.user.courseModality).toBe('ead');

    const upd = await ead.patch('/api/me').send({ courseModality: 'presencial' });
    expect(upd.body.user.courseModality).toBe('presencial');
    const limpa = await ead.patch('/api/me').send({ courseModality: null });
    expect(limpa.body.user.courseModality).toBeNull();
    await ead.patch('/api/me').send({ courseModality: 'hibrido' }).expect(400);
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Outro', email: 'x@teste.com', password: PASSWORD, consent: true, courseModality: 'online' })
      .expect(400);
  });

  it('responde ao health check', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('ok');
    expect(res.body.llm.demo).toBe(true);
  });
});
