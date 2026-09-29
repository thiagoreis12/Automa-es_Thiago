import 'reflect-metadata';
import { Page } from 'playwright';
import { config, outputDirsEmpresa } from './config';
import { getConfiguredCompanies, getCompanyById, Company, loadCompanies } from '@config/companies';
import { getMonthlySearchRanges, getDateMode } from '@config/dates';
import { logger, logEtapa } from '@utils/logger';

const TOTAL_ETAPAS = 4;
import { browserManager } from './browser/BrowserManager.js';
import { showCompanyMenu } from '@utils/menu';
import { getCompanyArg, isInteractive } from '@utils/cli';
import { NumeroControleCapture } from '@utils/numeroControle';
import { sanitizeForFilename } from '@utils/sanitize';

// Page Objects
import { LoginPage } from '@pages/LoginPage';
import { FaturamentoPage } from '@pages/FaturamentoPage';

// Services
import { LoginService } from '@services/LoginService';
import { apiClient } from '@services/ApiClient';
import { ProtocoloApiService, ProtocoloApiItem } from '@services/ProtocoloApiService';
import { XmlDownloadService } from '@services/XmlDownloadService';
import { DemonstrativoXmlService } from '@services/DemonstrativoXmlService';

/**
 * Robo de Automacao Bradesco-Recebimento Saude - Referenciados
 *
 * Fluxo: faz login no portal, lista os protocolos do periodo e BAIXA o XML TISS
 * de cada protocolo (endpoint obterCMXML.do), extraindo os .xml para
 * downloads/XML/{empresa}/.
 */
class BradescoBot {
  private page: Page | null = null;
  private currentCompany: Company | null = null;
  private loginService: LoginService;
  private numeroControleCapture: NumeroControleCapture | null = null;

  constructor() {
    this.loginService = new LoginService();
  }

  /**
   * Inicializa o robo e comeca a capturar o nroControle da sessao
   */
  async init(): Promise<void> {
    logger.info('='.repeat(50));
    logger.info('BRADESCO BOT - Download de XML');
    logger.info(`Ambiente: ${config.env}`);
    logger.info('='.repeat(50));

    this.page = await browserManager.init();
    // Observa as requisicoes desde o inicio para capturar o nroControle assim
    // que o portal o enviar (POST da home apos o login).
    this.numeroControleCapture = new NumeroControleCapture(this.page);
  }

  /**
   * Acessa a pagina de login
   */
  async accessLogin(): Promise<boolean> {
    logger.info('Acessando portal Bradesco-Recebimento Saude - Referenciados...');

    await browserManager.navigateTo(config.urls.login);

    if (!this.page) return false;

    await this.page.waitForLoadState('domcontentloaded');

    const loginPage = new LoginPage(this.page);
    const title = await loginPage.getTitle();
    logger.info(`Pagina carregada: ${title}`);

    return true;
  }

  /**
   * Lista os protocolos do periodo configurado (via API do portal)
   */
  async listarProtocolos(): Promise<ProtocoloApiItem[]> {
    if (!this.page || !this.currentCompany) return [];

    const context = browserManager.getContext();
    if (!context) {
      throw new Error('Context nao disponivel');
    }

    // Navegar para Faturamento > Analise de Conta Medica (inicializa a sessao
    // do modulo DemonstrativosTiss e dispara requisicoes com o nroControle)
    const faturamentoPage = new FaturamentoPage(this.page);
    await faturamentoPage.navigateToAnaliseConta();

    const warmupMs = parseInt(process.env.PORTAL_WARMUP_MS || '8000', 10);
    if (warmupMs > 0) {
      logger.info(`Aguardando ${warmupMs}ms para o modulo Analise de Conta estabilizar...`);
      await new Promise((resolve) => setTimeout(resolve, warmupMs));
    }

    // Capturar cookies da sessao para usar nas requisicoes HTTP
    await apiClient.updateCookiesFromContext(context);

    const protocoloApiService = new ProtocoloApiService(apiClient);

    // Capturar todos os cdReferencia disponiveis no portal
    const cdRefPortal = await protocoloApiService.capturarCdReferenciasComRetry();
    if (cdRefPortal.length > 0) {
      this.currentCompany.cdReferencia = cdRefPortal;
    }

    if (this.currentCompany.cdReferencia.length === 0) {
      logger.error('Nenhum cdReferencia disponivel (nem portal, nem Admin API)');
      return [];
    }

    logger.info(`cdReferencia para busca: ${this.currentCompany.cdReferencia.join(', ')}`);
    logger.info(`Modo de data: ${getDateMode()}`);

    // O portal so aceita filtro dentro de UM mes (range multi-mes retorna 0) e
    // CACHEIA a 1a busca de cada sessao do modulo: buscas seguintes na mesma
    // sessao devolvem o resultado anterior. Por isso, para cada mes, re-navega
    // ao modulo (reset) e faz a busca como se fosse a 1a. A 1a navegacao ja
    // ocorreu acima (para capturar cdReferencia), entao so re-navega a partir
    // do 2o mes.
    const ranges = getMonthlySearchRanges();
    logger.info(`Periodos por mes: ${ranges.map((r) => `${r.initial}-${r.final}`).join(', ')}`);

    const protocolosMap = new Map<string, ProtocoloApiItem>();
    for (let i = 0; i < ranges.length; i++) {
      const range = ranges[i];

      if (i > 0) {
        // Reset: volta a home e re-entra no modulo. Clicar o menu Faturamento
        // estando dentro do modulo falha (botao nao clicavel), entao navega a
        // home por URL antes de re-entrar.
        await browserManager.navigateTo(
          'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/novaHomeSaudeReferenciado.do'
        );
        await this.page.waitForLoadState('domcontentloaded');
        await faturamentoPage.navigateToAnaliseConta();
        await apiClient.updateCookiesFromContext(context);
      }

      const doMes = await protocoloApiService.buscarTodosPeriodo(
        this.currentCompany.cdReferencia,
        this.currentCompany.cnpj,
        range.initial,
        range.final
      );
      for (const p of doMes) {
        if (!protocolosMap.has(p.codProtocolo)) {
          protocolosMap.set(p.codProtocolo, p);
        }
      }
    }

    const protocolos = Array.from(protocolosMap.values());
    logger.info(`Total de protocolos encontrados (todos os meses): ${protocolos.length}`);
    return protocolos;
  }

  /**
   * Processa uma empresa: login -> lista protocolos -> baixa XML
   */
  async processCompany(company: Company): Promise<boolean> {
    let success = false;
    try {
      logger.info('-'.repeat(50));
      logger.info(`Processando: ${company.name}`);
      logger.info('-'.repeat(50));

      this.currentCompany = company;

      // Subpasta por empresa: downloads/XML/{nomeEmpresa}/ e
      // downloads/XML-Demonstrativo/{nomeEmpresa}/ — usa o NOME legivel da
      // empresa (sanitizado), nao o id/cnpj, para isolar os XMLs de cada CNPJ
      // quando varias empresas rodam no mesmo dia.
      const nomeEmpresa = sanitizeForFilename(company.name);
      const dirs = outputDirsEmpresa(company.name);

      await this.init();
      await this.accessLogin();

      if (!this.page) return false;

      logEtapa(1, TOTAL_ETAPAS, `Login no portal — ${company.name}`);
      const loggedIn = await this.loginService.loginWithRetry(this.page, company);

      if (!loggedIn) {
        logger.error(`${company.name} - Falha no login`);
        return false;
      }

      // Listar protocolos do periodo (tambem captura os cdReferencia do portal)
      logEtapa(2, TOTAL_ETAPAS, `Listando protocolos do período — ${company.name}`);
      const protocolos = await this.listarProtocolos();

      if (this.currentCompany.cdReferencia.length === 0) {
        logger.error(`${company.name} - Nenhum cdReferencia disponivel apos listar protocolos`);
        return false;
      }

      // (1) XML da ANALISE DE CONTA MEDICA — por protocolo (precisa do nroControle)
      logEtapa(3, TOTAL_ETAPAS, `Baixando XML de conta médica (${protocolos.length} protocolo(s)) — ${company.name}`);
      if (protocolos.length === 0) {
        logger.info(`${company.name} - Nenhum protocolo no periodo (pulando XML de conta medica)`);
      } else {
        const numeroControle = this.numeroControleCapture?.get();
        if (!numeroControle) {
          logger.error(`${company.name} - nroControle nao capturado; XML de conta medica obrigatorio quando ha protocolos`);
          await browserManager.screenshot(`sem-nrocontrole-${company.id}.png`);
          return false;
        }
        const xmlService = new XmlDownloadService(apiClient, numeroControle, dirs.conta, dirs.flat);
        const resultados = await xmlService.baixarLista(protocolos, nomeEmpresa);
        const totalXml = resultados.reduce((acc, r) => acc + r.arquivos.length, 0);
        logger.info(`${company.name}: ${totalXml} XML de conta medica de ${protocolos.length} protocolos`);
      }

      // (2) XML do DEMONSTRATIVO DE PAGAMENTO — por competencia/quinzena/operadora
      logEtapa(4, TOTAL_ETAPAS, `Baixando XML de demonstrativo de pagamento — ${company.name}`);
      const cdReferencias = this.currentCompany.cdReferencia;
      if (cdReferencias.length === 0) {
        logger.warn(`${company.name} - Sem cdReferencia; XML de demonstrativo pulado`);
      } else {
        const dpService = new DemonstrativoXmlService(apiClient, dirs.pagamento, dirs.flat);
        let totalDp = 0;
        for (const cdRef of cdReferencias) {
          const res = await dpService.baixarTudo(cdRef, company.cnpj, nomeEmpresa);
          totalDp += res.reduce((acc, r) => acc + r.arquivos.length, 0);
        }
        logger.info('─'.repeat(50));
        logger.info(`${company.name}: ${totalDp} XML de demonstrativo de pagamento`);
      }

      success = true;
    } catch (error) {
      logger.error(`${company.name} - Erro: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot(`error-${company.id}.png`);
    } finally {
      if (config.isProduction) {
        await browserManager.close();
      } else {
        logger.info('Browser mantido aberto para visualizacao (modo desenvolvimento)');
      }
    }

    return success;
  }

  /**
   * Obtem empresas a processar baseado no contexto
   */
  async getCompaniesToProcess(): Promise<Company[]> {
    const companyArg = getCompanyArg();

    if (companyArg) {
      if (companyArg === 'all') {
        logger.info('Argumento: --company=all - Processando todas');
        return getConfiguredCompanies();
      }

      const company = getCompanyById(companyArg);
      if (company) {
        if (!company.cpf || !company.cnpj || !company.password) {
          logger.error(`Empresa ${company.name} nao tem credenciais configuradas`);
          return [];
        }
        logger.info(`Argumento: --company=${companyArg}`);
        return [company];
      }

      logger.error(`Empresa nao encontrada: ${companyArg}`);
      return [];
    }

    if (config.isProduction) {
      logger.info('Modo: PRODUCAO - Processando todas as empresas');
      return getConfiguredCompanies();
    }

    if (isInteractive()) {
      logger.info('Modo: DESENVOLVIMENTO - Menu interativo');
      return await showCompanyMenu();
    }

    logger.info('Modo: Nao-interativo - Processando todas as empresas');
    return getConfiguredCompanies();
  }

  /**
   * Executa o fluxo principal
   */
  async run(): Promise<void> {
    try {
      // Carrega credenciais do arquivo local (companies.local.json)
      loadCompanies();

      const companiesToProcess = await this.getCompaniesToProcess();

      if (companiesToProcess.length === 0) {
        logger.info('Nenhuma empresa para processar. Encerrando.');
        return;
      }

      logger.info(`Empresas a processar: ${companiesToProcess.map(c => c.name).join(', ')}`);

      let hadFailure = false;
      for (let i = 0; i < companiesToProcess.length; i++) {
        if (i > 0) {
          logger.info('Aguardando 10s antes de processar proxima empresa...');
          await new Promise(resolve => setTimeout(resolve, 10000));
        }

        const ok = await this.processCompany(companiesToProcess[i]);
        if (!ok) hadFailure = true;
      }

      logger.info('='.repeat(50));
      if (hadFailure) {
        logger.error('Processamento concluido com falhas.');
        process.exit(1);
      }
      logger.info('Todas as empresas processadas!');
      logger.info('='.repeat(50));
    } catch (error) {
      logger.error(`Erro fatal: ${error instanceof Error ? error.message : error}`);
    }
  }
}

// Tratamento de sinais para encerramento gracioso
const gracefulShutdown = async (signal: string) => {
  logger.info(`Recebido ${signal}. Encerrando...`);
  await browserManager.close();
  process.exit(0);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Execucao principal
const bot = new BradescoBot();
bot.run().catch((error) => {
  logger.error(`Erro nao tratado: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
