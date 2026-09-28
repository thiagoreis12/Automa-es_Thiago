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
import { ProtocoloApiService } from '@services/ProtocoloApiService';
import { DemonstrativoXmlService } from '@services/DemonstrativoXmlService';

/**
 * Re-roda SO a etapa 4 (Demonstrativo de Pagamento) de uma empresa, com login
 * fresco. Uso: npx tsx src/scripts/pagamentoOnly.ts <id-da-empresa>
 * (mesmo padrao usado para recuperar a Pronto Baby: sessao longa demais faz o
 * portal falhar so nessa etapa — login novo + pular a analise, que ja esta ok).
 */
async function main(): Promise<void> {
  const companyId = process.argv[2];
  if (!companyId) throw new Error('Uso: pagamentoOnly.ts <id-da-empresa>');

  loadCompanies();
  const company = getCompanyById(companyId);
  if (!company) throw new Error(`Empresa ${companyId} nao encontrada em companies.local.json`);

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

  // Recaptura os cdReferencia (evita depender de valores hardcoded/desatualizados)
  const protocoloApiService = new ProtocoloApiService(apiClient);
  const cdReferencias = await protocoloApiService.capturarCdReferencias();
  if (cdReferencias.length === 0) throw new Error('Nenhum cdReferencia capturado');
  logger.info(`cdReferencia capturados: ${cdReferencias.join(', ')}`);

  const nomeEmpresa = sanitizeForFilename(company.name);

  const dirs = outputDirsEmpresa(company.name);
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
