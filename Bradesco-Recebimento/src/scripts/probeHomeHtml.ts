import 'reflect-metadata';
import { config } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginService } from '@services/LoginService';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('Santa Casa Cruzeiro');
  if (!company) throw new Error('Empresa nao encontrada');

  const page = await browserManager.init();
  await browserManager.navigateTo(config.urls.login);
  if (!(await new LoginService().loginWithRetry(page, company))) throw new Error('Login falhou');

  for (const sel of ['button:has-text("Aceitar cookies")', 'button:has-text("Fechar")']) {
    try {
      const el = page.locator(sel).first();
      if (await el.isVisible({ timeout: 1000 })) await el.click();
    } catch {
      /* ignore */
    }
  }

  const html = await page.content();
  const logsDir = join(config.rootDir, 'logs');
  mkdirSync(logsDir, { recursive: true });
  const out = join(logsDir, 'novaHome-snippet.html');
  writeFileSync(out, html, 'utf-8');
  logger.info(`HTML salvo: ${out} (${html.length} chars)`);

  const hits = await page.evaluate(() => {
    const patterns = ['faturamento', 'analise', 'análise', 'cortina', 'demonstrativ', 'protocolo', 'submeter', 'postHandler'];
    const found: string[] = [];
    const htmlLower = document.documentElement.innerHTML.toLowerCase();
    for (const p of patterns) {
      let idx = 0;
      let count = 0;
      while ((idx = htmlLower.indexOf(p, idx)) !== -1 && count < 5) {
        found.push(document.documentElement.innerHTML.slice(Math.max(0, idx - 60), idx + 120).replace(/\s+/g, ' '));
        idx += p.length;
        count++;
      }
    }
    return found;
  });

  logger.info(`Trechos:\n${hits.map((h, i) => `${i + 1}. ${h}`).join('\n')}`);
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
