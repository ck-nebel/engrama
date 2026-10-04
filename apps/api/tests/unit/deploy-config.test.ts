/**
 * Configuração para hospedagem gerenciada (ex.: Render + Neon).
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { normalizeDatabaseUrl } from '../../src/lib/database-url.js';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('normalizeDatabaseUrl', () => {
  it('explicita verify-full nas URLs com sslmode=require (comportamento igual, sem aviso)', () => {
    const url = 'postgresql://user:p%40ss@ep-x-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    const out = new URL(normalizeDatabaseUrl(url));
    expect(out.searchParams.get('sslmode')).toBe('verify-full');
    expect(out.searchParams.get('channel_binding')).toBe('require');
    expect(out.password).toBe('p%40ss');
    expect(out.hostname).toBe('ep-x-pooler.us-east-1.aws.neon.tech');
  });

  it('não mexe em URLs sem SSL, já explícitas ou com semântica do libpq', () => {
    const local = 'postgres://engrama:engrama@localhost:5432/engrama';
    expect(normalizeDatabaseUrl(local)).toBe(local);
    const full = 'postgres://u:p@h/db?sslmode=verify-full';
    expect(normalizeDatabaseUrl(full)).toBe(full);
    const libpq = 'postgres://u:p@h/db?uselibpqcompat=true&sslmode=require';
    expect(normalizeDatabaseUrl(libpq)).toBe(libpq);
    expect(normalizeDatabaseUrl('não é uma URL')).toBe('não é uma URL');
  });
});

describe('variáveis de ambiente na hospedagem', () => {
  function loadEnv(extra: Record<string, string>) {
    const code =
      "const { env } = await import('./src/config/env.ts');" +
      'console.log(JSON.stringify({ provider: env.llm.provider, grading: env.llm.grading, origin: env.clientOrigin }));';
    const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
      cwd: apiRoot,
      env: { PATH: process.env.PATH ?? '', NODE_ENV: 'test', LOG_LEVEL: 'silent', ...extra },
      encoding: 'utf8',
    });
    return JSON.parse(out.trim().split('\n').pop()!) as { provider: string; grading: string; origin: string };
  }

  it('trata variáveis deixadas em branco como não definidas', () => {
    const env = loadEnv({ LLM_PROVIDER: '', LLM_GRADING: ' ', LLM_MODEL: '' });
    expect(env.provider).toBe('demo');
    expect(env.grading).toBe('llm');
  });

  it('usa o endereço público do Render quando CLIENT_ORIGIN não é definido', () => {
    expect(loadEnv({ RENDER_EXTERNAL_URL: 'https://engrama.onrender.com' }).origin).toBe('https://engrama.onrender.com');
    expect(loadEnv({ RENDER_EXTERNAL_URL: 'https://engrama.onrender.com', CLIENT_ORIGIN: 'https://meu.dominio' }).origin).toBe(
      'https://meu.dominio',
    );
  });
});
