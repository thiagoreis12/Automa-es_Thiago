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
  const requests: string[] = [];
  page.on('request', (req) => {
    const u = req.url();
    if (/menu|fatur|cortina|demonstr|protocolo|postHandler|novo/i.test(u)) {
      requests.push(`${req.method()} ${u}`);
    }
  });

  await browserManager.navigateTo(config.urls.login);
  if (!(await new LoginService().loginWithRetry(page, company))) throw new Error('Login falhou');

  try {
    const el = page.locator('button:has-text("Aceitar cookies")').first();
    if (await el.isVisible({ timeout: 2000 })) await el.click();
  } catch {
    /* ignore */
  }

  await page.waitForTimeout(5000);

  const fnSource = await page.evaluate(() => {
    const fn = (window as any).montarNovoMenu;
    return typeof fn === 'function' ? fn.toString().slice(0, 4000) : 'missing';
  });
  logger.info(`montarNovoMenu source:\n${fnSource}`);

  logger.info(`Requests capturadas (${requests.length}):\n${requests.join('\n')}`);
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
