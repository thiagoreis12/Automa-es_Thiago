import type { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger';
import { openCredenciadoLogin } from '@utils/openCredenciadoLogin.js';
import * as fs from 'fs';
import * as path from 'path';

interface Credentials {
  login: string;
  password: string;
}

interface CaptchaData {
  imageBase64: string;
}

const SELECTORS = {
  loginInput: 'input[formcontrolname="dsLogin"]',
  passwordInput: 'input[formcontrolname="dsSenha"]',
  captchaImage: 'img[width="250px"]',
  captchaInput: 'input[formcontrolname="dsCaptcha"]',
  submitButton: 'button.bs-button--secondary',
  errorMessage: '.bs-alert--error, .alert-danger, .bs-alert'
};

/**
 * Page Object para página de login do Mediservice-Recebimento
 */
export class LoginPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigate(): Promise<void> {
    logger.info('Navegando para página de login...');
    await openCredenciadoLogin(this.page);
    await this.waitForLoginForm();
  }

  async waitForLoginForm(): Promise<void> {
    // Aguarda o app Angular carregar
    await this.page.waitForSelector('login-credenciado-app', { timeout: this.timeout });
    // Aguarda o formulário de login
    await this.page.waitForSelector(SELECTORS.loginInput, { timeout: this.timeout });
    // Aguarda a imagem do captcha aparecer
    await this.page.waitForSelector(SELECTORS.captchaImage, { timeout: this.timeout });
    logger.debug('Formulário de login carregado');
  }

  async fillLogin(login: string): Promise<void> {
    await this.waitAndFill(SELECTORS.loginInput, login);
    logger.info('Login preenchido');
  }

  async fillPassword(password: string): Promise<void> {
    await this.waitAndFill(SELECTORS.passwordInput, password);
    logger.info('Senha preenchida');
  }

  async fillCredentials(credentials: Credentials): Promise<void> {
    await this.fillLogin(credentials.login);
    await this.fillPassword(credentials.password);
  }

  async getCaptchaData(): Promise<CaptchaData> {
    logger.info('Obtendo imagem do captcha...');

    await this.page.waitForSelector(SELECTORS.captchaImage, {
      timeout: this.timeout
    });

    const imageSrc = await this.getAttribute(SELECTORS.captchaImage, 'src');

    if (!imageSrc) {
      throw new Error('Não foi possível obter imagem do captcha');
    }

    const base64Data = imageSrc.replace(/^data:image\/\w+;base64,/, '');

    // Salva imagem para debug
    try {
      const debugDir = path.join(process.cwd(), 'screenshots');
      if (!fs.existsSync(debugDir)) fs.mkdirSync(debugDir, { recursive: true });
      fs.writeFileSync(path.join(debugDir, 'last-captcha.png'), Buffer.from(base64Data, 'base64'));
    } catch { /* ignora */ }

    return { imageBase64: base64Data };
  }

  async fillCaptcha(solution: string): Promise<void> {
    await this.waitAndFill(SELECTORS.captchaInput, solution);
    logger.info('Captcha preenchido');
  }

  async clickSubmit(): Promise<void> {
    // Aguarda botão ficar habilitado (Angular habilita após validar form)
    await this.page.waitForSelector(
      `${SELECTORS.submitButton}:not([disabled])`,
      { timeout: this.timeout }
    );
    await this.waitAndClick(SELECTORS.submitButton);
    logger.info('Botão de login clicado');
  }

  async hasError(): Promise<boolean> {
    return this.isVisible(SELECTORS.errorMessage);
  }

  async getErrorMessage(): Promise<string | null> {
    if (await this.hasError()) {
      return this.getText(SELECTORS.errorMessage);
    }
    return null;
  }

  async isLoginSuccessful(): Promise<boolean> {
    const currentUrl = this.getCurrentUrl();
    logger.debug(`URL atual: ${currentUrl}`);
    const success = !currentUrl.includes('/login');
    if (!success) {
      logger.warn('Ainda na página de login após submit');
      // Tenta capturar qualquer texto de erro visível
      try {
        const pageText = await this.page.locator('body').innerText();
        if (pageText.toLowerCase().includes('erro') ||
            pageText.toLowerCase().includes('inválido') ||
            pageText.toLowerCase().includes('incorreto')) {
          const errorLines = pageText.split('\n').filter(line =>
            line.toLowerCase().includes('erro') ||
            line.toLowerCase().includes('inválido') ||
            line.toLowerCase().includes('incorreto')
          );
          if (errorLines.length > 0) {
            logger.error(`Possível erro na página: ${errorLines[0].trim()}`);
          }
        }
      } catch {
        // Ignora erro ao tentar capturar texto
      }
    }
    return success;
  }

  async performLogin(
    credentials: Credentials,
    captchaSolution: string
  ): Promise<boolean> {
    const urlAntes = this.getCurrentUrl();

    await this.fillCredentials(credentials);
    await this.fillCaptcha(captchaSolution);
    await this.clickSubmit();

    // Aguarda um pouco para a página processar
    await this.page.waitForTimeout(3000);

    const urlDepois = this.getCurrentUrl();
    logger.debug(`URL antes: ${urlAntes}`);
    logger.debug(`URL depois: ${urlDepois}`);

    // Se a URL mudou, login foi bem sucedido
    if (urlDepois !== urlAntes && !urlDepois.includes('/login')) {
      logger.info('Login bem sucedido - URL mudou');
      return true;
    }

    // Verifica se há mensagem de erro
    if (await this.hasError()) {
      const error = await this.getErrorMessage();
      if (error && error.trim()) {
        logger.error(`Erro no login: ${error}`);
      }
      return false;
    }

    return this.isLoginSuccessful();
  }
}
