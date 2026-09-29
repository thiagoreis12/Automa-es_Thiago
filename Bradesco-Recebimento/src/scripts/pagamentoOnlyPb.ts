import 'reflect-metadata';
import { config, outputDirsEmpresa } from '../config';
import { loadCompanies, getCompanyById } from '@config/companies';
import { logger } from '@utils/logger';
import { sanitizeForFilename } from '@utils/sanitize';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '@pages/LoginPage';
import { FaturamentoPage } from '@pages/FaturamentoPage';
import { LoginService } from '@services/LoginService';
import { apiClient } from '@services/ApiClient';
import { DemonstrativoXmlService } from '@services/DemonstrativoXmlService';

/**
 * Re-roda SO a etapa 4 (Demonstrativo de Pagamento) da Pronto Baby.
 * A etapa 3 (analise de conta, 515/517 XML) ja foi baixada com sucesso numa
 * rodada anterior; a etapa 4 retornou 0 resultados em TODAS as competencias/
 * quinzenas, o que e muito suspeito depois de ~1h30 de sessao continua (as
 * outras empresas, com sessoes bem mais curtas, encontraram operadoras
 * normalmente). Login fresco + vai direto pra etapa 4, sem repetir a etapa 3.
 */
async function main(): Promise<void> {
  loadCompanies();
  const company = getCompanyById('pb');
  if (!company) throw new Error('Empresa pb nao encontrada em companies.local.json');

  const page = await browserManager.init();
  await browserManager.navigateTo(config.urls.login);
  await page.waitForLoadState('domcontentloaded');
  logger.info(`Pagina carregada: ${await new LoginPage(page).getTitle()}`);

  const loginService = new LoginService();
  const loggedIn = await loginService.loginWithRetry(page, company);
  if (!loggedIn) throw new Error('Login falhou');

  const context = browserManager.getContext();
  if (!context) throw new Error('Context nao disponivel');

  const faturamentoPage = new FaturamentoPage(page);
  await faturamentoPage.navigateToAnaliseConta();
  await apiClient.updateCookiesFromContext(context);

  const nomeEmpresa = sanitizeForFilename(company.name);

  const dirs = outputDirsEmpresa(company.name);
  const cdReferencias = ['0000041955', '0000088811']; // confirmados nos logs anteriores

  const dpService = new DemonstrativoXmlService(apiClient, dirs.pagamento, dirs.flat);
  let totalDp = 0;
  for (const cdRef of cdReferencias) {
    const res = await dpService.baixarTudo(cdRef, company.cnpj, nomeEmpresa);
    totalDp += res.reduce((acc, r) => acc + r.arquivos.length, 0);
  }
  logger.info('─'.repeat(50));
  logger.info(`${company.name}: ${totalDp} XML de demonstrativo de pagamento (rodada de recuperacao)`);
}

main()
  .catch((e) => logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`))
  .finally(async () => {
    await browserManager.close();
  });
