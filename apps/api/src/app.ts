import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { pool } from './db/client.js';
import { logger } from './lib/logger.js';
import { authenticate, requireAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/error-handler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { cardsRouter } from './modules/cards/cards.routes.js';
import { generationRouter } from './modules/generation/generation.routes.js';
import { groupsRouter } from './modules/groups/groups.routes.js';
import { llmStatus } from './modules/llm/index.js';
import { materialsRouter } from './modules/materials/materials.routes.js';
import { researchRouter } from './modules/research/research.routes.js';
import { participantRouter } from './modules/research/participant.routes.js';
import { statsRouter } from './modules/stats/stats.routes.js';
import { studyRouter } from './modules/study/study.routes.js';
import { meRouter } from './modules/users/me.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // HSTS só faz sentido atrás de HTTPS (produção); em rede local por HTTP ele atrapalharia.
      strictTransportSecurity: env.isProduction && env.cookieSecure,
      contentSecurityPolicy: env.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              imgSrc: ["'self'", 'data:'],
              styleSrc: ["'self'", "'unsafe-inline'"],
              fontSrc: ["'self'", 'data:'],
              connectSrc: ["'self'"],
              // Sem HTTPS (ex.: teste em rede local por http://IP:3333), "upgrade-insecure-requests"
              // faria o navegador pedir os arquivos por https e a página não carregaria.
              upgradeInsecureRequests: env.cookieSecure ? [] : null,
            },
          }
        : false,
    }),
  );
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  if (!env.isTest) {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') ?? false },
        customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
      }),
    );
  }
  app.use(authenticate);

  // Verificação leve, sem consultar o banco: usada pela hospedagem (Render) e pelo Docker a cada
  // poucos segundos. Assim um banco que hiberna quando ocioso (ex.: Neon) não fica acordado à toa.
  app.get('/api/health/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Verificação completa (banco e configuração da IA), para diagnóstico.
  app.get('/api/health', async (_req, res) => {
    let database = 'ok';
    try {
      await pool.query('select 1');
    } catch {
      database = 'erro';
    }
    res
      .status(database === 'ok' ? 200 : 503)
      .json({ status: database === 'ok' ? 'ok' : 'degradado', database, llm: llmStatus() });
  });

  app.use('/api/auth', authRouter);

  const api = Router();
  api.use(requireAuth);
  api.use('/me', meRouter);
  api.use('/materials', materialsRouter);
  api.use('/cards', cardsRouter);
  api.use('/study', studyRouter);
  api.use('/stats', statsRouter);
  api.use('/groups', groupsRouter);
  api.use('/research', researchRouter);
  api.use('/', participantRouter);
  api.use('/', generationRouter);
  app.use('/api', api);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Rota não encontrada.' } });
  });

  // Em produção, a API também serve o front-end (SPA) já compilado.
  const webDist = env.webDistDir ? path.resolve(env.webDistDir) : null;
  if (webDist && fs.existsSync(path.join(webDist, 'index.html'))) {
    // Arquivos em /assets têm hash no nome: podem ficar em cache por muito tempo.
    app.use(
      '/assets',
      express.static(path.join(webDist, 'assets'), { index: false, immutable: true, maxAge: '1y', fallthrough: false }),
    );
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
