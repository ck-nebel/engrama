import fs from 'node:fs';
import { defineConfig } from 'drizzle-kit';

for (const file of ['.env', '../../.env']) {
  if (fs.existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://engrama:engrama@localhost:5432/engrama',
  },
  strict: true,
  verbose: true,
});
