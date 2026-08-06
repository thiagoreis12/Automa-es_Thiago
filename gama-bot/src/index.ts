import { BrowserManager } from '@browser/BrowserManager.js';
import { loadCompanies, type Company } from '@config/companies.js';
import { LoginService } from '@services/LoginService.js';
import { DownloadService } from '@services/DownloadService.js';
import { buildMonthRange } from '@config/dates.js';
import { getCompanyArg } from '@utils/cli.js';
import { promptCompanySelection } from '@utils/menu.js';
import { logger } from '@utils/logger.js';
import { env } from '@config/index.js';

class GamaBot {
  private readonly browserManager = BrowserManager.getInstance();

  async runForCompany(company: Company): Promise<void> {
    const { context, page } = await this.browserManager.newSession();

    try {
      await new LoginService(page).login(company);

      const meses = buildMonthRange();
      logger.info(
        `[${company.id}] Baixando demonstrativos de ${meses[0].label} ate ${meses[meses.length - 1].label}`
      );

      const resultado = await new DownloadService(page, company).baixarTudo(meses);

      for (const [tipo, arquivos] of Object.entries(resultado)) {
        logger.info(`[${company.id}] ${tipo}: ${arquivos.length} arquivo(s) baixado(s)`);
      }
    } catch (error) {
      logger.error(`[${company.id}] Erro no fluxo: ${(error as Error).message}`);
      throw error;
    } finally {
      await this.browserManager.closeContext(context);
    }
  }

  async run(companyId: string): Promise<void> {
    const companies = loadCompanies();

    const targets = companyId === 'all' ? companies : companies.filter((c) => c.id === companyId);

    if (targets.length === 0) {
      throw new Error(`Empresa "${companyId}" nao encontrada em companies.local.json`);
    }

    for (const company of targets) {
      try {
        await this.runForCompany(company);
      } catch (error) {
        logger.error(`Falha ao processar ${company.id}, seguindo para a proxima empresa (se houver)`);
      }
    }

    await this.browserManager.closeAll();
  }
}

async function main() {
  const bot = new GamaBot();
  const companies = loadCompanies();

  let companyId = getCompanyArg();

  if (!companyId) {
    if (env.isProduction) {
      companyId = 'all';
    } else {
      companyId = await promptCompanySelection(companies);
    }
  }

  await bot.run(companyId);
}

main().catch((error) => {
  logger.error(`Erro fatal: ${(error as Error).message}`);
  process.exit(1);
});
