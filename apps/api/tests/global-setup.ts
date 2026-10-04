/**
 * Prepara o banco de testes: aplica as migrações uma vez antes da suíte.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://engrama:engrama@localhost:5432/engrama_test';
  const pool = new pg.Pool({ connectionString: url });
  try {
    const db = drizzle({ client: pool });
    const here = path.dirname(fileURLToPath(import.meta.url));
    await migrate(db, { migrationsFolder: path.resolve(here, '../drizzle') });
  } finally {
    await pool.end();
  }
}
