import { expect, type Page } from '@playwright/test';

/** Texto de estudo usado nos testes (autoral, ~230 palavras). */
export const MATERIAL_TEXT = `A fotossíntese é o processo pelo qual plantas, algas e algumas bactérias convertem energia luminosa em energia química. Ela acontece principalmente nos cloroplastos, organelas que contêm clorofila, o pigmento verde responsável por absorver a luz nas faixas do azul e do vermelho.

O processo ocorre em duas etapas. Na fase clara, que depende diretamente da luz, a energia absorvida pela clorofila é usada para quebrar moléculas de água. Essa quebra, chamada fotólise, libera oxigênio para a atmosfera e produz as moléculas energéticas ATP e NADPH.

Na fase escura, também conhecida como ciclo de Calvin, a planta utiliza o ATP e o NADPH produzidos anteriormente para fixar o gás carbônico do ar. A enzima rubisco participa dessa fixação, que resulta na produção de glicose. A glicose pode ser usada imediatamente na respiração celular ou armazenada na forma de amido.

Diversos fatores influenciam a taxa de fotossíntese. A intensidade luminosa, a concentração de gás carbônico e a temperatura são os principais. Quando um desses fatores está em falta, ele passa a limitar a velocidade de todo o processo, mesmo que os demais estejam disponíveis em abundância.

A fotossíntese é essencial para a vida na Terra, pois produz o oxigênio que respiramos e forma a base das cadeias alimentares. Além disso, ao retirar gás carbônico da atmosfera, contribui para regular o clima do planeta.`;

/** Falha o teste se o navegador registrar erros de JavaScript ou violações de CSP. */
export function watchConsole(page: Page): () => void {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // 401 no carregamento inicial é esperado (a sessão ainda não existe).
    if (text.includes('401')) return;
    problems.push(`console: ${text}`);
  });
  return () => expect(problems, problems.join('\n')).toEqual([]);
}

export async function register(page: Page, { name, email, password }: { name: string; email: string; password: string }) {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/$/);
}

export async function login(page: Page, email: string, password: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Entra com a conta de pesquisador dos testes, criando-a se ainda não existir. */
export async function loginAsResearcher(page: Page) {
  const email = process.env.E2E_RESEARCHER_EMAIL!;
  const res = await page.request.post('/api/auth/login', { data: { email, password: RESEARCHER_PASSWORD } });
  if (res.status() === 401) {
    await register(page, { name: 'Pesquisadora', email, password: RESEARCHER_PASSWORD });
  } else {
    expect(res.ok()).toBeTruthy();
    await page.goto('/');
  }
}

export const RESEARCHER_PASSWORD = 'senha-de-teste-123';

/** Responde a pergunta exibida: escolhe a 1ª alternativa ou escreve uma resposta curta. */
export async function answerCurrentQuestion(page: Page) {
  const textarea = page.getByRole('textbox', { name: 'Sua resposta' });
  const options = page.getByRole('radiogroup', { name: 'Alternativas' });
  await expect(textarea.or(options)).toBeVisible();
  if (await textarea.isVisible()) {
    await textarea.fill('clorofila');
    await page.getByRole('button', { name: 'Verificar resposta' }).click();
  } else {
    await options.getByRole('radio').first().click();
    await page.getByRole('button', { name: 'Confirmar' }).click();
  }
  await expect(page.getByText('Como foi lembrar?')).toBeVisible();
}
