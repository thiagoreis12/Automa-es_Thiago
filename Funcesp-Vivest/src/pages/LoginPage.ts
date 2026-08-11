import type { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';

export class LoginPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  private readonly selectors = {
    tipoAcesso: 'select#tipo-acesso-entry, select[name="tipoAcesso"], select.form-control',
    login: '#login-entry',
    password: '#password-entry',
    entrar: '#BtnEntrar',
    twoFactorModal: '.modal.in, .modal.show',
  };

  async selectPrestadorPj(): Promise<void> {
    const select = this.page.locator(this.selectors.tipoAcesso).first();
    if (await select.count()) {
      logger.info('Selecionando tipo de acesso Prestador PJ...');
      await select.selectOption({ label: 'Prestador PJ' }).catch(async () => {
        const options = await select.locator('option').allTextContents();
        const index = options.findIndex((text) => /prestador pj/i.test(text));
        if (index >= 0) await select.selectOption({ index });
      });
      await sleep(500);
    }
  }

  async performLogin(login: string, password: string): Promise<boolean> {
    try {
      await this.selectPrestadorPj();
      await this.waitAndFill(this.selectors.login, login.replace(/\D/g, ''));
      await this.waitAndFill(this.selectors.password, password);
      await this.waitAndClick(this.selectors.entrar);
      await this.page.waitForLoadState('domcontentloaded');
      await sleep(2000);

      if (await this.isVisible(this.selectors.twoFactorModal, 3000)) {
        logger.warn('Verificacao em duas etapas detectada — conclua manualmente na janela (ate 3 min)...');
        const inicio = Date.now();
        while (Date.now() - inicio < 180_000) {
          if (!this.page.url().includes('/Logon')) break;
          await sleep(2000);
        }
      }

      const ok = !this.page.url().includes('/Logon');
      if (ok) logger.info('Login realizado com sucesso!');
      return ok;
    } catch (error) {
      logger.error(`Falha no login: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }
}
