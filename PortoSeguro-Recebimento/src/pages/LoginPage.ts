import { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';
import { humanDelay } from '../utils/retry.js';

export class LoginPage extends BasePage {
  private selectors = {
    cpfInput: '#username-signIn-input',
    passwordInput: '#password-singIn-input',
    loginButton: 'button[type="submit"][form="portal-login-service"]',
    errorMessage: '.MuiAlert-message, .error, .alert-danger, .erro',
    loggedInIndicator: '.dashboard, .home, .welcome, .user-menu, [data-testid="logout"]'
  };

  constructor(page: Page) {
    super(page);
  }

  async navigate(): Promise<void> {
    await this.goto(config.urls.login);
    await this.waitForNavigation();
  }

  async fillCredentials(cpf: string, password: string): Promise<void> {
    await humanDelay(1000, 500);
    await this.waitAndType(this.selectors.cpfInput, cpf, { delay: 80 });
    await humanDelay(300, 200);
    await this.waitAndType(this.selectors.passwordInput, password, { delay: 80 });
  }

  async clickLogin(): Promise<void> {
    await humanDelay(300, 200);

    // Cutuca a validacao do Angular: dispara input/change/blur nos campos. Sem
    // isso o botao "Entrar" as vezes fica DESABILITADO (campos "untouched") e o
    // login nunca envia (o form fica visivel ate dar timeout).
    await this.nudgeValidation();

    // Espera o "Entrar" HABILITAR antes de clicar. Se nao habilitar, e sinal de
    // form invalido ou estado quebrado (ex.: conflito de sessao unica) — falha
    // claro para o retry, em vez de clicar num botao morto.
    const enabled = await this.waitForLoginButtonEnabled(10000);
    if (!enabled) {
      throw new Error('Botao "Entrar" nao habilitou (form nao validou / possivel conflito de sessao)');
    }

    await this.page.click(this.selectors.loginButton);
  }

  // Dispara os eventos que o form Angular precisa para reconhecer os valores
  // preenchidos programaticamente e habilitar o submit.
  private async nudgeValidation(): Promise<void> {
    try {
      await this.page.evaluate(
        (sel) => {
          const fire = (el: Element | null) => {
            if (!el) return;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.dispatchEvent(new Event('blur', { bubbles: true }));
          };
          fire(document.querySelector(sel.cpf));
          fire(document.querySelector(sel.pwd));
        },
        { cpf: this.selectors.cpfInput, pwd: this.selectors.passwordInput }
      );
    } catch {
      // ignora — se o evaluate falhar, o waitForLoginButtonEnabled ainda decide
    }
  }

  // Poll ate o botao "Entrar" estar presente, visivel e HABILITADO
  async waitForLoginButtonEnabled(timeoutMs: number): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const btn = this.page.locator(this.selectors.loginButton).first();
        if ((await btn.count()) > 0 && (await btn.isVisible()) && (await btn.isEnabled())) {
          return true;
        }
      } catch {
        // ignora e tenta de novo
      }
      await humanDelay(400, 150);
    }
    return false;
  }

  async hasError(): Promise<boolean> {
    const errorSelectors = this.selectors.errorMessage.split(', ');

    for (const selector of errorSelectors) {
      if (await this.isVisible(selector, 2000)) {
        return true;
      }
    }

    return false;
  }

  async getErrorMessage(): Promise<string | null> {
    const errorSelectors = this.selectors.errorMessage.split(', ');

    for (const selector of errorSelectors) {
      try {
        if (await this.isVisible(selector, 2000)) {
          return await this.getText(selector);
        }
      } catch {
        continue;
      }
    }

    return null;
  }

  async isLoggedIn(timeout: number = 60000): Promise<boolean> {
    const startTime = Date.now();
    const checkInterval = 1000;

    while (Date.now() - startTime < timeout) {
      if (await this.hasError()) {
        return false;
      }

      const currentUrl = await this.getUrl();
      if (!currentUrl.includes('login') && !currentUrl.includes('portal-prestador')) {
        return true;
      }

      const indicatorSelectors = this.selectors.loggedInIndicator.split(', ');
      for (const selector of indicatorSelectors) {
        if (await this.isVisible(selector, 1000)) {
          return true;
        }
      }

      await humanDelay(checkInterval, 200);
    }

    return false;
  }

  updateSelectors(selectors: Partial<typeof this.selectors>): void {
    this.selectors = { ...this.selectors, ...selectors };
  }
}
