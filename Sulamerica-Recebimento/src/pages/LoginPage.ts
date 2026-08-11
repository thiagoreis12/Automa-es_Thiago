import { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '../utils/logger.js';
import { ICompany } from '../config/companies.js';

export class LoginPage extends BasePage {
  private selectors = {
    codeInput: '#code',
    userInput: '#user',
    passwordInput: '#senha',
    submitButton: '#entrarLogin',
    errorMessage: '.error, .alert-danger, .mensagem-erro, .alert',
  };

  constructor(page: Page) {
    super(page);
  }

  public async fillCredentials(company: ICompany): Promise<void> {
    logger.info(`Preenchendo credenciais para ${company.name}...`);

    // Aguarda o formulário carregar
    await this.delay(1000);

    // Preenche código de referência
    await this.waitAndFill(this.selectors.codeInput, company.code);
    logger.debug('Código preenchido');

    await this.delay(300);

    // Preenche usuário
    await this.waitAndFill(this.selectors.userInput, company.user);
    logger.debug('Usuário preenchido');

    await this.delay(300);

    // Preenche senha
    await this.waitAndFill(this.selectors.passwordInput, company.password);
    logger.debug('Senha preenchida');
  }

  public async submit(): Promise<void> {
    logger.info('Submetendo formulário de login...');
    await this.waitAndClick(this.selectors.submitButton);
    await this.waitForNavigation();
  }

  public async hasError(): Promise<boolean> {
    return await this.isVisible(this.selectors.errorMessage, { timeout: 3000 });
  }

  public async getErrorMessage(): Promise<string> {
    if (await this.hasError()) {
      return await this.getText(this.selectors.errorMessage);
    }
    return '';
  }

  public updateSelectors(newSelectors: Partial<typeof this.selectors>): void {
    this.selectors = { ...this.selectors, ...newSelectors };
  }
}
