import type { Page } from 'playwright';
import { logger } from '@utils/logger.js';

export abstract class BasePage {
  protected readonly page: Page;

  protected constructor(page: Page) {
    this.page = page;
  }

  protected async waitAndClick(selector: string, options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout || 30000;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.click(selector);
  }

  protected async waitAndFill(selector: string, value: string, options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout || 30000;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.fill(selector, value);
  }

  protected async getText(selector: string): Promise<string> {
    const element = await this.page.waitForSelector(selector, { state: 'visible' });
    return (await element?.textContent()) || '';
  }

  protected async isVisible(selector: string, timeout = 5000): Promise<boolean> {
    try {
      await this.page.waitForSelector(selector, { state: 'visible', timeout });
      return true;
    } catch {
      return false;
    }
  }

  protected async waitForNavigation(options?: { timeout?: number }): Promise<void> {
    // 'networkidle' e instavel no portal Cassi (mantem conexoes abertas e nunca
    // "assenta", estourando o timeout). 'domcontentloaded' e confiavel; a
    // confirmacao de estado (ex.: login) e feita por seletor logo depois.
    await this.page.waitForLoadState('domcontentloaded', options);
  }

  async screenshot(name: string): Promise<void> {
    await this.page.screenshot({ path: `screenshots/${name}.png`, fullPage: true });
    logger.debug(`Screenshot: ${name}.png`);
  }
}
