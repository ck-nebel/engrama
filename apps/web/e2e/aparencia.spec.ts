import { expect, test } from '@playwright/test';
import { register } from './helpers';

test('modo noturno: botão no topo, preferência salva e aparência em Configurações', async ({ page }, testInfo) => {
  const html = page.locator('html');
  const barColor = page.locator('meta[name="theme-color"]');

  // Na tela de entrada, o botão da lua liga o modo noturno
  await page.goto('/entrar');
  await expect(html).not.toHaveClass(/dark/);
  const toggle = page.getByRole('button', { name: 'Modo noturno' });
  await toggle.click();
  await expect(html).toHaveClass(/dark/);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(barColor).toHaveAttribute('content', '#15152a');

  // A preferência vale nas outras telas e continua depois de recarregar
  await register(page, {
    name: 'Coruja Noturna',
    email: `noturno-${testInfo.project.name}-${Date.now()}@engrama.test`,
    password: 'senha-de-teste-123',
  });
  await expect(html).toHaveClass(/dark/);
  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: 'Modo noturno' })).toHaveAttribute('aria-pressed', 'true');

  // Em Configurações, "Automático" segue o sistema (claro, neste navegador de teste)
  await page.goto('/configuracoes');
  await page.getByText('Automático', { exact: true }).click();
  await expect(html).not.toHaveClass(/dark/);
  await expect(barColor).toHaveAttribute('content', '#ffffff');
  await expect(page.getByRole('radio', { name: /Automático/ })).toBeChecked();
});
