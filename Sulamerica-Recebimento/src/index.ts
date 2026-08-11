import { browserManager } from './browser/BrowserManager.js';
import { config, getMonthlySearchRanges } from './config/index.js';
import { ICompany, loadCompanies } from './config/companies.js';
import { logger, createCompanyLogger, logEtapa } from './utils/logger.js';

const TOTAL_ETAPAS = 3;
import { parseCliArgs, getCompaniesFromArgs } from './utils/cli.js';
import { showMenu } from './utils/menu.js';
import { LoginService } from './services/LoginService.js';
import { HomePage } from './pages/HomePage.js';
import { DemonstrativoService, pastaPorTipo } from './services/DemonstrativoService.js';
import { ExcelExporter } from './services/ExcelExporter.js';
import { readdirSync, unlinkSync, existsSync } from 'fs';
import path from 'path';
import { sanitizeForFilename } from './utils/sanitize.js';

class SulAmericaRecebimentoBot {
  private async init(): Promise<void> {
    await browserManager.init();
  }

  private async accessLogin(): Promise<void> {
    logger.info(`Acessando: ${config.urls.login}`);
    const page = browserManager.getPage();
    await page.goto(config.urls.login, { waitUntil: 'domcontentloaded' });
    logger.info('Página de login carregada');
  }

  private async processCompany(company: ICompany): Promise<void> {
    const companyLogger = createCompanyLogger(company.id);

    try {
      companyLogger.info(`Iniciando processamento para ${company.name}`);

      // Acessa página de login
      logEtapa(1, TOTAL_ETAPAS, `Login no portal — ${company.name}`);
      await this.accessLogin();

      // Realiza login
      const page = browserManager.getPage();
      const loginService = new LoginService(page);
      const loginSuccess = await loginService.loginWithRetry(company);

      if (!loginSuccess) {
        companyLogger.error('Falha no login. Abortando processamento.');
        return;
      }

      companyLogger.info('Login realizado!');

      // Fecha avisos e popups que aparecem após o login
      const homePage = new HomePage(page);
      await homePage.fecharAvisos();

      // Verifica se está logado e obtém dados do prestador
      const isLogado = await homePage.verificarLogado();
      let codigoPrestador = '';

      if (isLogado) {
        const dados = await homePage.getDadosPrestador();
        if (dados) {
          companyLogger.info(`Prestador: ${dados.nome}`);
          companyLogger.info(`Código: ${dados.codigo}`);
          companyLogger.info(`CNES: ${dados.cnes}`);
          codigoPrestador = dados.codigo;
        }
      }

      if (!codigoPrestador) {
        companyLogger.error('Não foi possível obter o código do prestador');
        return;
      }

      // ================================================
      // EXECUTA FLUXO DE APIs DO DEMONSTRATIVO — MES A MES
      // (o portal pode limitar buscas longas; varremos mes a mes e agregamos)
      // ================================================
      companyLogger.info(`Modo de data: ${config.demonstrativo.mode}`);
      const ranges = getMonthlySearchRanges();
      companyLogger.info(`Períodos por mês: ${ranges.map((r) => `${r.dataInicio}..${r.dataFim}`).join(', ')}`);

      // Subpasta por empresa: downloads/{data}/{name}/ — isola os XMLs/ZIPs e
      // o Excel de cada CNPJ, evitando mistura quando varias empresas rodam
      // no mesmo dia (antes tudo caia em downloads/{data}/ e o Excel era
      // sobrescrito, carimbando o cnpjPrestador da ultima empresa em todas).
      const nomeEmpresa = sanitizeForFilename(company.name);

      logEtapa(2, TOTAL_ETAPAS, `Baixando demonstrativos (XMLs) do período — ${company.name}`);
      const demonstrativoService = new DemonstrativoService(page, codigoPrestador, nomeEmpresa);

      let totalXmls = 0;
      for (const r of ranges) {
        companyLogger.info(`→ Mês ${r.dataInicio} a ${r.dataFim}`);
        const parcial = await demonstrativoService.executarFluxoCompleto(r.dataInicio, r.dataFim);
        totalXmls += parcial.xmls.length;
      }

      // Log dos resultados
      companyLogger.info(`XMLs baixados (todos os meses): ${totalXmls}`);

      // Exporta para Excel (le todos os XMLs salvos na pasta do dia)
      if (totalXmls > 0) {
        const excelExporter = new ExcelExporter();
        excelExporter.setCnpjPrestador(company.cnpj);
        const hoje = new Date().toISOString().split('T')[0];
        const pastaEmpresa = path.join(hoje, nomeEmpresa);

        // Gera Excel (le APENAS os XMLs desta empresa, na subpasta dela)
        logEtapa(3, TOTAL_ETAPAS, `Gerando planilha Excel — ${company.name}`);
        companyLogger.info('Gerando Excel...');
        const caminhoExcel = await excelExporter.processarPasta(
          pastaEmpresa,
          `demonstrativos_${nomeEmpresa}_${hoje}`
        );
        companyLogger.info(`Excel gerado: ${caminhoExcel}`);

        // Remove os ZIPs SÓ desta empresa, mantendo os XML extraidos e o Excel
        // (ZIPs ficam em subpastas "Demonstrativo Pagamento"/"Demonstrativo Contas")
        const pastaEmpresaAbs = path.join(config.paths.downloads, pastaEmpresa);
        try {
          const pastasParaLimpar = [
            pastaEmpresaAbs,
            path.join(pastaEmpresaAbs, pastaPorTipo('DP')),
            path.join(pastaEmpresaAbs, pastaPorTipo('DC')),
          ];
          for (const pastaAlvo of pastasParaLimpar) {
            if (!existsSync(pastaAlvo)) continue;
            for (const file of readdirSync(pastaAlvo)) {
              if (file.endsWith('.zip')) {
                unlinkSync(path.join(pastaAlvo, file));
              }
            }
          }
          companyLogger.info('ZIPs removidos da subpasta da empresa');
        } catch (cleanErr) {
          companyLogger.warn(`Erro ao limpar ZIPs: ${(cleanErr as Error).message}`);
        }
      }

      // Resumo final
      companyLogger.info(`\n${'='.repeat(50)}`);
      companyLogger.info('PROCESSAMENTO CONCLUÍDO');
      companyLogger.info('='.repeat(50));
      companyLogger.info(`Empresa: ${company.name}`);
      companyLogger.info(`Código Prestador: ${codigoPrestador}`);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      companyLogger.error(`Erro no processamento: ${errorMsg}`);
      await browserManager.takeScreenshot(`error-${company.id}`);
    }
  }

  private async getCompaniesToProcess(): Promise<ICompany[]> {
    const args = parseCliArgs();

    // Se passou argumentos via CLI
    const companiesFromArgs = getCompaniesFromArgs(args);
    if (companiesFromArgs.length > 0) {
      return companiesFromArgs;
    }

    // Em produção, processa todas
    if (config.env === 'production') {
      const { getAllCompanies } = await import('./config/companies.js');
      return getAllCompanies();
    }

    // Em desenvolvimento, mostra menu
    return await showMenu();
  }

  public async run(): Promise<void> {
    console.log('\n╔══════════════════════════════════════╗');
    console.log('║  SulAmérica Recebimento - Iniciando  ║');
    console.log('╚══════════════════════════════════════╝\n');

    try {
      // Carrega credenciais do arquivo local (companies.local.json)
      loadCompanies();

      // Obtém empresas para processar
      const companies = await this.getCompaniesToProcess();

      if (companies.length === 0) {
        logger.warn('Nenhuma empresa selecionada para processamento');
        return;
      }

      // Inicializa browser
      await this.init();

      // Processa cada empresa. A partir da 2a, RESETA o contexto do navegador
      // (sessao limpa) — senao os cookies do CNPJ anterior persistem e o portal
      // pula o login (#code nao aparece -> timeout).
      for (let i = 0; i < companies.length; i++) {
        if (i > 0) {
          await browserManager.resetContext();
        }
        await this.processCompany(companies[i]);
      }

      logger.info('Processamento concluído!');
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.error(`Erro fatal: ${errorMsg}`);
    } finally {
      await browserManager.close();
    }
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Recebido SIGINT. Encerrando...');
  await browserManager.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  logger.info('Recebido SIGTERM. Encerrando...');
  await browserManager.close();
  process.exit(0);
});

// Executa o bot
const bot = new SulAmericaRecebimentoBot();
bot.run().catch((error) => {
  logger.error(`Erro não tratado: ${error}`);
  process.exit(1);
});
