import { defineConfig } from 'vitest/config';

const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? 'postgres://engrama:engrama@localhost:5432/engrama_test';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      LLM_PROVIDER: 'demo',
      LOG_LEVEL: 'silent',
      RESEARCHER_EMAILS: 'pesquisador@teste.com',
      REGISTRATION_OPEN: 'true',
      INVITE_CODE: '',
    },
    globalSetup: './tests/global-setup.ts',
    // Os testes de integração compartilham o mesmo banco de testes.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
