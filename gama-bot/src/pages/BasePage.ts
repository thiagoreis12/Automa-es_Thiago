import type { Page } from 'playwright';
import { browserConfig } from '@config/index.js';

export abstract class BasePage {
  constructor(protected readonly page: Page) {}

  protected async waitVisible(selector: string, timeout = browserConfig.timeout) {
    return this.page.locator(selector).first().waitFor({ state: 'visible', timeout });
  }
}
