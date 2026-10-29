import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '@config/index.js';
import { logger } from '@utils/logger.js';
import { retry } from '@utils/retry.js';
import { sanitizeForFilename } from '@utils/sanitize.js';

class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  async init(): Promise<Page> {
    return retry(
      async () => {
        logger.info('Iniciando navegador...');

        try {
          this.browser = await chromium.launch({
            headless: config.browser.headless,
            slowMo: config.browser.slowMo,
            channel: 'chrome',
            args: [
              '--disable-blink-features=AutomationControlled',
              '--no-sandbox',
              '--disable-dev-shm-usage',
              '--disable-gpu',
              '--lang=pt-BR',
              '--disable-features=Translate',
              ...(config.browser.headless ? [] : ['--window-position=-32000,-32000']),
            ],
          });

          this.context = await this.browser.newContext({
            viewport: { width: 1920, height: 1080 },
            locale: 'pt-BR',
            timezoneId: 'America/Sao_Paulo',
            ignoreHTTPSErrors: true,
            acceptDownloads: true,
            userAgent:
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          });

          this.page = await this.context.newPage();
          this.page.setDefaultTimeout(config.browser.timeout);

          await this.page.addInitScript(() => {
            Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
          });

          logger.info('Navegador iniciado com sucesso');
          return this.page;
        } catch (error) {
          await this.close();
          throw error;
        }
      },
      { maxAttempts: 3, context: 'BrowserManager.init' }
    );
  }

  getPage(): Page {
    if (!this.page) throw new Error('Browser nao iniciado');
    return this.page;
  }

  async screenshot(name: string): Promise<void> {
    if (!this.page) return;

    try {
      if (!fs.existsSync(config.paths.screenshots)) {
        fs.mkdirSync(config.paths.screenshots, { recursive: true });
      }
      const filePath = path.join(config.paths.screenshots, `${sanitizeForFilename(name)}.png`);
      await this.page.screenshot({ path: filePath, fullPage: true, timeout: 10000 });
      logger.debug(`Screenshot: ${filePath}`);
    } catch (error) {
      logger.warn(`Screenshot falhou: ${error instanceof Error ? error.message : error}`);
    }
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
      logger.info('Navegador fechado');
    }
  }
}

export const browserManager = new BrowserManager();
