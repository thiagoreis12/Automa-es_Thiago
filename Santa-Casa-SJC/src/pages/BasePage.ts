import type { Page } from 'playwright';

export abstract class BasePage {
  protected readonly page: Page;

  protected constructor(page: Page) {
    this.page = page;
  }

  protected async waitAndClick(selector: string, timeout = 30000): Promise<void> {
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.click(selector);
  }

  protected async waitAndFill(selector: string, value: string, timeout = 30000): Promise<void> {
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.fill(selector, value);
  }

  protected async isVisible(selector: string, timeout = 5000): Promise<boolean> {
    try {
      await this.page.waitForSelector(selector, { state: 'visible', timeout });
      return true;
    } catch {
      return false;
    }
  }

  protected async clickByText(tag: string, text: string, timeout = 30000): Promise<void> {
    const loc = this.page.locator(tag).filter({ hasText: text }).first();
    await loc.waitFor({ state: 'visible', timeout });
    await loc.click();
  }

  /** Fecha modais jQuery UI / avisos que bloqueiam cliques apos login. */
  protected async dismissOverlays(): Promise<void> {
    const { sleep } = await import('../utils/retry.js');

    for (let round = 0; round < 5; round++) {
      await this.page.keyboard.press('Escape').catch(() => {});

      const closeSelectors = [
        '.ui-dialog-titlebar-close',
        'button:has-text("Fechar")',
        'button:has-text("OK")',
        'input[value="OK"]',
        'a:has-text("Fechar")',
      ];

      for (const sel of closeSelectors) {
        const btn = this.page.locator(sel).first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click({ force: true }).catch(() => {});
          await sleep(400);
        }
      }

      const overlay = this.page.locator('.ui-widget-overlay');
      if (!(await overlay.isVisible().catch(() => false))) break;
      await sleep(600);
    }
  }
}
