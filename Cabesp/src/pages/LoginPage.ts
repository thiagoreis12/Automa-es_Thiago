import type { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

export class LoginPage extends BasePage {
  private readonly selectors = {
    usuario: '#Usuario',
    senha: '#Password',
    entrar: '#btnclick',
    credenciados: 'a[href="/FuncionalidadePa/CredenciadoMenu"]',
  };

  constructor(page: Page) {
    super(page);
  }

  /**
   * login.cabesp.com.br redireciona para a home institucional (www.cabesp.com.br) quando
   * nao ha sessao OIDC ainda — o formulario real so aparece depois de clicar em "Credenciados".
   */
  private async garantirFormularioLogin(): Promise<void> {
    if (await this.isVisible(this.selectors.usuario, 3000)) return;

    const credLink = this.page.locator('a').filter({ hasText: /credenciad/i }).first();
    if (await credLink.isVisible().catch(() => false)) {
      logger.info('Home institucional detectada — clicando em "Credenciados" para chegar no login...');
      await Promise.all([
        this.page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {}),
        credLink.click(),
      ]);
      await sleep(1500);
    }
  }

  async performLogin(usuario: string, senha: string): Promise<boolean> {
    try {
      await this.garantirFormularioLogin();
      logger.info('Preenchendo credenciais...');
      await this.waitAndFill(this.selectors.usuario, usuario);
      await this.waitAndFill(this.selectors.senha, senha);
      await sleep(300);

      await this.page.locator(this.selectors.entrar).click();

      await Promise.race([
        this.page.waitForURL((u) => !/\/login/i.test(u.pathname), { timeout: 25000 }),
        this.page.waitForSelector(this.selectors.usuario, { state: 'hidden', timeout: 25000 }),
      ]).catch(() => {});
      await this.page.waitForLoadState('domcontentloaded').catch(() => {});
      await sleep(1500);

      const stillLogin = await this.isVisible(this.selectors.usuario, 2000);
      if (stillLogin) {
        logger.error('Login falhou — ainda na tela de autenticacao');
        return false;
      }

      logger.info('Login OK');
      await this.dismissOverlays();
      return true;
    } catch (error) {
      logger.error(`Erro no login: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }

  /** Clica em "Credenciados" para entrar na area do prestador. */
  async abrirAreaCredenciados(): Promise<void> {
    await this.dismissOverlays();
    const link = this.page.locator(this.selectors.credenciados).first();
    if (await link.isVisible().catch(() => false)) {
      logger.info('Abrindo area de Credenciados...');
      await Promise.all([
        this.page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {}),
        link.click(),
      ]);
      await sleep(1500);
      await this.dismissOverlays();
    } else {
      logger.warn('Link "Credenciados" nao visivel — seguindo (pode ja estar na area correta)');
    }
  }
}
