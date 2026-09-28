import 'reflect-metadata';
import { config } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginService } from '@services/LoginService';

async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('Santa Casa Cruzeiro');
  if (!company) throw new Error('Empresa nao encontrada');

  const page = await browserManager.init();
  await browserManager.navigateTo(config.urls.login);
  if (!(await new LoginService().loginWithRetry(page, company))) throw new Error('Login falhou');

  try {
    const el = page.locator('button:has-text("Aceitar cookies")').first();
    if (await el.isVisible({ timeout: 2000 })) await el.click();
  } catch {
    /* ignore */
  }

  for (let i = 0; i < 20; i++) {
    const lista = await page.evaluate(() => document.getElementById('ListaN1')?.textContent?.trim() || '');
    const menuCount = await page.evaluate(
      () => document.querySelectorAll('button.button_novo_menu').length
    );
    logger.info(`t+${i * 2}s ListaN1 len=${lista.length} menuButtons=${menuCount} preview=${lista.slice(0, 120)}`);
    if (lista.length > 10 && lista !== '[]') break;
    await page.waitForTimeout(2000);
  }
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
