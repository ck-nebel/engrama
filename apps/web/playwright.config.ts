/**
 * Testes de ponta a ponta (E2E) no navegador.
 *
 *   npm run build   # na raiz: compila API e front-end
 *   npm run e2e     # sobe a API em modo produção (porta 3399) e roda os testes
 *
 * Usa o banco de testes (E2E_DATABASE_URL ou TEST_DATABASE_URL) e o provedor "demo" (sem IA).
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3399);
const baseURL = `http://localhost:${port}`;
const apiEntry = fileURLToPath(new URL('../api/dist/index.js', import.meta.url));
const webDist = fileURLToPath(new URL('./dist', import.meta.url));

if (!existsSync(apiEntry) || !existsSync(`${webDist}/index.html`)) {
  throw new Error('Compile o projeto antes dos testes E2E: rode "npm run build" na raiz.');
}

// Gerado uma vez no processo principal; os processos de teste herdam o valor.
process.env.E2E_RESEARCHER_EMAIL ??= `pesquisador-${Date.now()}@engrama.test`;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `node "${apiEntry}"`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      // Modo produção de propósito: testa a CSP e o front-end servido pela própria API.
      NODE_ENV: 'production',
      PORT: String(port),
      DATABASE_URL:
        process.env.E2E_DATABASE_URL ?? process.env.TEST_DATABASE_URL ?? 'postgres://engrama:engrama@localhost:5432/engrama_test',
      JWT_SECRET: 'e2e-segredo-apenas-para-testes-automatizados-0123456789',
      COOKIE_SECURE: 'false',
      CLIENT_ORIGIN: baseURL,
      WEB_DIST_DIR: webDist,
      LLM_PROVIDER: 'demo',
      LOG_LEVEL: 'warn',
      REGISTRATION_OPEN: 'true',
      INVITE_CODE: '',
      RESEARCHER_EMAILS: process.env.E2E_RESEARCHER_EMAIL,
    },
  },
});
