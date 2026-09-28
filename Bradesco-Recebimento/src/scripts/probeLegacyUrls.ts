import 'reflect-metadata';
import { config } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '@pages/LoginPage';
import { LoginService } from '@services/LoginService';

async function dismissOverlays(page: import('playwright').Page): Promise<void> {
  for (const sel of [
    'button:has-text("Aceitar cookies")',
    'button:has-text("Fechar")',
    '.bs-modal__close-btn',
    'button:has-text("×")',
  ]) {
    try {
      const el = page.locator(sel).first();
      if (await el.isVisible({ timeout: 1000 })) await el.click();
    } catch {
      /* ignore */
    }
  }
}

async function inspect(page: import('playwright').Page, label: string): Promise<void> {
  const cortina = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button[class*="cortina"]')).map((b) => ({
      class: b.className,
      text: (b.textContent || '').trim(),
    }))
  );
  const html = await page.content();
  const hasModule =
    html.includes('linha_novo_menu') ||
    html.includes('iniciarListarProtocolos') ||
    html.includes('cdReferencia');
  logger.info(`${label} url=${page.url()} cortina=${JSON.stringify(cortina)} moduleHints=${hasModule}`);
}

async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('Santa Casa Cruzeiro');
  if (!company) throw new Error('Empresa nao encontrada');

  const page = await browserManager.init();
  await browserManager.navigateTo(config.urls.login);
  await page.waitForLoadState('domcontentloaded');
  if (!(await new LoginService().loginWithRetry(page, company))) throw new Error('Login falhou');

  await page.waitForTimeout(2000);
  await dismissOverlays(page);
  await inspect(page, 'novaHome');

  const urls = [
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/homeSaudeReferenciado.do',
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/homeReferenciado.do',
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/portalReferenciado.do',
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/filtro.do',
    'https://wwws.bradescosaude.com.br/PCBS-DemonstrativosTiss/iniciarListarProtocolos.do',
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/iniciarListarProtocolos.do',
  ];

  for (const url of urls) {
    logger.info(`Navegando: ${url}`);
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await dismissOverlays(page);
      await inspect(page, url.split('/').pop() || url);
      await browserManager.screenshot(`probe-url-${(url.split('/').pop() || 'x').replace(/[^a-z0-9.-]/gi, '_')}.png`);
    } catch (e) {
      logger.error(`${url}: ${e instanceof Error ? e.message : e}`);
    }
  }
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
