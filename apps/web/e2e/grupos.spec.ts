import { expect, test, type Browser, type TestInfo } from '@playwright/test';
import { MATERIAL_TEXT, register, watchConsole } from './helpers';

const PASSWORD = 'senha-de-teste-123';

/** Outra pessoa, em outro navegador, com o mesmo dispositivo do projeto (desktop ou celular). */
async function otherPerson(browser: Browser, testInfo: TestInfo) {
  const { baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId } = testInfo.project.use;
  const context = await browser.newContext({
    baseURL,
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    locale,
    timezoneId,
  });
  return { context, page: await context.newPage() };
}

test('grupos de estudo: criar, convidar pelo código, compartilhar e importar um material', async ({
  page,
  browser,
}, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`;
  const assertNoConsoleErrors = watchConsole(page);

  // Ana envia um material e gera as perguntas (modo demonstração)...
  await register(page, { name: 'Ana Organizadora', email: `ana-${stamp}@engrama.test`, password: PASSWORD });
  await page.goto('/materiais/novo');
  await page.getByLabel('Título').fill('Fotossíntese');
  await page.getByLabel('Texto', { exact: true }).fill(MATERIAL_TEXT);
  await page.getByRole('button', { name: 'Salvar e gerar perguntas' }).click();
  await expect(page).toHaveURL(/\/materiais\/[0-9a-f-]{36}$/);
  const originalPath = new URL(page.url()).pathname;
  await expect(page.getByRole('button', { name: 'Estudar', exact: true })).toBeEnabled({ timeout: 30_000 });

  // ... e cria um grupo de estudo.
  await page.goto('/grupos');
  await expect(page.getByRole('heading', { name: 'Grupos de estudo', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Criar grupo', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: 'Criar grupo de estudo' });
  await expect(createDialog.getByText('O que os colegas do grupo veem')).toBeVisible();
  await createDialog.getByLabel('Nome do grupo').fill('Turma de Biologia');
  await createDialog.getByLabel('Meta semanal').selectOption('3');
  await createDialog.getByRole('button', { name: 'Criar grupo' }).click();
  await expect(page).toHaveURL(/\/grupos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Turma de Biologia', level: 1 })).toBeVisible();
  const code = await page.getByLabel('Código de convite').inputValue();
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const groupUrl = page.url();

  // Bruno, em outro navegador, entra com o código (digitado em minúsculas) e vê a Ana entre os membros.
  const bruno = await otherPerson(browser, testInfo);
  const assertNoConsoleErrorsBruno = watchConsole(bruno.page);
  await register(bruno.page, { name: 'Bruno Colega', email: `bruno-${stamp}@engrama.test`, password: PASSWORD });
  await bruno.page.goto('/grupos');
  await bruno.page.getByRole('button', { name: 'Entrar com código' }).click();
  const joinDialog = bruno.page.getByRole('dialog', { name: 'Entrar em um grupo' });
  await joinDialog.getByLabel('Código de convite').fill(code.toLowerCase());
  await joinDialog.getByRole('button', { name: 'Entrar no grupo' }).click();
  await expect(bruno.page).toHaveURL(groupUrl);
  const brunoMembers = bruno.page.getByRole('list', { name: 'Membros do grupo' });
  await expect(brunoMembers).toContainText('Ana Organizadora');
  await expect(brunoMembers).toContainText('Bruno Colega');

  // Ana vê o novo colega e compartilha o material.
  await page.reload();
  await expect(page.getByRole('list', { name: 'Membros do grupo' })).toContainText('Bruno Colega');
  await page.getByRole('button', { name: 'Compartilhar um material' }).click();
  const shareDialog = page.getByRole('dialog', { name: 'Compartilhar um material' });
  await shareDialog
    .getByRole('listitem')
    .filter({ hasText: 'Fotossíntese' })
    .getByRole('button', { name: 'Compartilhar' })
    .click();
  await expect(shareDialog.getByText('Já compartilhado')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shareDialog).toBeHidden();
  await expect(page.getByRole('list', { name: 'Materiais compartilhados' })).toContainText('Fotossíntese');

  // Bruno importa o material (com as perguntas) e abre a cópia nos seus materiais.
  await bruno.page.reload();
  const shared = bruno.page
    .getByRole('list', { name: 'Materiais compartilhados' })
    .getByRole('listitem')
    .filter({ hasText: 'Fotossíntese' });
  await expect(shared).toContainText('Compartilhado por Ana Organizadora');
  await shared.getByRole('button', { name: 'Importar para meus materiais' }).click();
  await expect(bruno.page.getByText(/foi importado com \d+ perguntas?/)).toBeVisible();
  await shared.getByRole('link', { name: 'Já importado · abrir' }).click();
  await expect(bruno.page).toHaveURL(/\/materiais\/[0-9a-f-]{36}$/);
  expect(new URL(bruno.page.url()).pathname).not.toBe(originalPath); // é uma cópia, não o material da Ana
  await expect(bruno.page.getByRole('heading', { name: 'Fotossíntese', level: 1 })).toBeVisible();
  await expect(bruno.page.getByText('Importado de um grupo')).toBeVisible();
  await expect(bruno.page.getByRole('button', { name: 'Estudar', exact: true })).toBeEnabled();

  assertNoConsoleErrors();
  assertNoConsoleErrorsBruno();
  await bruno.context.close();
});
