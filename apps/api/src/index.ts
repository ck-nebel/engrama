import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDb } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { logger } from './lib/logger.js';
import { failInterruptedJobs } from './modules/generation/generation.service.js';
import { failInterruptedTestGenerations } from './modules/research/retention-tests.service.js';
import { llmStatus } from './modules/llm/index.js';

async function main() {
  if (process.env.SKIP_MIGRATIONS !== 'true') {
    await runMigrations();
    logger.info('Migrações do banco verificadas.');
  }
  const failed = (await failInterruptedJobs()) + (await failInterruptedTestGenerations());
  if (failed > 0) logger.warn({ failed }, 'Gerações interrompidas por reinicialização foram marcadas como falhas.');

  const app = createApp();
  const server = app.listen(env.port, () => {
    const llm = llmStatus();
    logger.info(
      { port: env.port, llm: `${llm.provider}/${llm.model}`, demo: llm.demo },
      `API do Engrama ouvindo em http://localhost:${env.port}`,
    );
    if (llm.demo) {
      logger.warn('LLM_PROVIDER=demo: as perguntas serão geradas por heurística local. Configure um provedor de IA no .env.');
    } else if (!llm.configured) {
      logger.warn('Chave de API do provedor de IA não configurada: a geração de perguntas vai falhar.');
    }
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Encerrando...');
    server.close(() => {
      closeDb().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Falha ao iniciar a API');
  process.exit(1);
});
