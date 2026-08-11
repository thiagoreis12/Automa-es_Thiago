import { Page } from 'playwright';
import { LoginPage } from '@pages/LoginPage.js';
import { logger } from '@utils/logger.js';
import { retry, sleep } from '@utils/retry.js';
import { browserManager } from '@browser/BrowserManager.js';
import type { Company } from '@config/companies.js';

export interface ILoginService {
  login(company: Company): Promise<boolean>;
}

export class LoginService implements ILoginService {
  private readonly page: Page;
  private readonly loginPage: LoginPage;
  private readonly maxAttempts: number;

  constructor(page: Page, maxAttempts = 3) {
    this.page = page;
    this.loginPage = new LoginPage(page);
    this.maxAttempts = maxAttempts;
  }

  async login(company: Company): Promise<boolean> {
    logger.info(`Iniciando login para: ${company.name}`);

    return retry(
      async () => {
        const success = await this.loginPage.performLogin(company.cnpj, company.password);

        if (!success) {
          await browserManager.screenshot(`login-failed-${company.id}`);
          throw new Error('Login falhou');
        }

        await browserManager.screenshot(`login-success-${company.id}`);
        return true;
      },
      {
        maxAttempts: this.maxAttempts,
        delayMs: 3000,
        context: `Login ${company.name}`,
      }
    );
  }

  async loginWithRetry(company: Company): Promise<boolean> {
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      logger.info(`Tentativa de login ${attempt}/${this.maxAttempts}`);

      try {
        const success = await this.loginPage.performLogin(company.cnpj, company.password);

        if (success) {
          return true;
        }

        if (attempt < this.maxAttempts) {
          logger.warn('Login falhou, recarregando pagina...');
          await this.page.reload();
          await sleep(2000);
        }
      } catch (error) {
        logger.error(`Erro na tentativa ${attempt}: ${error}`);

        if (attempt < this.maxAttempts) {
          await this.page.reload();
          await sleep(2000);
        }
      }
    }

    logger.error('Todas as tentativas de login falharam');
    return false;
  }
}
