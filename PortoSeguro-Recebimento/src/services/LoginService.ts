import { Page } from 'playwright';
import { LoginPage } from '../pages/LoginPage.js';
import { SelectProviderPage } from '../pages/SelectProviderPage.js';
import logger from '../utils/logger.js';
import { sleep, RETRY_CONFIG, humanDelay } from '../utils/retry.js';
import browserManager from '../browser/BrowserManager.js';
import type { LoginResult, Company } from '../types/index.js';

export class LoginService {
  private page: Page;
  private loginPage: LoginPage;
  private selectProviderPage: SelectProviderPage;
  private maxAttempts: number;
  private retryDelay: number;

  constructor(page: Page) {
    this.page = page;
    this.loginPage = new LoginPage(page);
    this.selectProviderPage = new SelectProviderPage(page);
    this.maxAttempts = RETRY_CONFIG.login.maxAttempts;
    this.retryDelay = RETRY_CONFIG.login.delayMs;
  }

  async login(company: Company): Promise<LoginResult> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {

      try {
        // Modal de sessao unica ("Novo acesso detectado") — dispensa se aparecer.
        await this.tratarNovoAcesso();

        // Ja logado? So considera sucesso se CONFIRMAR o portal de verdade — nao
        // basta o campo de CPF ter sumido (uma pagina EM BRANCO tambem nao tem o
        // campo e antes virava falso "ja logado" que quebrava tudo em silencio).
        if (attempt > 1) {
          const estado = await this.estadoDaPagina();
          if (estado === 'portal') {
            logger.info(`Ja esta logado: ${company.name}`);
            return { success: true, message: 'Already logged in' };
          }
          if (estado === 'provider') {
            await this.selecionarPrestador(company);
            if (await this.aguardarPortal(15000)) {
              logger.info(`Login OK (prestador selecionado): ${company.name}`);
              return { success: true, message: 'Provider selected' };
            }
          }
          // estado 'login' / 'unknown' / 'novo-acesso' -> refaz o login abaixo
        }

        // Navigate to login page
        logger.info('Acessando portal Porto Seguro...');
        await this.loginPage.navigate();
        await this.tratarNovoAcesso();

        // Fill credentials
        logger.info('Preenchendo credenciais...');
        await this.loginPage.fillCredentials(company.login, company.password);

        // Click login (espera o "Entrar" habilitar; lanca se nao habilitar)
        logger.info('Enviando login...');
        await this.loginPage.clickLogin();

        // Aguarda o campo de login sumir (indica que logou) ou erro aparecer
        const loginSuccess = await this.waitForLoginResult(15000);
        if (!loginSuccess) {
          throw new Error('Login timeout - formulario de login ainda visivel');
        }

        logger.info('Login detectado, verificando pagina...');
        await humanDelay(2000, 1000);
        await this.tratarNovoAcesso();

        // Seleciona prestador se cair na tela de selecao
        if (await this.selectProviderPage.isProviderSelectionPage()) {
          await this.selecionarPrestador(company);
          await humanDelay(1500, 500);
        }

        // CONFIRMA que chegou no portal (nao pagina branca/login). Sem isso o bot
        // seguiria "logado" numa pagina vazia e falharia depois sem explicacao.
        const chegouPortal = await this.aguardarPortal(15000);
        if (!chegouPortal) {
          const est = await this.estadoDaPagina();
          throw new Error(`Nao confirmou o portal apos login (estado: ${est}) — pagina em branco/inesperada`);
        }

        logger.info(`Login OK: ${company.name}`);
        return { success: true, message: 'Login completed successfully' };

      } catch (error) {
        lastError = error as Error;
        logger.error(`Login falhou (tentativa ${attempt}): ${lastError.message}`);
        await browserManager.screenshot(`login-error-${company.id}-attempt-${attempt}`);

        if (attempt < this.maxAttempts) {
          await sleep(this.retryDelay);
        }
      }
    }

    return {
      success: false,
      message: `Login failed after ${this.maxAttempts} attempts`,
      error: lastError || undefined
    };
  }

  /**
   * Identifica o estado atual da pagina do portal:
   *  - 'novo-acesso' modal de sessao unica
   *  - 'login'       form de login (campo CPF visivel)
   *  - 'provider'    tela de selecao de prestador
   *  - 'portal'      dentro do portal (menu Faturamento visivel)
   *  - 'unknown'     nenhum dos acima (ex.: pagina em branco / erro)
   */
  private async estadoDaPagina(): Promise<'novo-acesso' | 'login' | 'provider' | 'portal' | 'unknown'> {
    const visivel = (sel: string) => this.page.locator(sel).first().isVisible().catch(() => false);

    if (await visivel('text=Novo acesso detectado')) return 'novo-acesso';
    if (await visivel('#username-signIn-input')) return 'login';

    try {
      const url = this.page.url();
      if (url.includes('selecionar-prestador')) return 'provider';
    } catch { /* ignore */ }
    if (await visivel('.mui-3ah8p9')) return 'provider';

    if (await visivel('text=Faturamento')) return 'portal';

    return 'unknown';
  }

  // Dispensa o modal "Novo acesso detectado" (conflito de sessao unica). Retorna
  // true se o modal estava presente.
  private async tratarNovoAcesso(): Promise<boolean> {
    const presente = await this.page
      .locator('text=Novo acesso detectado')
      .first()
      .isVisible()
      .catch(() => false);
    if (!presente) return false;

    logger.warn('Login: modal "Novo acesso detectado" (conflito de sessao unica) — dispensando para refazer login...');
    const btn = this.page.locator('button:has-text("Entendi"), button:has-text("fazer login")').first();
    await btn.click({ timeout: 5000 }).catch(() => {});
    await humanDelay(2000, 500);
    return true;
  }

  // Seleciona o prestador configurado (ou o primeiro). Lanca se nao conseguir.
  private async selecionarPrestador(company: Company): Promise<void> {
    const providers = await this.selectProviderPage.getAvailableProviders();
    logger.info(`Prestadores disponiveis: ${providers.length}`);
    providers.forEach((p) => logger.info(`  - ${p.code}: ${p.name}`));

    if (company.providerCode) {
      logger.info(`Selecionando prestador ${company.providerCode}...`);
      const selected = await this.selectProviderPage.selectProviderByCode(company.providerCode);
      if (!selected) {
        throw new Error(`Could not select provider with code: ${company.providerCode}`);
      }
    } else if (providers.length > 0) {
      logger.warn('No provider code configured, selecting first available');
      await this.selectProviderPage.selectProviderByCode(providers[0].code);
    }
  }

  // Poll ate confirmar o portal ('portal'). Aborta cedo se voltar para
  // 'login'/'novo-acesso'.
  private async aguardarPortal(timeoutMs: number): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const est = await this.estadoDaPagina();
      if (est === 'portal') return true;
      if (est === 'login' || est === 'novo-acesso') return false;
      await humanDelay(700, 200);
    }
    return false;
  }

  /**
   * Aguarda o campo de login sumir (sucesso) ou erro aparecer (falha).
   * O portal Porto Seguro nao redireciona apos login - carrega o dashboard na mesma URL.
   */
  private async waitForLoginResult(timeout: number): Promise<boolean> {
    const start = Date.now();
    const cpfSelector = '#username-signIn-input';
    const errorSelector = '.MuiAlert-message, .error, .alert-danger';

    while (Date.now() - start < timeout) {
      // Se apareceu erro, login falhou
      try {
        const errorVisible = await this.page.locator(errorSelector).first().isVisible();
        if (errorVisible) return false;
      } catch { /* ignore */ }

      // Se o campo de CPF sumiu, login funcionou
      try {
        const cpfVisible = await this.page.locator(cpfSelector).isVisible();
        if (!cpfVisible) return true;
      } catch {
        // Se deu erro ao buscar o campo, provavelmente a pagina mudou (login ok)
        return true;
      }

      await humanDelay(500, 200);
    }

    return false;
  }

  updateSelectors(selectors: Record<string, string>): void {
    this.loginPage.updateSelectors(selectors);
  }
}
