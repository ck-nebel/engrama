/**
 * Captura as telas da plataforma para a documentação e o Trabalho de Graduação.
 *
 * Pré-requisitos: banco com os dados de demonstração (npm run db:seed) e a
 * plataforma no ar (por exemplo, em modo produção na porta 3333):
 *
 *   npm run build && npm run db:migrate && npm run db:seed
 *   NODE_ENV=production JWT_SECRET=<32+ caracteres> COOKIE_SECURE=false \
 *     CLIENT_ORIGIN=http://localhost:3333 WEB_DIST_DIR=apps/web/dist node apps/api/dist/index.js
 *   node scripts/capturar-telas.mjs [http://localhost:3333] [pasta-de-saida]
 *
 * Se um provedor de IA estiver configurado (LLM_PROVIDER), as perguntas exibidas serão as
 * geradas pelo modelo; no modo "demo", são as da heurística local.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import pg from 'pg';

const BASE = process.argv[2] ?? 'http://localhost:3333';
const OUT = process.argv[3] ?? 'docs/img/tg';
mkdirSync(OUT, { recursive: true });

const DESKTOP = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1.5,
  locale: 'pt-BR',
  timezoneId: 'America/Sao_Paulo',
};
const falhas = [];

async function shot(page, nome, { fullPage = false, altura, acao } = {}) {
  try {
    if (altura) await page.setViewportSize({ width: page.viewportSize().width, height: altura });
    if (acao) await acao();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1300); // animações dos gráficos
    await page.screenshot({ path: `${OUT}/${nome}.png`, fullPage, animations: 'disabled' });
    console.log('ok', nome);
  } catch (e) {
    falhas.push(`${nome}: ${e.message.split('\n')[0]}`);
    console.log('FALHOU', nome, e.message.split('\n')[0]);
  } finally {
    if (altura) await page.setViewportSize(DESKTOP.viewport);
  }
}

async function entrar(page, email, senha) {
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(`${BASE}/`);
}

const browser = await chromium.launch();

// ---------------------------------------------------------------- visitante
{
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/entrar`);
  await shot(page, '01-login');
  await page.goto(`${BASE}/cadastro`);
  await shot(page, '02-cadastro');
  await ctx.close();
}

// ---------------------------------------------------------------- estudante
{
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await entrar(page, 'demo@engrama.app', 'demo1234');
  await shot(page, '03-painel', { altura: 1050 });

  await page.goto(`${BASE}/materiais`);
  await shot(page, '04-materiais');

  await page.goto(`${BASE}/materiais/novo`);
  await page.getByLabel('Título').fill('Redes de computadores: modelo TCP/IP');
  await page
    .getByLabel('Texto', { exact: true })
    .fill(
      'O modelo TCP/IP organiza a comunicação em rede em quatro camadas: acesso à rede, internet, transporte e aplicação. ' +
        'Na camada de internet, o protocolo IP endereça e encaminha os pacotes entre redes diferentes. Na camada de transporte, ' +
        'o TCP oferece entrega confiável e ordenada, com confirmação de recebimento e controle de fluxo, enquanto o UDP envia ' +
        'datagramas sem conexão, com menor latência e sem garantia de entrega. Na camada de aplicação estão protocolos como ' +
        'HTTP, DNS e SMTP, que usam os serviços de transporte para oferecer funcionalidades aos usuários.',
    );
  await shot(page, '05-novo-material', { altura: 900 });

  // material com perguntas
  await page.goto(`${BASE}/materiais`);
  const href = await page.locator('a[href^="/materiais/"]:not([href="/materiais/novo"])').first().getAttribute('href');
  await page.goto(`${BASE}${href}`);
  await page.waitForURL(/\/materiais\/[0-9a-f-]{36}$/);
  const materialUrl = page.url();
  await shot(page, '06-material', { altura: 1100 });
  await shot(page, '07-gerar-perguntas', {
    acao: async () => {
      await page.getByRole('button', { name: /Gerar/ }).first().click();
      await page.getByRole('dialog').waitFor();
    },
    altura: 900,
  });
  await page.keyboard.press('Escape');

  await page.goto(`${BASE}/estudar`);
  await shot(page, '08-estudar');

  // sessão de estudo (prática livre, pois o seed deixa o calendário em dia): pergunta e correção
  await page.goto(`${BASE}/estudar`);
  await page.getByRole('button', { name: 'Praticar', exact: true }).click();
  await page.waitForURL(/\/estudar\/sessao\//);
  const opcoes = page.getByRole('radiogroup', { name: 'Alternativas' });
  const texto = page.getByRole('textbox', { name: 'Sua resposta' });
  await opcoes.or(texto).first().waitFor();
  await shot(page, '09-sessao-pergunta');
  await shot(page, '10-sessao-correcao', {
    acao: async () => {
      // responde corretamente consultando o gabarito no banco (só para a captura)
      const db = new pg.Client({
        connectionString: process.env.DATABASE_URL ?? 'postgres://engrama:engrama@localhost:5432/engrama',
      });
      await db.connect();
      const { rows } = await db.query(
        "select c.question, c.answer, c.type, c.correct_option from cards c join users u on u.id = c.user_id where u.email = 'demo@engrama.app'",
      );
      await db.end();
      const visivel = await page.locator('main, body').first().innerText();
      const card = rows.find((r) => visivel.includes(r.question.slice(0, 60)));
      if (await texto.isVisible()) {
        await texto.fill(card ? card.answer : 'não sei');
        await page.getByRole('button', { name: 'Verificar resposta' }).click();
      } else {
        const radios = opcoes.getByRole('radio');
        const idx = card && card.type === 'true_false' ? (card.answer === 'true' ? 0 : 1) : (card?.correct_option ?? 0);
        await radios.nth(idx).click();
        await page.getByRole('button', { name: 'Confirmar' }).click();
      }
      await page.getByText('Como foi lembrar?').waitFor();
    },
    altura: 1000,
  });

  await page.goto(`${BASE}/calendario`);
  await shot(page, '11-calendario', { altura: 950 });
  await page.goto(`${BASE}/progresso`);
  await shot(page, '12-progresso', { altura: 1300 });

  await page.goto(`${BASE}/grupos`);
  await shot(page, '13-grupos');
  await page.locator('a[href^="/grupos/"]').first().click();
  await page.waitForURL(/\/grupos\/[0-9a-f-]{36}$/);
  await shot(page, '14-grupo-detalhe', { altura: 1450 });

  await page.goto(`${BASE}/configuracoes`);
  await shot(page, '15-configuracoes', { altura: 1000 });
  await page.goto(`${BASE}/questionario`);
  await shot(page, '16-questionario-sus', { altura: 1000 });
  await page.goto(`${BASE}/sobre`);
  await shot(page, '17-como-funciona', { altura: 1000 });

  // modo noturno
  await page.goto(`${BASE}/`);
  await page.getByRole('button', { name: 'Modo noturno' }).first().click();
  await shot(page, '18-painel-noturno', { altura: 1050 });
  await page.getByRole('button', { name: 'Modo noturno' }).first().click();
  await ctx.close();
}

// ---------------------------------------------------------------- celular
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const page = await ctx.newPage();
  await entrar(page, 'demo@engrama.app', 'demo1234');
  await shot(page, '19-celular-painel');
  await page.goto(`${BASE}/grupos`);
  await page.locator('a[href^="/grupos/"]').first().click();
  await page.waitForURL(/\/grupos\/[0-9a-f-]{36}$/);
  await shot(page, '20-celular-grupo');
  await ctx.close();
}

// ---------------------------------------------------------------- pesquisador
{
  const ctx = await browser.newContext(DESKTOP);
  const page = await ctx.newPage();
  await entrar(page, 'pesquisa@engrama.app', 'pesquisa1234');
  await page.goto(`${BASE}/pesquisa`);
  await shot(page, '21-pesquisa-visao-geral', { altura: 1100 });
  await shot(page, '22-pesquisa-participantes', {
    acao: async () => {
      await page.getByRole('tab', { name: 'Participantes' }).click();
      await page.getByRole('table').waitFor();
    },
    altura: 900,
  });
  await shot(page, '23-pesquisa-testes', {
    acao: async () => {
      await page.getByRole('tab', { name: 'Testes de retenção' }).click();
    },
  });
  await shot(page, '24-pesquisa-exportar', {
    acao: async () => {
      await page.getByRole('tab', { name: 'Exportar dados' }).click();
    },
    altura: 900,
  });
  await page.goto(`${BASE}/avaliacao`);
  await shot(page, '25-avaliacao-perguntas', { altura: 1100 });
  await ctx.close();
}

await browser.close();
if (falhas.length) {
  console.log('\nFalhas:\n' + falhas.join('\n'));
  process.exitCode = 1;
}
