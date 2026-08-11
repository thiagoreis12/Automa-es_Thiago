import { Page } from 'playwright';
import { LoginPage } from '../pages/LoginPage.js';
import { ICompany } from '../config/companies.js';
import { logger, createCompanyLogger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';
import { browserManager } from '../browser/BrowserManager.js';

export interface ILoginService {
  login(company: ICompany): Promise<boolean>;
  loginWithRetry(company: ICompany, maxRetries?: number): Promise<boolean>;
}

export class LoginService implements ILoginService {
  private page: Page;
  private loginPage: LoginPage;

  constructor(page: Page) {
    this.page = page;
    this.loginPage = new LoginPage(page);
  }

  public async login(company: ICompany): Promise<boolean> {
    const companyLogger = createCompanyLogger(company.id);

    try {
      companyLogger.info('Iniciando processo de login...');

      // Preenche credenciais
      await this.loginPage.fillCredentials(company);

      // Submete o formulário
      await this.loginPage.submit();

      // Aguarda um pouco para verificar se houve erro
      await sleep(2000);

      // Verifica se houve erro
      if (await this.loginPage.hasError()) {
        const errorMsg = await this.loginPage.getErrorMessage();
        companyLogger.error(`Erro no login: ${errorMsg}`);
        return false;
      }

      companyLogger.info('Login realizado com sucesso!');
      return true;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      companyLogger.error(`Falha no login: ${errorMsg}`);

      // Tira screenshot do erro
      await browserManager.takeScreenshot(`login-error-${company.id}`);

      return false;
    }
  }

  public async loginWithRetry(
    company: ICompany,
    maxRetries: number = 5
  ): Promise<boolean> {
    const companyLogger = createCompanyLogger(company.id);
    const delayBetweenRetries = 15000;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      companyLogger.info(`Tentativa de login ${attempt}/${maxRetries}`);

      const success = await this.login(company);

      if (success) {
        return true;
      }

      if (attempt < maxRetries) {
        companyLogger.warn(
          `Aguardando ${delayBetweenRetries / 1000}s antes da próxima tentativa...`
        );
        await sleep(delayBetweenRetries);
      }
    }

    companyLogger.error(`Todas as ${maxRetries} tentativas de login falharam`);
    return false;
  }
}
