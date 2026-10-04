import { expect, test } from '@playwright/test';
import { answerCurrentQuestion, MATERIAL_TEXT, register, watchConsole } from './helpers';

test('estudante: cadastro → material → geração → sessão de estudo → progresso', async ({ page }, testInfo) => {
  const assertNoConsoleErrors = watchConsole(page);
  const email = `estudante-${testInfo.project.name}-${Date.now()}@engrama.test`;
  await register(page, { name: 'Participante de Teste', email, password: 'senha-de-teste-123' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Participante');

  // Envia o material e pede a geração das perguntas.
  await page.goto('/materiais/novo');
  await page.getByLabel('Título').fill('Fotossíntese');
  await page.getByLabel('Texto', { exact: true }).fill(MATERIAL_TEXT);
  await page.getByRole('button', { name: 'Salvar e gerar perguntas' }).click();
  await expect(page).toHaveURL(/\/materiais\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Fotossíntese' })).toBeVisible();

  // O botão "Estudar" é liberado quando há perguntas ativas (a página acompanha a geração).
  const study = page.getByRole('button', { name: 'Estudar', exact: true });
  await expect(study).toBeEnabled({ timeout: 30_000 });
  await study.click();
  await expect(page).toHaveURL(/\/estudar\/sessao\//);

  // Responde três perguntas e avalia a lembrança na escala do SM-2.
  for (let i = 0; i < 3; i++) {
    await answerCurrentQuestion(page);
    await page.getByRole('button', { name: /^5 —/ }).click();
    await expect(page.getByText('Como foi lembrar?')).toBeHidden();
  }

  await page.getByRole('button', { name: 'Sair da sessão' }).click();
  await page.getByRole('button', { name: 'Encerrar e ver resumo' }).click();
  await expect(page.getByRole('heading', { name: 'Sessão concluída!' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Respondidas' })).toContainText('3');

  // As revisões aparecem no progresso e as próximas ficam agendadas no calendário.
  await page.getByRole('link', { name: 'Ver meu progresso' }).click();
  await expect(page).toHaveURL(/\/progresso$/);
  await expect(page.getByRole('heading', { name: 'Progresso', level: 1 })).toBeVisible();

  await page.goto('/calendario');
  await expect(page.getByRole('heading', { name: 'Calendário de revisões', level: 1 })).toBeVisible();

  assertNoConsoleErrors();
});
