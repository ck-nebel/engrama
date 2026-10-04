import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../config/env.js';
import { normalizeDatabaseUrl } from '../lib/database-url.js';
import * as schema from './schema.js';

export const pool = new pg.Pool({
  connectionString: normalizeDatabaseUrl(env.databaseUrl),
  max: env.isTest ? 5 : 10,
  // Conexões ociosas são fechadas depressa: bancos que hibernam (ex.: Neon) podem hibernar.
  idleTimeoutMillis: 10_000,
});

export const db = drizzle({ client: pool, schema });

export type Db = typeof db;
/** Tipo aceito tanto por `db` quanto por uma transação. */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

export async function closeDb(): Promise<void> {
  await pool.end();
}
