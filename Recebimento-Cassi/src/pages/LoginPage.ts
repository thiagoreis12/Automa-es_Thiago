import { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';

/**
 * Page Object para a pagina de login do Recebimento-Cassi
 *
 * Fluxo de login:
 * 1. Acessar pagina de login
 * 2. Clicar no botao "Prestador" (data-tipo="3")
 * 3. Preencher CNPJ
 * 4. Clicar em "Autenticar"
 * 5. Preencher senha
 * 6. Clicar em "Entrar"
 */
export class LoginPage extends BasePage {
  // Selectors
  private readonly selectors = {
    // Botao de perfil Prestador
    prestadorButton: 'button.prestador[data-tipo="3"]',

    // Campo CNPJ (campo principal da pagina)
    cnpjInput: '#cpfCnpj',

    // Botao Autenticar
    autenticarButton: '#btnAutenticar',

    // Campo senha (aparece apos autenticar)
    senhaInput: '#senha',

    // Botao Entrar
    entrarButton: '#btnEntrar',

    // Mensagens de erro
    errorMessage: '.alert-danger, .error-message, .text-danger',

    // Indicador de logado (elementos do dashboard pos-login)
    loggedIndicator: '.user-panel, .sidebar-menu, .main-header',
  };

  constructor(page: Page) {
    super(page);
  }

  /**
   * Clica no botao Prestador para selecionar o tipo de acesso
   */
  async selectPrestador(): Promise<void> {
    logger.info('Selecionando perfil Prestador...');
    await this.waitAndClick(this.selectors.prestadorButton);
    await sleep(500);
  }

  /**
   * Preenche o campo CNPJ (remove formatacao e digita caractere por caractere)
   */
  async fillCnpj(cnpj: string): Promise<void> {
    logger.info('Preenchendo CNPJ...');

    // Remove formatacao (pontos, barras, tracos)
    const cnpjClean = cnpj.replace(/\D/g, '');
    logger.debug(`CNPJ limpo: ${cnpjClean}`);

    // Aguarda o campo estar visivel
    await this.page.waitForSelector(this.selectors.cnpjInput, { state: 'visible' });

    // Limpa o campo e digita caractere por caractere
    const input = this.page.locator(this.selectors.cnpjInput);
    await input.clear();
    await input.pressSequentially(cnpjClean, { delay: 50 });

    // Aguarda validacao do CNPJ
    await sleep(500);
  }

  /**
   * Clica no botao Autenticar (aguarda ficar habilitado)
   */
  async clickAutenticar(): Promise<void> {
    logger.info('Clicando em Autenticar...');

    // Aguarda botao ficar habilitado (validacao do CNPJ)
    await this.page.waitForSelector(`${this.selectors.autenticarButton}:not([disabled])`, {
      state: 'visible',
      timeout: 10000,
    });

    await this.waitAndClick(this.selectors.autenticarButton);
    await sleep(1000);
  }

  /**
   * Preenche o campo senha
   */
  async fillSenha(senha: string): Promise<void> {
    logger.info('Preenchendo senha...');
    await this.waitAndFill(this.selectors.senhaInput, senha);
    await sleep(300);
  }

  /**
   * Clica no botao Entrar
   */
  async clickEntrar(): Promise<void> {
    logger.info('Clicando em Entrar...');
    await this.waitAndClick(this.selectors.entrarButton);
    await this.waitForNavigation({ timeout: 30000 });
  }

  /**
   * Verifica se ha mensagem de erro na pagina
   */
  async hasError(): Promise<boolean> {
    return await this.isVisible(this.selectors.errorMessage, 2000);
  }

  /**
   * Retorna a mensagem de erro se houver
   */
  async getErrorMessage(): Promise<string | null> {
    if (await this.hasError()) {
      return await this.getText(this.selectors.errorMessage);
    }
    return null;
  }

  /**
   * Verifica se o login foi bem sucedido
   */
  async isLoggedIn(): Promise<boolean> {
    // Aguarda um pouco para a navegacao completar
    await sleep(2000);

    // Verifica se saiu da pagina de login
    const currentUrl = this.page.url();
    const stillOnLogin = currentUrl.includes('/Login') || currentUrl.includes('/Usuario/Login');

    if (stillOnLogin) {
      logger.debug(`Ainda na pagina de login: ${currentUrl}`);
      return false;
    }

    logger.debug(`URL atual: ${currentUrl}`);

    // Verifica se ha indicador de usuario logado
    return await this.isVisible(this.selectors.loggedIndicator, 10000);
  }

  /**
   * Executa o fluxo completo de login
   */
  async performLogin(cnpj: string, senha: string): Promise<boolean> {
    try {
      // 1. Seleciona Prestador
      await this.selectPrestador();

      // 2. Preenche CNPJ
      await this.fillCnpj(cnpj);

      // 3. Clica em Autenticar
      await this.clickAutenticar();

      // 4. Preenche senha
      await this.fillSenha(senha);

      // 5. Clica em Entrar
      await this.clickEntrar();

      // 6. Verifica resultado
      const error = await this.getErrorMessage();
      if (error) {
        logger.error(`Erro no login: ${error}`);
        return false;
      }

      const loggedIn = await this.isLoggedIn();
      if (loggedIn) {
        logger.info('Login realizado com sucesso!');
      }

      return loggedIn;
    } catch (error) {
      logger.error(`Falha no login: ${error}`);
      await this.screenshot('login-error');
      return false;
    }
  }
}
