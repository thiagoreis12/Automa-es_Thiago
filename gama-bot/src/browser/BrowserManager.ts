import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { browserConfig, dirs } from '@config/index.js';
import { logger } from '@utils/logger.js';

export class BrowserManager {
  private static instance: BrowserManager | null = null;

  private browser: Browser | null = null;

  static getInstance(): BrowserManager {
    if (!BrowserManager.instance) {
      BrowserManager.instance = new BrowserManager();
    }
    return BrowserManager.instance;
  }

  private constructor() {}

  private async ensureBrowser(): Promise<Browser> {
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: browserConfig.headless,
        slowMo: browserConfig.slowMo,
      });
      logger.info('Browser Chromium iniciado', { headless: browserConfig.headless });
    }
    return this.browser;
  }

  /** Cria um contexto novo (isolado) com download habilitado, e retorna a page inicial. */
  async newSession(): Promise<{ context: BrowserContext; page: Page }> {
    const browser = await this.ensureBrowser();
    const context = await browser.newContext({ acceptDownloads: true });
    context.setDefaultTimeout(browserConfig.timeout);
    const page = await context.newPage();
    return { context, page };
  }

  async closeContext(context: BrowserContext): Promise<void> {
    await context.close();
  }

  async closeAll(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      logger.info('Browser Chromium encerrado');
    }
  }
}

// Garante que os diretorios de trabalho existam antes de qualquer uso.
import fs from 'node:fs';
for (const dir of Object.values(dirs)) {
  fs.mkdirSync(dir, { recursive: true });
}
