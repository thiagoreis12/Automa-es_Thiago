import 'reflect-metadata';
import { config } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginService } from '@services/LoginService';

async function dismissOverlays(page: import('playwright').Page): Promise<void> {
  for (const sel of [
    'button:has-text("Aceitar cookies")',
    'button:has-text("Fechar")',
    '.bs-modal__close-btn',
    '.b-fechar-alerta',
  ]) {
    try {
      const el = page.locator(sel).first();
      if (await el.isVisible({ timeout: 1500 })) {
        await el.click();
        logger.info(`Fechou overlay: ${sel}`);
        await page.waitForTimeout(500);
      }
    } catch {
      /* ignore */
    }
  }
}

async function readMenu(page: import('playwright').Page): Promise<string> {
  return page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('ul.novo_menu button, ul.novo_menu li, button[class*="cortina"]')).map(
      (el) => ({
        tag: el.tagName,
        class: (el as HTMLElement).className,
        text: (el.textContent || '').trim().slice(0, 80),
      })
    );
    return JSON.stringify({ count: items.length, items });
  });
}

async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('Santa Casa Cruzeiro');
  if (!company) throw new Error('Empresa nao encontrada');

  const page = await browserManager.init();
  await browserManager.navigateTo(config.urls.login);
  if (!(await new LoginService().loginWithRetry(page, company))) throw new Error('Login falhou');

  await page.waitForTimeout(2000);
  await dismissOverlays(page);

  const hasFn = await page.evaluate(() => typeof (window as any).montarNovoMenu === 'function');
  logger.info(`montarNovoMenu disponivel: ${hasFn}`);
  if (hasFn) {
    await page.evaluate(() => (window as any).montarNovoMenu());
    logger.info('montarNovoMenu() chamado manualmente');
  }

  for (let i = 0; i < 30; i++) {
    const menu = await readMenu(page);
    logger.info(`t+${i * 2}s menu=${menu}`);
    if (menu.includes('cortina') || menu.includes('"count":') && !menu.includes('"count":0')) {
      const parsed = JSON.parse(menu) as { count: number };
      if (parsed.count > 0) break;
    }
    await page.waitForTimeout(2000);
  }

  await browserManager.screenshot('probe-menu-loaded.png');
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
