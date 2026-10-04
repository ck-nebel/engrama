/**
 * Aplica as migrações SQL geradas pelo drizzle-kit (pasta ./drizzle).
 * Pode ser executado diretamente (`npm run db:migrate`) ou importado.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closeDb, db } from './client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Funciona tanto em src/db (tsx) quanto em dist/db (build).
export const migrationsFolder = path.resolve(here, '../../drizzle');

export async function runMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  runMigrations()
    .then(async () => {
      // eslint-disable-next-line no-console
      console.log('Migrações aplicadas com sucesso.');
      await closeDb();
    })
    .catch(async (err) => {
      // eslint-disable-next-line no-console
      console.error('Falha ao aplicar migrações:', err);
      await closeDb();
      process.exit(1);
    });
}
