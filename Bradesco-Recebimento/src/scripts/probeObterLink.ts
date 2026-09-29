import 'reflect-metadata';
import { config } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginService } from '@services/LoginService';
import { ProtocoloApiService } from '@services/ProtocoloApiService';

const INICIAR =
  '/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/iniciarListarProtocolos.do';

async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('Santa Casa Cruzeiro');
  if (!company) throw new Error('Empresa nao encontrada');

  const page = await browserManager.init();
  const context = browserManager.getContext();
  if (!context) throw new Error('Sem context');

  await browserManager.navigateTo(config.urls.login);
  if (!(await new LoginService().loginWithRetry(page, company))) throw new Error('Login falhou');

  try {
    const el = page.locator('button:has-text("Aceitar cookies")').first();
    if (await el.isVisible({ timeout: 2000 })) await el.click();
  } catch {
    /* ignore */
  }

  const obterLinkType = await page.evaluate(() => typeof (window as any).obterLink);
  logger.info(`typeof obterLink = ${obterLinkType}`);

  if (obterLinkType === 'function') {
    for (const id of [1, 2, 3, 4, 5, 10, 20, 30, 40, 50]) {
      try {
        await page.evaluate(
          ([linkId]) => (window as any).obterLink(linkId, 'Analise de Conta Medica', 1),
          [id]
        );
        await page.waitForTimeout(1500);
        logger.info(`obterLink(${id}) -> url=${page.url()}`);
        if (page.url().includes('DemonstrativosTiss') || page.url().includes('postHandler')) break;
      } catch (e) {
        logger.warn(`obterLink(${id}) falhou: ${e}`);
      }
    }
  }

  const resp = await context.request.get(`https://wwws.bradescosaude.com.br${INICIAR}`, {
    headers: { Referer: page.url() },
  });
  logger.info(`context.request iniciar status=${resp.status()} url=${resp.url()}`);
  const html = await resp.text();
  logger.info(`cdReferencia no html: ${html.includes('cdReferencia')} len=${html.length}`);

  const { apiClient } = await import('../services/ApiClient.js');
  await apiClient.updateCookiesFromContext(context);
  const refs = await new ProtocoloApiService(apiClient).capturarCdReferencias();
  logger.info(`cdReferencias: ${refs.join(', ') || '(vazio)'}`);
}

main()
  .catch((e) => logger.error(String(e)))
  .finally(async () => browserManager.close());
