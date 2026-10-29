import type { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';

export class LoginPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  private readonly selectors = {
    login: '#login, input[name="j_username"]',
    password: '#password, input[name="j_password"]',
    entrar: '#submitForm, input[value="Entrar"]',
  };

  async performLogin(login: string, password: string): Promise<boolean> {
    try {
      await this.waitAndFill(this.selectors.login, login);
      await this.waitAndFill(this.selectors.password, password);
      await this.waitAndClick(this.selectors.entrar);
      await this.page.waitForLoadState('domcontentloaded');
      await sleep(2000);

      const stillOnLogin =
        (await this.page.locator(this.selectors.login).isVisible().catch(() => false)) &&
        this.page.url().includes('Logar.do');

      if (stillOnLogin) {
        logger.error('Ainda na tela de login apos Entrar');
        return false;
      }

      logger.info('Login realizado com sucesso!');
      return true;
    } catch (error) {
      logger.error(`Falha no login: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }

  /** Fecha avisos comuns pos-login (sessao unica LGPD + comunicados). */
  async dismissPostLoginDialogs(): Promise<void> {
    for (let i = 0; i < 8; i++) {
      const euEntendi = this.page
        .locator('button, input[type="button"], a')
        .filter({ hasText: /eu entendi/i })
        .first();
      if (await euEntendi.isVisible().catch(() => false)) {
        logger.info('Fechando aviso de sessao (Eu entendi)...');
        await euEntendi.click({ force: true });
        await sleep(900);
        continue;
      }

      // Preferir o botao Fechar do dialog jQuery UI visivel (topo)
      const dialog = this.page.locator('.ui-dialog:visible').last();
      if (await dialog.isVisible().catch(() => false)) {
        const fecharNoDialog = dialog
          .locator('button, input[type="button"], a')
          .filter({ hasText: /^fechar$/i })
          .first();
        if (await fecharNoDialog.count()) {
          logger.info('Fechando comunicado (Fechar no dialog)...');
          await fecharNoDialog.click({ force: true });
          await sleep(900);
          continue;
        }

        const x = dialog.locator('.ui-dialog-titlebar-close, a.ui-dialog-titlebar-close').first();
        if (await x.isVisible().catch(() => false)) {
          logger.info('Fechando comunicado (X do dialog)...');
          await x.click({ force: true });
          await sleep(900);
          continue;
        }
      }

      const fecharQualquer = this.page
        .locator('button, input[type="button"]')
        .filter({ hasText: /^fechar$/i })
        .last();
      if (await fecharQualquer.isVisible().catch(() => false)) {
        logger.info('Fechando comunicado (Fechar)...');
        await fecharQualquer.click({ force: true });
        await sleep(900);
        continue;
      }

      break;
    }
  }
}
