import 'reflect-metadata';
import { config } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '@pages/LoginPage';
import { LoginService } from '@services/LoginService';
import { apiClient } from '@services/ApiClient';
import { ProtocoloApiService } from '@services/ProtocoloApiService';

async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('Santa Casa Cruzeiro');
  if (!company) throw new Error('Empresa nao encontrada');

  const page = await browserManager.init();
  await browserManager.navigateTo(config.urls.login);
  await page.waitForLoadState('domcontentloaded');

  const loginService = new LoginService();
  const loggedIn = await loginService.loginWithRetry(page, company);
  if (!loggedIn) throw new Error('Login falhou');

  const context = browserManager.getContext();
  if (!context) throw new Error('Sem context');

  await apiClient.updateCookiesFromContext(context);

  const protocoloApiService = new ProtocoloApiService(apiClient);
  const refs = await protocoloApiService.capturarCdReferencias();
  logger.info(`cdReferencias via ApiClient GET: ${refs.join(', ') || '(vazio)'}`);

  const links = await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href]'))
      .map((a) => (a as HTMLAnchorElement).href)
      .filter((h) => /PCBS|fatur|demonstr|protocolo|referenc/i.test(h))
  );
  logger.info(`Links relevantes na home:\n${links.join('\n') || '(nenhum)'}`);

  const legacyUrls = [
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/homeSaudeReferenciado.do',
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/homeReferenciado.do',
    'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/portalReferenciado.do',
  ];
  for (const url of legacyUrls) {
    logger.info(`Testando legacy: ${url}`);
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      const cortina = await page.evaluate(() =>
        Array.from(document.querySelectorAll('button[class*="cortina"]')).map((b) => ({
          class: b.className,
          text: (b.textContent || '').trim(),
        }))
      );
      logger.info(`Status ${resp?.status()} cortina=${JSON.stringify(cortina)} url=${page.url()}`);
    } catch (e) {
      logger.error(String(e));
    }
  }
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
