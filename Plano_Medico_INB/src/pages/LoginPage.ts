import type { Page } from 'playwright';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

export class LoginPage {
  constructor(private page: Page) {}

  async login(): Promise<void> {
    const { usuario, senha } = config.credenciais;
    if (!usuario || !senha) {
      throw new Error('INB_USUARIO e INB_SENHA devem estar definidos no .env');
    }

    logger.info('Acessando portal INB...');
    await this.page.goto(config.loginUrl, { waitUntil: 'domcontentloaded' });
    await this.page.waitForSelector('#UserName', { state: 'visible' });

    await this.page.fill('#UserName', usuario);
    await this.page.fill('#Password', senha);
    await this.page.click('#LoginButton');

    await this.page.waitForURL(/PortalServicosPro\/(Home|Default)/i, { timeout: 60000 }).catch(async () => {
      const url = this.page.url();
      if (url.includes('Login')) {
        throw new Error('Login falhou — ainda na pagina de login');
      }
    });

    logger.info('Login INB realizado com sucesso');
  }
}
