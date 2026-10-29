import { browserManager } from '@browser/BrowserManager.js';
import { config, isDevelopment } from '@config/index.js';
import {
  getConfiguredCompanies,
  getCompanyById,
  loadCompanies,
  type Company,
} from '@config/companies.js';
import { LoginPage } from '@pages/LoginPage.js';
import { DemonstrativosRetornoPage } from '@pages/DemonstrativosRetornoPage.js';
import { logger, logHeader, logSection, logSuccess, logEtapa } from '@utils/logger.js';
import { getCompanyArg } from '@utils/cli.js';

class UnimedNacionalSawBot {
  async run(): Promise<void> {
    logHeader('UNIMED NACIONAL SAW — DEMONSTRATIVOS');
    logger.info(`Ambiente: ${config.env}`);
    logger.info(`Headless: ${config.browser.headless}`);

    try {
      loadCompanies();
      const companies = this.getCompaniesToProcess();

      if (companies.length === 0) {
        logger.error('Nenhuma empresa para processar');
        process.exitCode = 1;
        return;
      }

      for (const company of companies) {
        await this.processCompany(company);
      }

      logSuccess('Processamento concluido!');
    } catch (error) {
      logger.error(`Erro fatal: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot('error-fatal');
      process.exitCode = 1;
    } finally {
      if (!isDevelopment()) {
        await browserManager.close();
      } else {
        logger.info('Modo desenvolvimento: navegador mantido aberto');
      }
    }
  }

  private getCompaniesToProcess(): Company[] {
    const companyArg = getCompanyArg();

    if (companyArg) {
      if (companyArg === 'all') return getConfiguredCompanies();
      const company = getCompanyById(companyArg);
      if (company?.login && company.password) return [company];
      logger.error(`Empresa nao encontrada: ${companyArg}`);
      return [];
    }

    return getConfiguredCompanies();
  }

  private async processCompany(company: Company): Promise<void> {
    const TOTAL = 4;
    logSection(`Processando: ${company.name}`);

    try {
      const page = await browserManager.init();

      logEtapa(1, TOTAL, `Login no SAW — ${company.name}`);
      await page.goto(config.urls.login, { waitUntil: 'domcontentloaded', timeout: 90000 });

      const loginPage = new LoginPage(page);
      const ok = await loginPage.performLogin(company.login, company.password);
      if (!ok) {
        logger.error(`Falha no login: ${company.name}`);
        await browserManager.screenshot(`login-failed-${company.id}`);
        process.exitCode = 1;
        return;
      }

      logEtapa(2, TOTAL, 'Fechando avisos pos-login');
      await loginPage.dismissPostLoginDialogs();
      await browserManager.screenshot(`pos-login-${company.id}`);

      logEtapa(3, TOTAL, 'Abrindo Demonstrativos de Retorno');
      const demoPage = new DemonstrativosRetornoPage(page);
      // URL direta e mais estavel no headless (menu TISS depende de hover)
      await demoPage.navigateDirect(config.urls.demonstrativos);
      await demoPage.prepararLista();
      await browserManager.screenshot(`lista-${company.id}`);

      logEtapa(4, TOTAL, 'Baixando XMLs (pagamento + analise)');
      const result = await demoPage.baixarTodos(company.name);
      logger.info(
        `${company.name}: ${result.baixados} XML(s) baixado(s), ${result.falhas} falha(s)`
      );
      for (const arq of result.arquivos) {
        logger.info(`  - ${arq}`);
      }
      if (result.falhas > 0) {
        process.exitCode = 1;
      }
    } catch (error) {
      logger.error(
        `Erro ao processar ${company.name}: ${error instanceof Error ? error.message : error}`
      );
      await browserManager.screenshot(`error-${company.id}`);
      process.exitCode = 1;
    } finally {
      await browserManager.close();
    }
  }
}

process.on('SIGINT', async () => {
  await browserManager.close();
  process.exit(0);
});

const bot = new UnimedNacionalSawBot();
bot.run().catch((error) => {
  logger.error(`Erro nao tratado: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
