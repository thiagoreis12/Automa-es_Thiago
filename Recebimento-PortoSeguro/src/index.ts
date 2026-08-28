import path from 'path';
import { getCompanyById, getConfiguredCompanies, loadCompanies, COMPANIES_FILE } from './config/companies.js';
import { getPeriodos } from './config/dates.js';
import browserManager from './browser/BrowserManager.js';
import { LoginService } from './services/LoginService.js';
import { TissClient } from './services/TissClient.js';
import { XmlExtractor } from './services/XmlExtractor.js';
import { XlsxExporter } from './services/XlsxExporter.js';
import { PagamentoExtractor } from './services/PagamentoExtractor.js';
import { PagamentoXlsxExporter } from './services/PagamentoXlsxExporter.js';
import logger, { logEtapa } from './utils/logger.js';

const TOTAL_ETAPAS = 6;
import { getCompanyArg, isInteractive } from './utils/cli.js';
import { showCompanyMenu } from './utils/menu.js';
import { sleep, humanDelay } from './utils/retry.js';
import { sanitizeForFilename } from './utils/sanitize.js';
import type { Company } from './types/index.js';
import type { Page } from 'playwright';

class RecebimentoPortoSeguroBot {
  private loginService: LoginService | null = null;
  private tissClient: TissClient | null = null;
  private page: Page | null = null;
  // data de pagamento por numero de protocolo (vem da lista de protocolos) -> Excel
  private dataPagamentoMap: Map<string, string> = new Map();

  async init(): Promise<void> {
    const periodos = getPeriodos();

    logger.info('='.repeat(50));
    logger.info('RECEBIMENTO PORTO SEGURO BOT - Iniciando');
    logger.info(`Periodo(s): ${periodos.map((p) => p.display).join(', ')}`);
    logger.info('='.repeat(50));

    this.page = await browserManager.init();
    this.loginService = new LoginService(this.page);
    this.tissClient = new TissClient(this.page);
  }

  async processCompany(company: Company): Promise<boolean> {
    logger.info('-'.repeat(50));
    logger.info(`Processando: ${company.name}`);
    logger.info('-'.repeat(50));

    if (!this.loginService || !this.page || !this.tissClient) {
      throw new Error('Services not initialized');
    }

    // Subpasta desta empresa (sanitizada): downloads/{name}/ — isola os XMLs e
    // o XLSX de cada CNPJ/clinic (antes tudo caia flat em downloads/ e a
    // planilha consolidada misturava todas as empresas).
    const nomeEmpresa = sanitizeForFilename(company.name);
    this.tissClient.setEmpresa(nomeEmpresa);
    // NAO apaga a pasta: os nomes de arquivo sao DETERMINISTICOS (sem timestamp),
    // entao re-rodar o mesmo periodo sobrescreve o mesmo XML — sem duplicata e sem
    // perder XMLs de outros periodos ja baixados (regra igual Bradesco/Sulamerica).
    // Zera a data de pagamento por protocolo (e por empresa, para nao vazar
    // protocolos de uma empresa no XLSX da proxima).
    this.dataPagamentoMap = new Map();
    let totalDownloaded = 0;
    let totalErrors = 0;

    // Login
    logEtapa(1, TOTAL_ETAPAS, `Login no portal — ${company.name}`);
    const loginResult = await this.loginService.login(company);
    if (!loginResult.success) {
      logger.error(`Login falhou: ${loginResult.message}`);
      return false;
    }

    // Fecha modal se existir
    await humanDelay(2000, 500);
    const modalCloseSelectors = [
      'button[aria-label="close"]',
      '.MuiDialog-root button',
      'button:has-text("Fechar")',
      'button:has-text("OK")',
      'button:has-text("Entendi")',
    ];
    for (const selector of modalCloseSelectors) {
      try {
        const closeBtn = await this.page.$(selector);
        if (closeBtn && await closeBtn.isVisible()) {
          await closeBtn.click();
          await humanDelay(1000, 300);
          break;
        }
      } catch {
        // Ignora erros
      }
    }

    // ---- DEMONSTRATIVO DE PAGAMENTO (Pagamento-TISS) — roda PRIMEIRO ----
    // Pagina DIFERENTE da Analise; XML de outra estrutura -> XLSX proprio. Fica
    // ANTES da Analise para validar/rodar o Pagamento sem esperar a Analise toda
    // (a Analise varre convenio x mes e demora bem mais).
    logEtapa(2, TOTAL_ETAPAS, `Baixando Demonstrativo de Pagamento (Pagamento-TISS) — ${company.name}`);
    try {
      const navPagOk = await this.tissClient.navegarParaPagamento();
      if (!navPagOk) {
        logger.warn('Pagamento: nao foi possivel navegar para a tela de Pagamento-TISS; pulando.');
        totalErrors++;
      } else {
        const periodosPag = getPeriodos();
        const resultadoPag = await this.tissClient.processarPagamento(periodosPag);
        totalDownloaded += resultadoPag.downloaded.length;
        totalErrors += resultadoPag.errors.length;
        logger.info(`Pagamento: ${resultadoPag.downloaded.length} XML(s) baixado(s), ${resultadoPag.errors.length} erro(s)`);
        resultadoPag.errors.forEach((e) => logger.warn(e));

        if (resultadoPag.downloaded.length > 0) {
          const pagExtractor = new PagamentoExtractor();
          const pagExporter = new PagamentoXlsxExporter();
          const pagDir = path.dirname(resultadoPag.downloaded[0]);
          const linhasPag = await pagExtractor.extractFromDirectory(pagDir);

          if (linhasPag.length > 0) {
            const clinic = { nome: company.name, cnpj: company.cnpj };
            // Nome DETERMINISTICO (sem timestamp): re-rodar sobrescreve o mesmo XLSX.
            const filenamePag = `pagamento_${nomeEmpresa}.xlsx`;
            const xlsxPagPath = pagExporter.exportToXlsx(linhasPag, clinic, filenamePag, pagDir);
            logger.info(`XLSX de pagamento gerado: ${xlsxPagPath} (${linhasPag.length} registros)`);
          } else {
            logger.warn('Pagamento: nenhum dado extraido dos XMLs de pagamento');
          }
        }
      }
    } catch (error) {
      logger.error(`Erro no Demonstrativo de Pagamento: ${(error as Error).message}`);
      totalErrors++;
    }

    // Navega para Faturamento (Analise de Conta)
    logEtapa(3, TOTAL_ETAPAS, `Navegando até a Análise de Conta (TISS) — ${company.name}`);
    logger.info('Navegando para Faturamento...');
    await humanDelay(1000, 500);
    await this.page.click('text=Faturamento', { timeout: 10000 });
    await humanDelay(2000, 500);

    // Aguarda página TISS carregar
    await this.page.waitForURL('**/tiss3/**', { timeout: 30000 }).catch(() => {
      logger.warn('Timeout aguardando TISS, continuando...');
    });
    await humanDelay(3000, 1000);

    // Aguarda iframe TISS carregar
    logger.info('Aguardando iframe TISS carregar...');
    await this.page.waitForSelector('iframe[src*="saudeportomed.com.br"]', { timeout: 30000 });
    await humanDelay(3000, 1000);

    // Navega para a página de Análise de Conta dentro do iframe
    logger.info('Navegando para pagina de Analise de Conta...');
    const navegouOk = await this.tissClient.navegarParaAnaliseConta();
    if (!navegouOk) {
      logger.error('Falha ao navegar para Analise de Conta');
      return false;
    }
    await humanDelay(2000, 500);

    // Extrai cookies para usar nas requisições
    logger.info('Extraindo cookies...');
    await this.tissClient.extractCookiesFromBrowser();

    // Busca convênios disponíveis da página (dentro do iframe)
    logEtapa(4, TOTAL_ETAPAS, `Buscando convênios — ${company.name}`);
    logger.info('Buscando convenios disponiveis...');
    const convenios = await this.tissClient.getConveniosFromPage();

    if (convenios.length === 0) {
      logger.warn('Nenhum convenio encontrado');
      return totalErrors === 0 && totalDownloaded > 0;
    }

    // Processa cada convênio — para cada MES do periodo (varre mes a mes)
    const periodos = getPeriodos();
    if (periodos.length === 0) {
      logger.warn('Nenhum periodo configurado para processamento');
      return false;
    }
    logEtapa(5, TOTAL_ETAPAS, `Baixando XMLs de ${convenios.length} convênio(s) × ${periodos.length} mês(es) — ${company.name}`);
    logger.info(`Períodos: ${periodos.map((p) => p.display).join(', ')}`);
    let analiseDownloaded = 0;

    for (const convenio of convenios) {
      logger.info('-'.repeat(50));
      logger.info(`Processando convenio: ${convenio.codigo} - ${convenio.nome}`);
      logger.info('-'.repeat(50));

      for (const periodo of periodos) {
        logger.info(`  → Competência ${periodo.display}`);
        try {
          const result = await this.tissClient.processarConvenio(convenio.codigo, periodo.mes, periodo.ano);
          analiseDownloaded += result.downloaded.length;
          totalDownloaded += result.downloaded.length;
          totalErrors += result.errors.length;

          // Guarda a data de pagamento por protocolo (usada na coluna do Excel)
          for (const p of result.protocolos) {
            if (p.dataPagamento) {
              this.dataPagamentoMap.set(p.numeroProtocolo, p.dataPagamento);
            }
          }

          if (result.errors.length > 0) {
            result.errors.forEach(e => logger.warn(e));
          }
        } catch (error) {
          logger.error(`Erro no convenio ${convenio.codigo} (${periodo.display}): ${(error as Error).message}`);
          totalErrors++;
        }

        // Aguarda entre buscas
        await humanDelay(2000, 500);
      }
    }

    logger.info('-'.repeat(50));
    logger.info('RESUMO');
    logger.info('-'.repeat(50));
    logger.info(`XMLs baixados (analise): ${analiseDownloaded}`);
    logger.info(`XMLs baixados (total): ${totalDownloaded}`);
    logger.info(`Erros: ${totalErrors}`);
    logger.info('-'.repeat(50));

    // Gera o XLSX DESTA empresa: le APENAS a subpasta dela e salva o arquivo
    // (com o nome sanitizado no filename) dentro da propria subpasta.
    if (analiseDownloaded > 0) {
      logEtapa(6, TOTAL_ETAPAS, `Gerando planilha Excel (Análise) — ${company.name}`);
      logger.info('Exportando dados para XLSX...');

      try {
        const extractor = new XmlExtractor();
        const exporter = new XlsxExporter();

        const downloadsDir = this.tissClient.getDownloadsDir();
        const dados = await extractor.extractFromDirectory(downloadsDir);

        if (dados.length > 0) {
          // Com o XLSX ja por empresa, sempre sabemos a clinic (a empresa atual).
          const clinic = { nome: company.name, cnpj: company.cnpj };
          // Nome DETERMINISTICO (sem timestamp): re-rodar sobrescreve o mesmo XLSX.
          const filename = `analise_conta_${nomeEmpresa}.xlsx`;
          const xlsxPath = exporter.exportToXlsx(dados, this.dataPagamentoMap, clinic, filename, downloadsDir);
          logger.info(`Arquivo XLSX gerado: ${xlsxPath} (${dados.length} registros)`);
          // Os XMLs sao mantidos junto do Excel.
        } else {
          logger.warn('Nenhum dado extraido dos XMLs');
        }
      } catch (error) {
        logger.error(`Erro ao exportar: ${(error as Error).message}`);
      }
    }

    return totalErrors === 0 && totalDownloaded > 0;
  }

  async run(): Promise<void> {
    try {
      // Carrega credenciais do arquivo local (companies.local.json)
      loadCompanies();

      // Get companies to process
      const companies = await this.getCompaniesToProcess();

      if (companies.length === 0) {
        logger.info('Nenhuma empresa selecionada. Encerrando.');
        return;
      }

      // Initialize browser
      await this.init();

      logger.info(`Empresas a processar: ${companies.map(c => c.name).join(', ')}`);

      // Process each company
      let successCount = 0;
      let failCount = 0;

      for (let i = 0; i < companies.length; i++) {
        const company = companies[i];

        // A PARTIR do 2o prestador, RESETA a sessao do navegador. O mesmo login
        // da Porto serve varios prestadores, mas o portal so mostra a tela de
        // selecao num login fresco (uma vez escolhido, trava naquele prestador).
        // Sem resetar, o login "acha que ja esta logado" no prestador anterior,
        // PULA a selecao e baixaria os dados do prestador errado. Reconstroi os
        // servicos com a nova page.
        if (i > 0) {
          this.page = await browserManager.resetContext();
          this.loginService = new LoginService(this.page);
          this.tissClient = new TissClient(this.page);
        }

        try {
          const success = await this.processCompany(company);

          if (success) {
            successCount++;
          } else {
            failCount++;
          }
        } catch (error) {
          const err = error as Error;
          logger.error(`Erro ao processar ${company.name}: ${err.message}`);
          if (err.stack) {
            logger.error(err.stack.split('\n').slice(0, 3).join('\n'));
          }
          await browserManager.screenshot(`error-${company.id}`);
          failCount++;
        }

        // Wait between companies
        if (i < companies.length - 1) {
          logger.info('Aguardando 5s antes de processar proxima empresa...');
          await sleep(5000);
        }
      }

      // O XLSX agora e gerado por empresa dentro de processCompany (cada um na
      // sua subpasta downloads/{name}/), evitando planilha consolidada que
      // misturava clinics diferentes.

      logger.info('='.repeat(50));
      logger.info(`Processamento concluido!`);
      logger.info(`Sucesso: ${successCount} | Falha: ${failCount}`);
      logger.info('='.repeat(50));

      if (failCount > 0) {
        process.exit(2);
      }

    } catch (error) {
      logger.error(`Erro fatal: ${(error as Error).message}`);
      await browserManager.screenshot('fatal-error');
      throw error;
    }
  }

  private async getCompaniesToProcess(): Promise<Company[]> {
    // Check for --company argument
    const companyArg = getCompanyArg();

    if (companyArg) {
      if (companyArg === 'all') {
        const configured = getConfiguredCompanies();
        if (configured.length === 0) {
          logger.error(`Nenhuma empresa configurada em ${COMPANIES_FILE}`);
          return [];
        }
        return configured;
      }

      // Process specific company
      const company = getCompanyById(companyArg);
      if (!company) {
        logger.error(`Empresa "${companyArg}" nao encontrada`);
        return [];
      }
      if (!company.login || !company.password) {
        logger.error(`Empresa "${company.name}" nao tem credenciais configuradas em ${COMPANIES_FILE}`);
        return [];
      }
      return [company];
    }

    // Show interactive menu if in terminal
    if (isInteractive()) {
      return await showCompanyMenu();
    }

    // Non-interactive without --company argument
    logger.error('Modo nao interativo requer argumento --company=<id> ou --company=all');
    return [];
  }

  async close(): Promise<void> {
    await browserManager.close();
  }
}

// Main execution
const bot = new RecebimentoPortoSeguroBot();

// Handle graceful shutdown
process.on('SIGINT', async () => {
  await bot.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await bot.close();
  process.exit(0);
});

// Run the bot
bot.run()
  .then(async () => {
    await bot.close();
    process.exit(0);
  })
  .catch(async (error) => {
    logger.error(`Fatal error: ${error.message}`);
    await bot.close();
    process.exit(1);
  });
