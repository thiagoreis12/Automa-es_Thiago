import { BasePage } from './BasePage.js';
import { browserConfig, urls } from '@config/index.js';

export class LoginPage extends BasePage {
  private readonly usuarioInput = '#usuario';
  private readonly senhaInput = '#senha';
  private readonly submitButton = '#login-submit';
  // Elemento que so existe apos o login (topo do portal ja autenticado).
  private readonly loggedInMarker = '#header_logo_topdown';

  async goto(): Promise<void> {
    await this.page.goto(urls.login, { waitUntil: 'domcontentloaded' });
  }

  async isOnLoginPage(): Promise<boolean> {
    return this.page.locator(this.usuarioInput).isVisible().catch(() => false);
  }

  async login(usuario: string, senha: string): Promise<void> {
    await this.waitVisible(this.usuarioInput);
    // O campo tem text-transform: uppercase apenas visual; garantimos o
    // valor real em maiusculas, ja que o portal costuma exigir isso no login.
    await this.page.fill(this.usuarioInput, usuario.toUpperCase());
    await this.page.fill(this.senhaInput, senha);
    await this.page.click(this.submitButton);
  }

  async waitLoginResult(): Promise<'success' | 'failure'> {
    try {
      await this.page
        .locator(this.loggedInMarker)
        .waitFor({ state: 'visible', timeout: browserConfig.timeout });
      return 'success';
    } catch {
      // O campo #usuario ja esta visivel na tela de login antes do submit;
      // nao usar Promise.race com ele, senao "failure" ganha instantaneamente.
      return 'failure';
    }
  }
}
