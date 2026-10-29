import type { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { config } from '@config/index.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';

export class LoginPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  private readonly selectors = {
    login: '#txtCpfCnpj',
    password: '#txtSenha',
    acessar: 'button[type="submit"]:has-text("Acessar")',
    recaptchaMsg: '#recaptcha_msg',
    fecharAviso: '.modal.show button.btn-close',
  };

  /** O login usa reCAPTCHA v3 invisivel: enviar antes dele carregar volta para a tela de login. */
  private async aguardarRecaptcha(): Promise<void> {
    await this.page
      .waitForFunction('typeof window.grecaptcha !== "undefined" && typeof window.grecaptcha.execute === "function"', null, {
        timeout: 30000,
      })
      .catch(() => logger.warn('reCAPTCHA nao confirmou carregamento em 30s'));
    await sleep(1500);
  }

  async performLogin(login: string, password: string, tentativas = 3): Promise<boolean> {
    for (let t = 1; t <= tentativas; t++) {
      try {
        if (t > 1) {
          logger.warn(`Nova tentativa de login (${t}/${tentativas})...`);
          await this.page.goto(config.urls.login, { waitUntil: 'domcontentloaded', timeout: 90000 });
        }
        await this.aguardarRecaptcha();
        await this.waitAndFill(this.selectors.login, login.replace(/\D/g, ''));
        await this.waitAndFill(this.selectors.password, password);
        await this.page.locator(this.selectors.acessar).first().click();

        await this.page
          .waitForURL((url) => !url.pathname.includes('/login/'), { timeout: 30000 })
          .catch(() => {});

        if (!this.page.url().includes('/login/')) {
          logger.info('Login realizado com sucesso!');
          return true;
        }

        const msg = await this.page
          .locator('.alert-div:visible, .alert:visible, .swal2-html-container:visible')
          .allInnerTexts()
          .catch(() => []);
        logger.warn(`Ainda na tela de login. Mensagens: ${msg.filter(Boolean).join(' | ') || '(nenhuma)'}`);
      } catch (error) {
        logger.warn(`Erro no login: ${error instanceof Error ? error.message : error}`);
      }
      await sleep(3000);
    }
    return false;
  }

  async fecharAvisos(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      const btn = this.page.locator(this.selectors.fecharAviso).first();
      if (!(await btn.isVisible().catch(() => false))) {
        await sleep(800);
        if (!(await btn.isVisible().catch(() => false))) return;
      }
      logger.info('Fechando aviso...');
      await btn.click().catch(() => {});
      await sleep(800);
    }
  }
}
