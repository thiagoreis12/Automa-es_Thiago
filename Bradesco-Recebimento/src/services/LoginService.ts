import { Page } from 'playwright';
import { LoginPage } from '@pages/LoginPage';
import { ICompany, ILoginService } from '../types';
import { captchaSolver } from './CaptchaSolver.js';
import { config } from '../config';
import { logger } from '@utils/logger';
import { sleep } from '@utils/retry';
import { browserManager } from '../browser/BrowserManager.js';

/**
 * Normaliza texto (minusculo, sem acentos) para comparacao robusta
 */
function normalizar(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/**
 * Indica se a mensagem de erro do portal e PERMANENTE (nao adianta repetir e,
 * pior, repetir leva ao bloqueio da conta). Ex.: credenciais invalidas, conta
 * bloqueada, tentativas excedidas. Erros como "Servico indisponivel" NAO sao
 * permanentes (transitorios -> pode repetir).
 */
export function isPermanentLoginError(msg: string): boolean {
  const n = normalizar(msg);
  return (
    n.includes('dados invalid') ||
    n.includes('bloquead') ||
    n.includes('excedid') ||
    (n.includes('senha') && (n.includes('incorret') || n.includes('invalid')))
  );
}

/**
 * Servico de autenticacao
 * Gerencia o fluxo de login incluindo resolucao de captcha
 */
export class LoginService implements ILoginService {
  private readonly maxAttempts: number;
  private readonly retryDelayMs: number;

  constructor(
    maxAttempts: number = parseInt(process.env.LOGIN_MAX_ATTEMPTS || '5', 10),
    retryDelayMs: number = 15000
  ) {
    this.maxAttempts = Number.isFinite(maxAttempts) && maxAttempts > 0 ? maxAttempts : 5;
    this.retryDelayMs = retryDelayMs;
  }

  /**
   * Resolve reCAPTCHA usando Capsolver
   */
  async solveRecaptcha(): Promise<string | null> {
    try {
      logger.info('Verificando reCAPTCHA...');
      return await captchaSolver.solveRecaptchaV2(
        config.urls.login,
        config.recaptcha.siteKey,
        config.recaptcha.isInvisible
      );
    } catch (error) {
      logger.error(`Erro ao resolver reCAPTCHA: ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }

  /**
   * Realiza login com a empresa especificada
   */
  async login(page: Page, company: ICompany): Promise<boolean> {
    // Validar credenciais
    if (!company.cpf || !company.cnpj || !company.password) {
      logger.error(`Credenciais nao configuradas para ${company.name}. Verifique o arquivo .env`);
      return false;
    }

    logger.info(`Realizando login: ${company.name}...`);

    const loginPage = new LoginPage(page);

    try {
      // Preencher credenciais
      await loginPage.fillCredentials(company);
      await sleep(500 + Math.random() * 300);

      // Resolver reCAPTCHA
      const recaptchaToken = await this.solveRecaptcha();

      if (recaptchaToken) {
        await loginPage.injectRecaptchaToken(recaptchaToken);
      }

      // Submeter login
      await loginPage.submitLogin();
      await loginPage.waitForLoad();
      await sleep(3000);

      // Verificar se apareceu desafio de reCAPTCHA apos clique
      const hasChallenge = await loginPage.hasRecaptchaChallenge();
      if (hasChallenge) {
        logger.info('Desafio reCAPTCHA detectado apos clique, resolvendo...');
        const newToken = await this.solveRecaptcha();
        if (newToken) {
          await loginPage.injectRecaptchaToken(newToken);
          await loginPage.submitLogin();
          await loginPage.waitForLoad();
          await sleep(3000);
        }
      }

      // Screenshot apos login
      await browserManager.screenshot(`after-login-${company.id}.png`);

      const currentUrl = page.url();
      logger.info(`URL apos login: ${currentUrl}`);

      return true;
    } catch (error) {
      logger.error(`Erro no login: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot(`login-error-${company.id}.png`);
      return false;
    }
  }

  /**
   * Verifica se o login foi bem sucedido
   */
  async isLoggedIn(page: Page): Promise<boolean> {
    const loginPage = new LoginPage(page);
    return await loginPage.isLoggedIn();
  }

  /**
   * Realiza login com retry
   */
  async loginWithRetry(page: Page, company: ICompany): Promise<boolean> {
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      logger.info(`Tentativa de login ${attempt}/${this.maxAttempts}`);

      await this.login(page, company);
      const loggedIn = await this.isLoggedIn(page);

      if (loggedIn) {
        logger.info('='.repeat(50));
        logger.info(`${company.name} - Login concluido com sucesso!`);
        logger.info('='.repeat(50));
        return true;
      }

      // Guard anti-bloqueio: em erro PERMANENTE (credenciais invalidas / conta
      // bloqueada / tentativas excedidas) NAO repetir — repetir so agrava e pode
      // bloquear a conta no portal.
      const erroPortal = await new LoginPage(page).getErrorMessage();
      if (erroPortal && isPermanentLoginError(erroPortal)) {
        logger.error(
          `${company.name} - Erro permanente no login: "${erroPortal.trim()}". ` +
            `Abortando SEM novas tentativas (protege a conta contra bloqueio). ` +
            `Verifique as credenciais em companies.local.json.`
        );
        await browserManager.screenshot(`login-permanent-error-${company.id}.png`);
        return false;
      }

      if (attempt < this.maxAttempts) {
        const delaySeconds = this.retryDelayMs / 1000;
        logger.warn(`Login falhou. Tentando novamente em ${delaySeconds} segundos...`);
        await browserManager.screenshot(`login-failed-${company.id}-attempt-${attempt}.png`);
        await sleep(this.retryDelayMs);

        // Recarregar pagina de login
        await browserManager.navigateTo(config.urls.login);
        await page.waitForLoadState('domcontentloaded');
      }
    }

    logger.error(`${company.name} - Falha no login apos ${this.maxAttempts} tentativas`);
    await browserManager.screenshot(`login-failed-${company.id}-final.png`);
    return false;
  }
}
