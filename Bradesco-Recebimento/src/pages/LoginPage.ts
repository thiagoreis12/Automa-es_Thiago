import { BasePage } from './BasePage.js';
import { ICompany } from '../types';
import { logger } from '@utils/logger';

/**
 * Seletores da pagina de login
 */
const SELECTORS = {
  cpf: '#cpfRefPJ',
  cnpj: '#cnpjRef',
  password: '#senhaRef',
  loginButton: '#btLoginReferenciado',
  errorMessage: '#classeErro',
  recaptchaResponse: '#g-recaptcha-response',
  recaptchaChallengeFrame: 'iframe[src*="recaptcha/api2/bframe"]',
  recaptchaBadge: '.grecaptcha-badge'
} as const;

/**
 * Page Object para a pagina de login do Bradesco-Recebimento Saude
 */
export class LoginPage extends BasePage {
  /**
   * Retorna os seletores (para testes)
   */
  static getSelectors() {
    return SELECTORS;
  }

  /**
   * Preenche o campo CPF
   */
  async fillCpf(cpf: string): Promise<void> {
    logger.info('Aguardando campo CPF...');
    await this.waitAndFill(SELECTORS.cpf, cpf);
    logger.info('CPF preenchido');
  }

  /**
   * Preenche o campo CNPJ
   */
  async fillCnpj(cnpj: string): Promise<void> {
    logger.info('Aguardando campo CNPJ...');
    await this.waitAndFill(SELECTORS.cnpj, cnpj);
    logger.info('CNPJ preenchido');
  }

  /**
   * Preenche o campo senha
   */
  async fillPassword(password: string): Promise<void> {
    logger.info('Aguardando campo Senha...');
    await this.waitAndFill(SELECTORS.password, password);
    logger.info('Senha preenchida');
  }

  /**
   * Preenche todas as credenciais
   */
  async fillCredentials(company: ICompany): Promise<void> {
    await this.fillCpf(company.cpf);
    await this.wait(300 + Math.random() * 200);

    await this.fillCnpj(company.cnpj);
    await this.wait(300 + Math.random() * 200);

    await this.fillPassword(company.password);
  }

  /**
   * Clica no botao de login
   */
  async submitLogin(): Promise<void> {
    logger.info('Aguardando botao Acessar...');
    await this.waitAndClick(SELECTORS.loginButton);
    logger.info('Botao Acessar clicado');
  }

  /**
   * Injeta token do reCAPTCHA resolvido
   */
  async injectRecaptchaToken(token: string): Promise<void> {
    await this.page.evaluate((t: string) => {
      const textarea = document.getElementById('g-recaptcha-response') as HTMLTextAreaElement;
      if (textarea) {
        textarea.value = t;
        textarea.style.display = 'block';
      }
      if ((window as any).recaptchaCallback) {
        (window as any).recaptchaCallback(t);
      }
    }, token);
    logger.info('Token reCAPTCHA injetado');
  }

  /**
   * Verifica se ha desafio de reCAPTCHA visivel
   */
  async hasRecaptchaChallenge(): Promise<boolean> {
    try {
      const challengeFrame = await this.page.$(SELECTORS.recaptchaChallengeFrame);
      if (challengeFrame) {
        const isVisible = await challengeFrame.isVisible();
        if (isVisible) {
          logger.info('Desafio reCAPTCHA detectado (iframe visivel)');
          return true;
        }
      }

      const recaptchaOverlay = await this.page.$(SELECTORS.recaptchaBadge);
      if (recaptchaOverlay) {
        const box = await recaptchaOverlay.boundingBox();
        if (box && box.x > 0) {
          return true;
        }
      }

      return false;
    } catch {
      return false;
    }
  }

  /**
   * Verifica se ha mensagem de erro visivel
   */
  async hasError(): Promise<boolean> {
    try {
      const errorElement = await this.page.$(SELECTORS.errorMessage);
      if (!errorElement) return false;
      return await errorElement.isVisible();
    } catch {
      return false;
    }
  }

  /**
   * Retorna texto do erro se houver
   */
  async getErrorMessage(): Promise<string | null> {
    try {
      const errorElement = await this.page.$(SELECTORS.errorMessage);
      if (!errorElement) return null;
      const isVisible = await errorElement.isVisible();
      if (!isVisible) return null;
      return await errorElement.textContent();
    } catch {
      return null;
    }
  }

  /**
   * Verifica se ainda esta na pagina de login
   */
  isOnLoginPage(): boolean {
    return this.getUrl().includes('login');
  }

  /**
   * Verifica se o login foi bem sucedido
   * Aguarda ate 5 minutos se vir mensagem "Aguarde..."
   */
  async isLoggedIn(): Promise<boolean> {
    // Se ja nao esta na pagina de login, sucesso
    if (!this.isOnLoginPage()) {
      logger.info('Login realizado com sucesso!');
      return true;
    }

    // Verificar se tem mensagem de erro ou "Aguarde..."
    const errorText = await this.getErrorMessage();

    // Se tem "Aguarde...", esperar ate 5 minutos (300 segundos) pela mudanca
    if (errorText && errorText.toLowerCase().includes('aguarde')) {
      logger.info('Detectado "Aguarde...", esperando login completar (ate 5 min)...');

      for (let i = 0; i < 300; i++) {
        await this.wait(1000);

        // Verificar se saiu da pagina de login
        if (!this.isOnLoginPage()) {
          logger.info('Login realizado com sucesso!');
          return true;
        }

        // Verificar se a mensagem mudou
        const newErrorText = await this.getErrorMessage();
        if (!newErrorText || !newErrorText.toLowerCase().includes('aguarde')) {
          // Mensagem sumiu ou mudou - verificar resultado
          if (!this.isOnLoginPage()) {
            logger.info('Login realizado com sucesso!');
            return true;
          }
          if (newErrorText) {
            logger.error(`Erro no login: ${newErrorText}`);
            return false;
          }
          break;
        }
      }

      // Timeout esperando "Aguarde..." - verificar estado final
      if (!this.isOnLoginPage()) {
        logger.info('Login realizado com sucesso!');
        return true;
      }
    }

    // Se tem erro que nao e "Aguarde..."
    if (errorText && !errorText.toLowerCase().includes('aguarde')) {
      logger.error(`Erro no login: ${errorText}`);
      return false;
    }

    return false;
  }

  /**
   * Aguarda a pagina carregar completamente
   */
  async waitForLoad(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
  }

  /**
   * Executa fluxo completo de login (sem captcha)
   */
  async performLogin(company: ICompany): Promise<void> {
    await this.fillCredentials(company);
    await this.wait(500 + Math.random() * 300);
    await this.submitLogin();
    await this.waitForLoad();
    await this.wait(3000);
  }
}
