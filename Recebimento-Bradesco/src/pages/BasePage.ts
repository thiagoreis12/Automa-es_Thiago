import { Page } from 'playwright';
import { logger } from '@utils/logger';
import { sleep } from '@utils/retry';

/**
 * Classe base para Page Objects
 * Encapsula operacoes comuns de interacao com paginas
 */
export abstract class BasePage {
  protected page: Page;
  protected defaultTimeout: number = 10000;

  constructor(page: Page) {
    this.page = page;
  }

  /**
   * Aguarda elemento e clica
   */
  async waitAndClick(selector: string, options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout ?? this.defaultTimeout;
    await this.page.waitForSelector(selector, { timeout });
    await this.page.click(selector);
    logger.debug(`Clicou em: ${selector}`);
  }

  /**
   * Aguarda elemento, limpa e preenche
   */
  async waitAndFill(selector: string, value: string, options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout ?? this.defaultTimeout;
    await this.page.waitForSelector(selector, { timeout });
    await this.page.click(selector);
    await this.page.fill(selector, value);
    logger.debug(`Preencheu ${selector} com valor`);
  }

  /**
   * Aguarda elemento e retorna texto
   */
  async getText(selector: string, options?: { timeout?: number }): Promise<string> {
    const timeout = options?.timeout ?? this.defaultTimeout;
    await this.page.waitForSelector(selector, { timeout });
    return await this.page.textContent(selector) || '';
  }

  /**
   * Verifica se elemento existe e esta visivel
   */
  async isVisible(selector: string): Promise<boolean> {
    try {
      const element = await this.page.$(selector);
      if (!element) return false;
      return await element.isVisible();
    } catch {
      return false;
    }
  }

  /**
   * Retorna URL atual
   */
  getUrl(): string {
    return this.page.url();
  }

  /**
   * Retorna titulo da pagina
   */
  async getTitle(): Promise<string> {
    return await this.page.title();
  }

  /**
   * Aguarda um tempo (para operacoes que precisam de delay)
   */
  async wait(ms: number): Promise<void> {
    await sleep(ms);
  }

  /**
   * Executa JavaScript na pagina
   */
  async evaluate<T>(script: string | (() => T)): Promise<T> {
    return await this.page.evaluate(script);
  }

  /**
   * Retorna a Page do Playwright
   */
  getPage(): Page {
    return this.page;
  }
}
