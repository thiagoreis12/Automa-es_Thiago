import type { Page } from 'playwright';
import { config } from '@config/index';
import { logger } from '@utils/logger';

/**
 * Classe base abstrata para Page Object Model
 */
export abstract class BasePage {
  protected page: Page;
  protected timeout: number;

  protected constructor(page: Page) {
    this.page = page;
    this.timeout = config.browser.timeout;
  }

  async waitAndClick(selector: string): Promise<void> {
    await this.page.waitForSelector(selector, { timeout: this.timeout });
    await this.page.click(selector);
    logger.debug(`Clicou em: ${selector}`);
  }

  async waitAndFill(selector: string, value: string): Promise<void> {
    await this.page.waitForSelector(selector, { timeout: this.timeout });

    // Para formulários Angular reativos, precisamos manipular diretamente
    await this.page.evaluate(({ sel, val }) => {
      const input = document.querySelector(sel) as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.value = val;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('blur', { bubbles: true }));
      }
    }, { sel: selector, val: value });

    logger.debug(`Preencheu: ${selector}`);
  }

  async getText(selector: string): Promise<string> {
    await this.page.waitForSelector(selector, { timeout: this.timeout });
    return this.page.innerText(selector);
  }

  async isVisible(selector: string): Promise<boolean> {
    try {
      const element = await this.page.$(selector);
      return element !== null && await element.isVisible();
    } catch {
      return false;
    }
  }

  async navigateTo(url: string): Promise<void> {
    await this.page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: this.timeout
    });
    logger.debug(`Navegou para: ${url}`);
  }

  getCurrentUrl(): string {
    return this.page.url();
  }

  async getAttribute(selector: string, attribute: string): Promise<string | null> {
    await this.page.waitForSelector(selector, { timeout: this.timeout });
    return this.page.getAttribute(selector, attribute);
  }
}
