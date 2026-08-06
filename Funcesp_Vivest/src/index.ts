import { browserManager } from '@browser/BrowserManager.js';
import { config, isDevelopment } from '@config/index.js';
import {
  getConfiguredCompanies,
  getCompanyById,
  loadCompanies,
  type Company,
} from '@config/companies.js';
import { getMonthlyCompetencias } from '@config/dates.js';
import { LoginPage } from '@pages/LoginPage.js';
import { DemonstrativoPagamentoPage } from '@pages/DemonstrativoPagamentoPage.js';
import { logger, logHeader, logSection, logSuccess, logEtapa } from '@utils/logger.js';
import { getCompanyArg, isInteractive } from '@utils/cli.js';
import { showCompanyMenu } from '@utils/menu.js';

class FuncespVivestBot {
  async run(): Promise<void> {
    logHeader('FUNCESP / VIVEST BOT');
    logger.info(`Ambiente: ${config.env}`);

    try {
      loadCompanies();
      const companies = await this.getCompaniesToProcess();

      if (companies.length === 0) {
        logger.error('Nenhuma empresa para processar');
        return;
      }

      for (const company of companies) {
        await this.processCompany(company);
      }

      logSuccess('Processamento concluido!');
    } catch (error) {
      logger.error(`Erro fatal: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot('error-fatal');
    } finally {
      if (!isDevelopment()) {
        await browserManager.close();
      } else {
        logger.info('Modo desenvolvimento: navegador mantido aberto');
      }
    }
  }

  private async getCompaniesToProcess(): Promise<Company[]> {
    const companyArg = getCompanyArg();

    if (companyArg) {
      if (companyArg === 'all') return getConfiguredCompanies();
      const company = getCompanyById(companyArg);
      if (company?.login && company.password) return [company];
      logger.error(`Empresa nao encontrada: ${companyArg}`);
      return [];
    }

    if (isDevelopment() && isInteractive()) {
      return showCompanyMenu();
    }

    return getConfiguredCompanies();
  }

  private async processCompany(company: Company): Promise<void> {
    const TOTAL_ETAPAS = 3;
    logSection(`Processando: ${company.name}`);

    try {
      const page = await browserManager.init();

      logEtapa(1, TOTAL_ETAPAS, `Login no portal — ${company.name}`);
      await page.goto(config.urls.login, { waitUntil: 'domcontentloaded', timeout: 90000 });

      const loginPage = new LoginPage(page);
      const loggedIn = await loginPage.performLogin(company.login, company.password);
      if (!loggedIn) {
        logger.error(`Falha no login: ${company.name}`);
        await browserManager.screenshot(`login-failed-${company.id}`);
        return;
      }

      logEtapa(2, TOTAL_ETAPAS, `Navegando ate Demonstrativo de Pagamento — ${company.name}`);
      const demoPage = new DemonstrativoPagamentoPage(page);
      await demoPage.navigateFromHome();
      await browserManager.screenshot(`demonstrativo-${company.id}`);

      logEtapa(3, TOTAL_ETAPAS, `Baixando XMLs de pagamento — ${company.name}`);
      const competencias = getMonthlyCompetencias();
      logger.info(`Competencias: ${competencias.map((c) => c.label).join(', ')}`);

      let baixados = 0;
      for (const comp of competencias) {
        try {
          const ok = await demoPage.processCompetencia(company.name, comp);
          if (ok) baixados++;
        } catch (error) {
          logger.error(
            `Erro na competencia ${comp.label}: ${error instanceof Error ? error.message : error}`
          );
          await browserManager.screenshot(`erro-${company.id}-${comp.label.replace('/', '-')}`);
        }
      }

      logger.info(`${company.name}: ${baixados} XML(s) de pagamento baixados`);
    } catch (error) {
      logger.error(`Erro ao processar ${company.name}: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot(`error-${company.id}`);
    } finally {
      await browserManager.close();
    }
  }
}

process.on('SIGINT', async () => {
  await browserManager.close();
  process.exit(0);
});

const bot = new FuncespVivestBot();
bot.run().catch((error) => {
  logger.error(`Erro nao tratado: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
