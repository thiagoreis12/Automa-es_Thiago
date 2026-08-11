import { Page, Locator } from 'playwright';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

export class BasePage {
  protected page: Page;
  protected timeout: number;

  constructor(page: Page) {
    this.page = page;
    this.timeout = config.browser.timeout;
  }

  protected async waitAndClick(
    selector: string,
    options?: { timeout?: number }
  ): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.click(selector);
  }

  protected async waitAndFill(
    selector: string,
    value: string,
    options?: { timeout?: number }
  ): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.fill(selector, value);
  }

  protected async waitAndType(
    selector: string,
    value: string,
    options?: { timeout?: number; delay?: number }
  ): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    const delay = options?.delay || 50;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.type(selector, value, { delay });
  }

  protected async getText(
    selector: string,
    options?: { timeout?: number }
  ): Promise<string> {
    const timeout = options?.timeout || this.timeout;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    return (await this.page.textContent(selector)) || '';
  }

  protected async getAttribute(
    selector: string,
    attribute: string,
    options?: { timeout?: number }
  ): Promise<string | null> {
    const timeout = options?.timeout || this.timeout;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    return await this.page.getAttribute(selector, attribute);
  }

  protected async isVisible(
    selector: string,
    options?: { timeout?: number }
  ): Promise<boolean> {
    try {
      const timeout = options?.timeout || 5000;
      await this.page.waitForSelector(selector, { state: 'visible', timeout });
      return true;
    } catch {
      return false;
    }
  }

  protected async waitForNavigation(options?: {
    timeout?: number;
  }): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    await this.page.waitForLoadState('domcontentloaded', { timeout });
  }

  protected async waitForSelector(
    selector: string,
    options?: { timeout?: number; state?: 'visible' | 'hidden' | 'attached' }
  ): Promise<Locator> {
    const timeout = options?.timeout || this.timeout;
    const state = options?.state || 'visible';
    await this.page.waitForSelector(selector, { state, timeout });
    return this.page.locator(selector);
  }

  protected async selectOption(
    selector: string,
    value: string,
    options?: { timeout?: number }
  ): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.selectOption(selector, value);
  }

  protected async waitForURL(
    urlPattern: string | RegExp,
    options?: { timeout?: number }
  ): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    await this.page.waitForURL(urlPattern, { timeout });
  }

  protected async screenshot(name: string): Promise<void> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filepath = `${config.paths.screenshots}/${name}_${timestamp}.png`;
    await this.page.screenshot({ path: filepath, fullPage: true });
    logger.debug(`Screenshot salva: ${filepath}`);
  }

  protected async delay(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  protected getPage(): Page {
    return this.page;
  }
}
