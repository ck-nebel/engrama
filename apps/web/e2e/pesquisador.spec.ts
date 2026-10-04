import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { loginAsResearcher, register, watchConsole } from './helpers';

test('pesquisador: painel de pesquisa e exportação pseudonimizada', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'O painel do pesquisador é testado só no desktop.');
  const assertNoConsoleErrors = watchConsole(page);
  await loginAsResearcher(page);

  await page.goto('/pesquisa');
  await expect(page.getByRole('heading', { name: 'Painel da pesquisa', level: 1 })).toBeVisible();

  await page.getByRole('tab', { name: 'Participantes' }).click();
  await expect(page.getByRole('table')).toBeVisible();

  await page.getByRole('tab', { name: 'Exportar dados' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Baixar Participantes (CSV)' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^engrama-participantes-.*\.csv$/);
  const csv = await readFile((await download.path())!, 'utf8');
  const header = csv.replace(/^﻿/, '').split(/\r?\n/)[0]!;
  expect(header.split(',')[0]).toBe('participante');
  // Pseudonimização: nenhuma coluna de nome ou e-mail.
  expect(header).not.toMatch(/email|nome|name/i);

  assertNoConsoleErrors();
});

test('rotas protegidas: estudante não acessa o painel de pesquisa', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Basta um navegador.');
  await register(page, {
    name: 'Outro Estudante',
    email: `estudante2-${Date.now()}@engrama.test`,
    password: 'senha-de-teste-123',
  });
  const res = await page.request.get('/api/research/overview');
  expect(res.status()).toBe(403);
  await page.goto('/pesquisa');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Painel da pesquisa' })).toHaveCount(0);
});

test('grupo de controle: o pesquisador define o grupo e a interface do participante se adapta', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Basta um navegador.');
  const name = `Participante Controle ${Date.now()}`;

  // Participante em um navegador separado
  const participantContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL, locale: 'pt-BR' });
  const participant = await participantContext.newPage();
  await register(participant, { name, email: `controle-${Date.now()}@engrama.test`, password: 'senha-de-teste-123' });
  await expect(participant.getByRole('link', { name: 'Estudar', exact: true })).toBeVisible();

  // Pesquisador coloca o participante no grupo de controle
  const assertNoConsoleErrors = watchConsole(page);
  await loginAsResearcher(page);
  await page.goto('/pesquisa');
  await page.getByRole('tab', { name: 'Participantes' }).click();
  await page.getByPlaceholder('Buscar por nome, e-mail ou código').fill(name);
  await page.getByLabel(`Grupo de ${name}`).selectOption('control');
  await expect(page.getByText('Participante atualizado.')).toBeVisible();
  assertNoConsoleErrors();

  // O participante passa a ver só o que a pesquisa pede
  await participant.reload();
  await expect(participant.getByRole('heading', { name: 'Você está no grupo de controle' })).toBeVisible();
  await expect(participant.getByRole('link', { name: 'Estudar', exact: true })).toHaveCount(0);
  await participant.goto('/estudar');
  await expect(participant.getByText('Área indisponível para o grupo de controle')).toBeVisible();
  expect((await participant.request.post('/api/study/sessions', { data: {} })).status()).toBe(403);
  await participantContext.close();
});
