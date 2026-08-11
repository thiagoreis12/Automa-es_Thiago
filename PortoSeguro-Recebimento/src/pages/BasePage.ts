import { Page, Locator } from 'playwright';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';
import { humanDelay } from '../utils/retry.js';

export abstract class BasePage {
  protected page: Page;
  protected timeout: number;

  constructor(page: Page) {
    this.page = page;
    this.timeout = config.browser.timeout;
  }

  async waitAndClick(selector: string, options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    logger.debug(`Waiting for and clicking: ${selector}`);
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await humanDelay();
    await this.page.click(selector);
  }

  async waitAndFill(selector: string, value: string, options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout || this.timeout;
    logger.debug(`Waiting for and filling: ${selector}`);
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await humanDelay();
    await this.page.fill(selector, value);
  }

  async waitAndType(selector: string, value: string, options?: { delay?: number }): Promise<void> {
    const delay = options?.delay || 50;
    logger.debug(`Waiting for and typing: ${selector}`);
    await this.page.waitForSelector(selector, { state: 'visible', timeout: this.timeout });
    await humanDelay();
    await this.page.type(selector, value, { delay });
  }

  async getText(selector: string): Promise<string> {
    const element = await this.page.waitForSelector(selector, {
      state: 'visible',
      timeout: this.timeout
    });
    return (await element?.textContent()) || '';
  }

  async isVisible(selector: string, timeout?: number): Promise<boolean> {
    try {
      await this.page.waitForSelector(selector, {
        state: 'visible',
        timeout: timeout || 5000
      });
      return true;
    } catch {
      return false;
    }
  }

  async isHidden(selector: string, timeout?: number): Promise<boolean> {
    try {
      await this.page.waitForSelector(selector, {
        state: 'hidden',
        timeout: timeout || 5000
      });
      return true;
    } catch {
      return false;
    }
  }

  async waitForNavigation(options?: { timeout?: number }): Promise<void> {
    await this.page.waitForLoadState('networkidle', {
      timeout: options?.timeout || this.timeout
    });
  }

  async waitForSelector(selector: string, options?: { timeout?: number; state?: 'visible' | 'hidden' | 'attached' }): Promise<Locator> {
    const timeout = options?.timeout || this.timeout;
    const state = options?.state || 'visible';
    await this.page.waitForSelector(selector, { state, timeout });
    return this.page.locator(selector);
  }

  async evaluate<T>(fn: () => T): Promise<T> {
    return this.page.evaluate(fn);
  }

  async scrollIntoView(selector: string): Promise<void> {
    await this.page.locator(selector).scrollIntoViewIfNeeded();
  }

  async getUrl(): Promise<string> {
    return this.page.url();
  }

  async goto(url: string): Promise<void> {
    logger.debug(`Navigating to: ${url}`);
    await this.page.goto(url, { waitUntil: 'networkidle', timeout: this.timeout });
  }
}
