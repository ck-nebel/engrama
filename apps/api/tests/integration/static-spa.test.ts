/**
 * Front-end servido pela API (produção): fallback da SPA, cache dos arquivos
 * com hash e respostas 404 em JSON.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { errorHandler } from '../../src/middleware/error-handler.js';

describe('front-end servido pela API', () => {
  let dir: string;
  let app: express.Express;
  const mutableEnv = env as { webDistDir?: string };
  const previous = mutableEnv.webDistDir;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engrama-web-'));
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
    fs.writeFileSync(path.join(dir, 'assets', 'app-abc123.js'), 'console.log(1)');
    fs.writeFileSync(path.join(dir, 'theme-init.js'), '/* tema */');
    mutableEnv.webDistDir = dir;
    app = createApp();
  });

  afterAll(() => {
    mutableEnv.webDistDir = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('devolve o index.html para rotas do front-end (GET e HEAD)', async () => {
    const get = await request(app).get('/estudar/sessao/123');
    expect(get.status).toBe(200);
    expect(get.headers['content-type']).toMatch(/text\/html/);
    expect(get.text).toContain('id="root"');

    const head = await request(app).head('/materiais');
    expect(head.status).toBe(200);
  });

  it('serve arquivos com hash com cache longo e imutável', async () => {
    const res = await request(app).get('/assets/app-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers['cache-control']).toContain('max-age=31536000');
  });

  it('não devolve o index.html no lugar de um arquivo inexistente em /assets', async () => {
    const res = await request(app).get('/assets/Pagina-antiga.js');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('responde à verificação leve de saúde sem consultar o banco', async () => {
    const res = await request(app).get('/api/health/live');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('nunca devolve o index.html para rotas da API', async () => {
    // Sem sessão, a API responde 401 antes mesmo de procurar a rota — sempre em JSON.
    const res = await request(app).get('/api/rota-que-nao-existe');
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });
});

describe('errorHandler', () => {
  function appWith(error: unknown) {
    const a = express();
    a.get('/x', (_req, _res, next) => next(error));
    a.use(errorHandler);
    return a;
  }

  it('repassa erros HTTP 4xx de bibliotecas', async () => {
    const res = await request(appWith(Object.assign(new Error('Payload'), { status: 400 }))).get('/x');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('não expõe detalhes de erros inesperados', async () => {
    const res = await request(appWith(new Error('senha do banco: 123'))).get('/x');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('senha');
  });
});
