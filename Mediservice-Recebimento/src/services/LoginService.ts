import type { Page } from 'playwright';
import { LoginPage } from '@pages/LoginPage';
import { CaptchaSolver } from './CaptchaSolver.js';
import { logger } from '@utils/logger';
import { retry, RETRY_CONFIG } from '@utils/retry';
import { browserManager } from '@browser/BrowserManager';
import type { Company } from '@config/companies';

interface LoginResult {
  success: boolean;
  error?: string;
}

/**
 * Serviço de login
 */
export class LoginService {
  private loginPage: LoginPage;
  private captchaSolver: CaptchaSolver;

  constructor(page: Page, captchaSolver?: CaptchaSolver) {
    this.loginPage = new LoginPage(page);
    this.captchaSolver = captchaSolver || new CaptchaSolver();
  }

  /**
   * Realiza login com retry automático
   */
  async login(company: Company): Promise<boolean> {
    return retry(
      async () => {
        const result = await this.attemptLogin(company);
        if (!result.success) {
          throw new Error(result.error || 'Login falhou');
        }
        return true;
      },
      { ...RETRY_CONFIG.login, context: `Login ${company.name}` }
    );
  }

  private async attemptLogin(company: Company): Promise<LoginResult> {
    try {
      logger.info(`Iniciando login para: ${company.name}`);

      await this.loginPage.navigate();
      await browserManager.screenshot(`${company.id}-01-login-page.png`);

      const captchaData = await this.loginPage.getCaptchaData();
      const captchaSolution = await this.captchaSolver.solveImageCaptcha(
        captchaData.imageBase64
      );

      const credentials = {
        login: company.login,
        password: company.password
      };

      const success = await this.loginPage.performLogin(
        credentials,
        captchaSolution
      );

      if (success) {
        logger.info(`Login realizado com sucesso para: ${company.name}`);
        await browserManager.screenshot(`${company.id}-02-login-success.png`);
        return { success: true };
      }

      const errorMessage = await this.loginPage.getErrorMessage();
      await browserManager.screenshot(`${company.id}-02-login-error.png`);

      return {
        success: false,
        error: errorMessage || 'Login falhou sem mensagem de erro'
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Erro no login ${company.name}: ${message}`);
      await browserManager.screenshot(`${company.id}-02-login-exception.png`);

      return {
        success: false,
        error: message
      };
    }
  }
}
