import type { Page } from 'playwright';
import { LoginPage } from '@pages/LoginPage.js';
import { loginConfig } from '@config/index.js';
import { logger } from '@utils/logger.js';
import type { Company } from '@config/companies.js';

export class LoginService {
  constructor(private readonly page: Page) {}

  /**
   * Faz login no portal. Diferente de um erro transiente de rede, uma
   * combinacao invalida de usuario/senha NAO deve ser retentada
   * indefinidamente (risco de bloqueio de conta) - paramos apos
   * `LOGIN_MAX_ATTEMPTS` tentativas e falhamos definitivamente.
   */
  async login(company: Company): Promise<void> {
    const loginPage = new LoginPage(this.page);

    for (let attempt = 1; attempt <= loginConfig.maxAttempts; attempt++) {
      logger.info(`[${company.id}] Tentativa de login ${attempt}/${loginConfig.maxAttempts}`);

      await loginPage.goto();
      await loginPage.login(company.usuario, company.senha);

      const result = await loginPage.waitLoginResult();
      if (result === 'success') {
        logger.info(`[${company.id}] Login realizado com sucesso`);
        return;
      }

      logger.warn(`[${company.id}] Login falhou (tentativa ${attempt})`);
    }

    throw new Error(
      `[${company.id}] Nao foi possivel logar apos ${loginConfig.maxAttempts} tentativas. ` +
        'Verifique usuario/senha antes de tentar novamente para evitar bloqueio da conta.'
    );
  }
}
