import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '@config/index';
import { getConfiguredCompanies, type Company, loadCompanies } from '@config/companies';
import { logger, logHeader, logSection, logSuccess, showSeparator, logEtapa } from '@utils/logger';

const TOTAL_ETAPAS = 3;
import { browserManager } from '@browser/BrowserManager';
import { showCompanyMenu, parseCliArgs } from '@utils/menu';
import { DashboardPage } from '@pages/DashboardPage';
import { DemonstrativoService } from '@services/DemonstrativoService';
import { LoginService } from '@services/LoginService.js';
import { openCredenciadoLogin, waitForAcessarEnabled } from '@utils/openCredenciadoLogin.js';

const HOME_URL = 'https://www.mediservice.com.br/wps/portal/mediservice/mediservice/arealogada/credenciado/home';
const LOGIN_WAIT_MS = 8 * 60 * 1000; // tempo p/ login manual no modo --login
const LOGIN_POLL_MS = 3000;

interface ProcessResult {
  success: boolean;
  hasFiles: boolean;
  fileCount: number;
  // Sessao morta/inexistente detectada -> o run() dispara o login automatico
  // (headless) e re-tenta UMA vez.
  needsLogin?: boolean;
}

/**
 * Robo de Automacao Mediservice-Recebimento - Credenciados.
 *
 * Login: quando a sessao esta ausente/expirada, tenta logar sozinho (headless,
 * preenche usuario+senha e clica Acessar) — funciona pra contas sem reCAPTCHA
 * (confirmado pra INEP). Se a conta exigir reCAPTCHA, esse login automatico
 * falha e e preciso rodar `--login` uma vez (janela visivel, humano resolve o
 * captcha). Nos dois casos a SESSAO e salva em `.session.{id}.json` e as
 * execucoes normais reutilizam essa sessao (headless) ate ela expirar.
 */
class MediserviceBot {
  private page: Page | null = null;
  private dashboardPage: DashboardPage | null = null;
  private demonstrativoService: DemonstrativoService | null = null;

  /** Caminho do arquivo de sessao da empresa. */
  private sessionFile(company: Company): string {
    return path.join(process.cwd(), `.session.${company.id}.json`);
  }

  private getPeriodo(): string {
    const envPeriodo = process.env.PERIODO?.trim().toUpperCase();
    if (!envPeriodo || envPeriodo === 'AUTO') {
      const now = new Date();
      const mes = String(now.getMonth() + 1).padStart(2, '0');
      return `${mes}/${now.getFullYear()}`;
    }
    return process.env.PERIODO!;
  }

  /**
   * Lista de competencias a processar (VARRE MES A MES).
   * - PERIODO_INICIAL=MM/YYYY + PERIODO_FINAL=MM/YYYY -> um item por mes.
   * - Caso contrario -> [getPeriodo()] (AUTO = mes atual, ou PERIODO=MM/YYYY).
   */
  private getPeriodos(): string[] {
    const ini = (process.env.PERIODO_INICIAL || '').trim();
    const fim = (process.env.PERIODO_FINAL || '').trim();
    if (!ini || !fim) return [this.getPeriodo()];

    const [mi, ai] = ini.split('/').map((n) => parseInt(n, 10));
    const [mf, af] = fim.split('/').map((n) => parseInt(n, 10));
    if (isNaN(mi) || isNaN(ai) || isNaN(mf) || isNaN(af) || mi < 1 || mi > 12 || mf < 1 || mf > 12) {
      logger.warn('PERIODO_INICIAL/FINAL invalidos (use MM/YYYY); usando PERIODO unico.');
      return [this.getPeriodo()];
    }

    const periodos: string[] = [];
    let mes = mi;
    let ano = ai;
    while (ano < af || (ano === af && mes <= mf)) {
      periodos.push(`${String(mes).padStart(2, '0')}/${ano}`);
      mes++;
      if (mes > 12) {
        mes = 1;
        ano++;
      }
    }
    return periodos;
  }

  // ─────────────────────────────────────────────────────────────────────────
  //  MODO --login: login assistido (visivel) OU automatico (headless, sem
  //  captcha) — salva a sessao nos dois casos.
  // ─────────────────────────────────────────────────────────────────────────
  async loginCompany(company: Company, headless = false): Promise<boolean> {
    logSection(`Login ${headless ? 'automático' : 'assistido'}: ${company.name}`);
    try {
      const page = await browserManager.initialize({ headless });
      await openCredenciadoLogin(page);

      const captchaVisivel = await page
        .locator('img[width="250px"]')
        .isVisible({ timeout: 5000 })
        .catch(() => false);
      if (captchaVisivel && company.login && company.password) {
        logger.info('Captcha de imagem detectado — resolvendo via LoginService...');
        const ok = await new LoginService(page).login(company);
        if (!ok) {
          logger.error(`${company.name}: login com captcha falhou.`);
          return false;
        }
        await page.waitForTimeout(2000);
        await browserManager.saveStorageState(this.sessionFile(company));
        logSuccess(`${company.name}: sessao salva. Proximas execucoes rodam sem login.`);
        return true;
      }

      // PRE-PREENCHE usuario e senha (das credenciais locais). Quando a conta
      // NAO tem reCAPTCHA (confirmado pra INEP), isso ja e suficiente pra logar
      // sozinho — nao ha bypass de bot-detection, so nao aparece desafio pra
      // resolver. Se o form mudou e os campos nao aparecem, segue pro login
      // manual (headless=false). Os valores NUNCA sao logados.
      const LOGIN_SEL = 'input[formcontrolname="dsLogin"]';
      const SENHA_SEL = 'input[formcontrolname="dsSenha"]';
      const campoLogin = await page.waitForSelector(LOGIN_SEL, { timeout: 20000 }).catch(() => null);
      if (campoLogin && company.login && company.password) {
        await page.fill(LOGIN_SEL, company.login).catch(() => {});
        await page.fill(SENHA_SEL, company.password).catch(() => {});
        logger.info('Usuário e senha preenchidos. Aguardando botão Acessar...');
        const temRecaptcha = await page
          .locator('iframe[src*="recaptcha"]')
          .count()
          .then((n) => n > 0)
          .catch(() => false);
        if (temRecaptcha) {
          logger.warn(
            'reCAPTCHA detectado no login — login automático headless provavelmente não conclui. ' +
              'Use: npm run dev -- --login --company=santa-casa-cruzeiro'
          );
        }
        const waitBtnMs = headless
          ? temRecaptcha
            ? 20000
            : 120000
          : temRecaptcha
            ? LOGIN_WAIT_MS
            : 120000;
        const acessarOk = await waitForAcessarEnabled(page, waitBtnMs);
        if (!acessarOk && headless) {
          logger.error(`${company.name}: botão Acessar permaneceu desabilitado (reCAPTCHA?).`);
          return false;
        }
        if (!acessarOk && !headless) {
          logger.info('Botão ainda desabilitado — conclua o reCAPTCHA na janela e clique Acessar manualmente.');
        }
        logger.info('Clicando Acessar...');
        const botao = page.locator('button:has-text("Acessar")').first();
        await botao.click({ timeout: 10000 }).catch(() => {});
      } else {
        logger.info('Não deu pra pré-preencher (form mudou ou sem credenciais); faça o login manual completo.');
      }

      const loginWaitMs = headless ? 120000 : LOGIN_WAIT_MS;
      logger.info(
        `Aguardando confirmação de login (${company.name}) — até ${Math.round(loginWaitMs / 60000)} min (portal lento)...`
      );

      const inicio = Date.now();
      let logado = false;
      let ultimoLog = 0;
      while (Date.now() - inicio < loginWaitMs) {
        if (!page.url().includes('/login')) { logado = true; break; }
        if (!headless && Date.now() - ultimoLog > 45000) {
          logger.info('Ainda na tela de login — resolva reCAPTCHA se necessário e aguarde redirecionamento...');
          ultimoLog = Date.now();
        }
        await page.waitForTimeout(LOGIN_POLL_MS);
      }

      if (!logado) {
        logger.error(`${company.name}: login manual nao detectado no tempo.`);
        return false;
      }

      logger.info(`Login OK: ${page.url()}`);
      await page.waitForTimeout(2000);
      await browserManager.saveStorageState(this.sessionFile(company));
      logSuccess(`${company.name}: sessao salva. Proximas execucoes rodam sem login.`);
      return true;
    } catch (error) {
      logger.error(`${company.name} - erro no login assistido: ${error instanceof Error ? error.message : error}`);
      return false;
    } finally {
      await browserManager.close();
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  //  MODO normal: reusa a sessao salva e baixa os demonstrativos
  // ─────────────────────────────────────────────────────────────────────────
  async processCompany(company: Company): Promise<ProcessResult> {
    const sessionPath = this.sessionFile(company);

    if (!fs.existsSync(sessionPath)) {
      logger.warn(`${company.name}: sem sessão salva (${path.basename(sessionPath)}) — vou abrir o login assistido.`);
      return { success: false, hasFiles: false, fileCount: 0, needsLogin: true };
    }

    try {
      logSection(`Processando: ${company.name}`);

      this.page = await browserManager.initialize({ storageStatePath: sessionPath });
      this.dashboardPage = new DashboardPage(this.page);
      this.demonstrativoService = new DemonstrativoService(this.page);
      this.dashboardPage.startTokenCapture();

      // Valida se a sessao ainda vale
      logEtapa(1, TOTAL_ETAPAS, `Reutilizando sessão salva (validando) — ${company.name}`);
      await this.page.goto(HOME_URL, {
        waitUntil: 'domcontentloaded',
        timeout: config.browser.portalNavTimeout
      });
      logger.info('Portal carregando (Mediservice costuma demorar)...');
      await this.page.waitForTimeout(5000);
      if (this.page.url().includes('/login')) {
        logger.warn(`${company.name}: sessão EXPIROU (caiu no /login) — vou abrir o login assistido.`);
        return { success: false, hasFiles: false, fileCount: 0, needsLogin: true };
      }

      // VALIDACAO FORTE: passar no /home NAO garante que os modulos de
      // demonstrativo sobem. Uma .session velha valida no /home mas o iframe
      // ASP da Analise e o form Angular do Pagamento NAO renderizam — e o bot
      // varria os meses reportando tudo como "sem dados" (silencio perigoso).
      // Aqui abrimos DE FATO os dois modulos e confirmamos que os forms
      // renderizam; se nao, a sessao esta morta nos modulos -> aborta com
      // instrucao de --login em vez de mascarar como "sem movimento".
      await this.dashboardPage!.navigateToDemonstrativoAnalise();
      await this.page.waitForTimeout(2000);
      const analiseOk = await this.demonstrativoService!.analiseFormRenderiza();

      await this.dashboardPage!.navigateToDemonstrativoPagamento();
      await this.page.waitForTimeout(2000);
      const pagamentoOk = await this.demonstrativoService!.pagamentoFormRenderiza();

      if (!analiseOk || !pagamentoOk) {
        const quais = [!analiseOk ? 'Análise' : null, !pagamentoOk ? 'Pagamento' : null]
          .filter(Boolean)
          .join(' e ');
        logger.warn(
          `${company.name}: sessão validou no /home mas o(s) módulo(s) ${quais} NÃO renderizam ` +
            `— sessão expirada nos módulos. Vou abrir o login assistido.`
        );
        await browserManager.screenshot(`sessao-morta-modulos-${company.id}.png`);
        return { success: false, hasFiles: false, fileCount: 0, needsLogin: true };
      }

      logSuccess(`${company.name}: sessão válida e módulos (Análise + Pagamento) renderizam.`);

      return await this.baixarDemonstrativos(company);
    } catch (error) {
      logger.error(`${company.name} - Erro: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot(`error-${company.id}.png`);
      return { success: false, hasFiles: false, fileCount: 0 };
    }
  }

  /** Baixa Analise + Pagamento (assume ja autenticado). */
  private async baixarDemonstrativos(company: Company): Promise<ProcessResult> {
    let hasFiles = false;
    let fileCount = 0;
    // Conta falhas de RENDER (form nao subiu) — distinto de "sem movimento".
    // Se houver qualquer uma, o resultado da empresa NAO e sucesso limpo: pode
    // haver mes com dado que ficou de fora por sessao/instabilidade.
    let renderFailures = 0;
    const periodos = this.getPeriodos();
    logger.info(`Períodos: ${periodos.join(', ')}`);

    try {
      // Varre MES A MES: cada competencia faz Analise + Pagamento.
      // Cada competencia e isolada num try/catch: um mes com problema (ex.: sem
      // dados) NAO aborta os demais.
      for (const periodo of periodos) {
        logger.info('═'.repeat(50));
        logger.info(`Competência ${periodo}`);
        logger.info('═'.repeat(50));

        try {
        // 1. Demonstrativo de Analise de Conta Medica
        logEtapa(2, TOTAL_ETAPAS, `Análise de Conta ${periodo} — ${company.name}`);
        await this.dashboardPage!.navigateToDemonstrativoAnalise();
        await browserManager.screenshot(`${company.id}-03-analise-${periodo.replace('/', '-')}.png`);
        await this.page!.waitForTimeout(3000);

        logger.info(`Gerando demonstrativo de análise - Período: ${periodo}`);
        const resultAnalise = await this.demonstrativoService!.gerarDemonstrativoXML(periodo, company.cnpj, company.name, 'TISS402');

        if (resultAnalise.success && resultAnalise.filePath) {
          logSuccess(`Download Análise OK: ${resultAnalise.filePath}`);
          hasFiles = true;
          const xmlFilesAnalise = resultAnalise.filePath.split(', ').map((f) => f.trim());
          fileCount += xmlFilesAnalise.length;
        } else if (resultAnalise.success && resultAnalise.noFiles) {
          logger.info(`Análise ${periodo}: sem movimento (form abriu, Qtde=0)`);
        } else if (resultAnalise.renderFailed) {
          renderFailures++;
          logger.error(`Análise ${periodo}: form NÃO renderizou — NÃO é "sem dados". Possível sessão/instabilidade; pode haver dado faltando.`);
        } else {
          logger.warn(`Falha no download de análise: ${resultAnalise.error}`);
        }

        // 2. Demonstrativo de Pagamento (form Angular 4.03 -> ZIP)
        logEtapa(3, TOTAL_ETAPAS, `Pagamento ${periodo} — ${company.name}`);
        await this.dashboardPage!.navigateToDemonstrativoPagamento();
        await browserManager.screenshot(`${company.id}-04-pagamento-${periodo.replace('/', '-')}.png`);
        await this.page!.waitForTimeout(3000);

        logger.info(`Gerando demonstrativo de pagamento - Período: ${periodo}`);
        const resultPagamento = await this.demonstrativoService!.gerarDemonstrativoPagamentoXML(periodo, company.cnpj, company.name, 'TISS402');

        if (resultPagamento.success && resultPagamento.filePath) {
          logSuccess(`Download Pagamento OK: ${resultPagamento.filePath}`);
          hasFiles = true;
          const xmlFilesPagamento = resultPagamento.filePath.split(', ').map((f) => f.trim());
          fileCount += xmlFilesPagamento.length;
        } else if (resultPagamento.success && resultPagamento.noFiles) {
          logger.info(`Pagamento ${periodo}: sem movimento (form abriu, sem download)`);
        } else if (resultPagamento.renderFailed) {
          renderFailures++;
          logger.error(`Pagamento ${periodo}: form NÃO renderizou — NÃO é "sem dados". Possível sessão/instabilidade; pode haver dado faltando.`);
        } else {
          logger.warn(`Falha no download de pagamento: ${resultPagamento.error}`);
        }
        } catch (periodoError) {
          logger.error(`Competência ${periodo} falhou (seguindo p/ próxima): ${periodoError instanceof Error ? periodoError.message : periodoError}`);
        }
      }

      if (renderFailures > 0) {
        logger.error(
          `${company.name}: ${renderFailures} módulo(s) NÃO renderizaram durante a varredura — ` +
            `dados podem estar faltando. Se persistir, a sessão pode ter morrido no meio: ` +
            `rode npm run dev -- --login --company=${company.id} e rode de novo.`
        );
        return { success: false, hasFiles, fileCount };
      }

      return { success: true, hasFiles, fileCount };
    } catch (demoError) {
      logger.error(`Erro ao processar demonstrativos: ${demoError instanceof Error ? demoError.message : demoError}`);
      return { success: false, hasFiles, fileCount };
    }
  }

  /**
   * Obtem empresas a processar baseado no contexto
   */
  async getCompaniesToProcess(): Promise<Company[]> {
    const cliCompanies = parseCliArgs();
    if (cliCompanies !== null && cliCompanies.length > 0) {
      return cliCompanies;
    }
    if (config.isProduction) {
      logger.info('Modo: PRODUCAO - Processando todas as empresas');
      return getConfiguredCompanies();
    }
    logger.info('Modo: DESENVOLVIMENTO - Menu interativo');
    return await showCompanyMenu();
  }

  /**
   * Executa o fluxo principal
   */
  async run(): Promise<void> {
    try {
      loadCompanies();

      const loginMode = process.argv.includes('--login');

      // No modo --login usa as empresas do --company/--all, ou todas as configuradas.
      let companies: Company[];
      if (loginMode) {
        const cli = parseCliArgs();
        companies = cli && cli.length > 0 ? cli : getConfiguredCompanies();
      } else {
        companies = await this.getCompaniesToProcess();
      }

      if (companies.length === 0) {
        logger.warn('Nenhuma empresa para processar. Encerrando.');
        return;
      }

      logHeader(loginMode ? 'MEDISERVICE BOT - LOGIN ASSISTIDO' : 'MEDISERVICE BOT - Iniciando');
      logger.info(`Ambiente: ${config.env}`);
      logger.info(`Empresas: ${companies.map((c) => c.name).join(', ')}`);
      showSeparator();

      if (loginMode) {
        for (const company of companies) {
          await this.loginCompany(company);
        }
        return;
      }

      // Modo normal: uma sessao por empresa, contexto isolado por empresa
      const results: { company: Company; success: boolean; hasFiles: boolean; fileCount: number }[] = [];
      for (let i = 0; i < companies.length; i++) {
        if (i > 0) {
          await new Promise((resolve) => setTimeout(resolve, 5000));
        }
        const company = companies[i];
        let result = await this.processCompany(company);
        await browserManager.close();

        // AUTO-LOGIN: se a sessao esta morta/inexistente, dispara o login
        // AUTOMATICO (headless) e re-tenta UMA vez — em vez de so mandar o
        // usuario rodar --login. Funciona sozinho pra contas sem reCAPTCHA
        // (confirmado pra INEP); se a conta exigir captcha, o login falha aqui
        // e ai sim e preciso rodar --login manualmente (janela visivel) pra
        // essa empresa. Retry unico (sem loop): se apos o login ainda falhar,
        // e problema real (nao sessao).
        if (result.needsLogin) {
          logSection(`${company.name}: sessão morta — tentando login automático (headless)`);
          const logou = await this.loginCompany(company, true);
          if (logou) {
            logger.info(`${company.name}: sessão renovada — re-tentando o download...`);
            result = await this.processCompany(company);
            await browserManager.close();
          } else {
            logger.error(
              `${company.name}: login automático não concluído (provável reCAPTCHA nessa conta). ` +
                `Rode manualmente: npm run dev -- --login --company=${company.id}`
            );
          }
        }

        results.push({ company, ...result });
      }

      showSeparator();
      logHeader('RESUMO DO PROCESSAMENTO');
      const successCount = results.filter((r) => r.success).length;
      const failCount = results.filter((r) => !r.success).length;
      results.forEach(({ company, success, hasFiles, fileCount }) => {
        if (success) {
          const suffix = hasFiles ? ` (${fileCount} arquivo${fileCount > 1 ? 's' : ''})` : ' (sem arquivos)';
          logSuccess(`${company.name}: OK${suffix}`);
        } else {
          logger.error(`${company.name}: FALHOU`);
        }
      });
      showSeparator();
      logger.info(`Total: ${successCount} sucesso, ${failCount} falhas`);
    } catch (error) {
      logger.error(`Erro fatal: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot('error-fatal.png');
    }
  }

  async shutdown(): Promise<void> {
    logger.info('Finalizando bot...');
    await browserManager.close();
    logHeader('MEDISERVICE BOT - Finalizado');
  }
}

// Tratamento de sinais para encerramento gracioso
const bot = new MediserviceBot();

const gracefulShutdown = async (signal: string) => {
  logger.warn(`Recebido ${signal}, finalizando...`);
  await bot.shutdown();
  process.exit(0);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

bot.run()
  .catch((error) => {
    logger.error(`Erro nao tratado: ${error instanceof Error ? error.message : error}`);
  })
  .finally(async () => {
    await bot.shutdown();
  });
