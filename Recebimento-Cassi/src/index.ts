import 'dotenv/config';

import { browserManager } from '@browser/BrowserManager.js';
import { config, isDevelopment } from '@config/index.js';
import { getConfiguredCompanies, getCompanyById, type Company, loadCompanies } from '@config/companies.js';
import { DashboardPage } from '@pages/DashboardPage.js';
import { LoginService } from '@services/LoginService.js';
import { demonstrativoService } from '@services/DemonstrativoService.js';
import { demonstrativoPagamentoService } from '@services/DemonstrativoPagamentoService.js';
import { xmlParser, type ExcelRow } from '@services/XmlParser.js';
import { excelExporter } from '@services/ExcelExporter.js';
import { logger, logHeader, logSection, logSuccess, logEtapa } from '@utils/logger.js';
import { getCompanyArg, isInteractive } from '@utils/cli.js';
import { showCompanyMenu } from '@utils/menu.js';
import { getMonthlySearchRanges } from '@config/dates.js';

class CassiBot {
  private loginService: LoginService | null = null;

  async run(): Promise<void> {
    logHeader('CASSI BOT');
    logger.info(`Ambiente: ${config.env}`);

    try {
      // Carrega credenciais do arquivo local (companies.local.json)
      loadCompanies();

      const companies = await this.getCompaniesToProcess();

      if (companies.length === 0) {
        logger.error('Nenhuma empresa para processar');
        return;
      }

      for (let i = 0; i < companies.length; i++) {
        // Delay de 10 segundos entre empresas para dar tempo ao servidor recuperar
        if (i > 0) {
          logger.info('Aguardando 10s antes de processar proxima empresa...');
          await new Promise(resolve => setTimeout(resolve, 10000));
        }

        await this.processCompany(companies[i]);
      }

      console.log(''); // Linha em branco
      logSuccess('Processamento concluido!');
    } catch (error) {
      logger.error(`Erro fatal: ${error}`);
      await browserManager.screenshot('error-fatal');
    } finally {
      await this.cleanup();
    }
  }

  private async getCompaniesToProcess(): Promise<Company[]> {
    const companyArg = getCompanyArg();

    // Se especificou empresa via CLI
    if (companyArg) {
      if (companyArg === 'all') {
        return getConfiguredCompanies();
      }

      const company = getCompanyById(companyArg);
      if (company && company.cnpj && company.password) {
        return [company];
      }

      logger.error(`Empresa nao encontrada ou nao configurada: ${companyArg}`);
      return [];
    }

    // Modo interativo em desenvolvimento
    if (isDevelopment() && isInteractive()) {
      const selected = await showCompanyMenu();
      if (selected.length > 0) {
        return selected;
      }
      return [];
    }

    // Producao: processa todas
    return getConfiguredCompanies();
  }

  private async processCompany(company: Company): Promise<void> {
    logSection(`Processando: ${company.name}`);
    const TOTAL_ETAPAS = 5;

    try {
      // Inicializa navegador
      const page = await browserManager.init();

      // Navega para pagina de login
      logEtapa(1, TOTAL_ETAPAS, `Login no portal — ${company.name}`);
      logger.info('Acessando pagina de login...');
      await page.goto(config.urls.login, { waitUntil: 'domcontentloaded' });

      // Realiza login
      this.loginService = new LoginService(page);
      const loginSuccess = await this.loginService.loginWithRetry(company);

      if (!loginSuccess) {
        logger.error(`Falha no login para ${company.name}`);
        return;
      }

      logSuccess(`Login realizado: ${company.name}`);
      await browserManager.screenshot(`login-success-${company.id}`);

      // Navega para Demonstrativos de Análise de Contas
      logEtapa(2, TOTAL_ETAPAS, `Navegando até Demonstrativos de Análise de Contas — ${company.name}`);
      const dashboardPage = new DashboardPage(page);
      await dashboardPage.waitForDashboard();
      await dashboardPage.navigateToDemonstrativoAnaliseContas();

      await browserManager.screenshot(`demonstrativo-analise-${company.id}`);

      // Captura cookies e inicializa service de API
      const context = page.context();
      await demonstrativoService.init(context);

      // Busca demonstrativos via API — MES A MES (o portal Cassi limita buscas
      // longas; janeiro..junho volta vazio se pedido de uma vez).
      logEtapa(3, TOTAL_ETAPAS, `Baixando XMLs de análise de contas — ${company.name}`);
      const ranges = getMonthlySearchRanges();
      logger.info(`Períodos por mês: ${ranges.map((r) => `${r.initial}-${r.final}`).join(', ')}`);

      const demonstrativos: Awaited<ReturnType<typeof demonstrativoService.processarPeriodo>> = [];
      for (const r of ranges) {
        const doMes = await demonstrativoService.processarPeriodo(r.initial, r.final, company.name);
        demonstrativos.push(...doMes);
      }

      console.log(''); // Linha em branco
      logger.info(`Processados ${demonstrativos.length} demonstrativos para ${company.name}`);

      // Parseia XMLs e gera Excel
      const allRows: ExcelRow[] = [];

      for (const demo of demonstrativos) {
        if (demo.xmlContent) {
          const rows = xmlParser.parse(demo.xmlContent, demo.protocolo.dataPagamento);
          allRows.push(...rows);
        }
      }

      if (allRows.length > 0) {
        logEtapa(4, TOTAL_ETAPAS, `Gerando planilha Excel (${allRows.length} linhas) — ${company.name}`);
        const excelPath = await excelExporter.exportar(allRows, company.name);
        logger.info('─'.repeat(50));
        logger.info(`Total de ${allRows.length} linhas exportadas para Excel: ${excelPath}`);
      }

      // ===== Demonstrativo de Pagamento (XML) =====
      // Modulo irmao do Analise de Contas; navega a pagina dele para
      // inicializar a sessao do modulo e baixa o XML por data de pagamento.
      logEtapa(5, TOTAL_ETAPAS, `Baixando XMLs de demonstrativo de pagamento — ${company.name}`);
      console.log('');
      await page.goto(
        `${config.urls.base}/Prestador/RecursoRevisaoPagamento/TISS/DemonstrativoPagamento/Index`,
        { waitUntil: 'domcontentloaded' }
      );
      await demonstrativoPagamentoService.init(context);
      let pagamentosBaixados = 0;
      for (const r of ranges) {
        pagamentosBaixados += await demonstrativoPagamentoService.processarPeriodo(
          r.initial,
          r.final,
          company.name
        );
      }
      logger.info('─'.repeat(50));
      logger.info(`XML de demonstrativo de pagamento baixados: ${pagamentosBaixados}`);

    } catch (error) {
      logger.error(`Erro ao processar ${company.name}: ${error}`);
      await browserManager.screenshot(`error-${company.id}`);
    } finally {
      await browserManager.close();
    }
  }

  private async cleanup(): Promise<void> {
    if (!isDevelopment()) {
      await browserManager.close();
    } else {
      logger.info('Modo desenvolvimento: navegador mantido aberto');
    }
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Recebido SIGINT, encerrando...');
  await browserManager.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  logger.info('Recebido SIGTERM, encerrando...');
  await browserManager.close();
  process.exit(0);
});

// Executa o bot
const bot = new CassiBot();
bot.run().catch((error) => {
  logger.error(`Erro nao tratado: ${error}`);
  process.exit(1);
});
