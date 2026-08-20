import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import * as fs from 'fs';
import path from 'path';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { retry, sanitizeForFilename } from '../utils/retry.js';

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  async init(): Promise<Page> {
    return retry(
      async () => {
        logger.info(`Iniciando navegador (${config.browser.headless ? 'headless' : 'visivel'})...`);

        for (const p of [config.paths.logs, config.paths.downloads, config.paths.debug]) {
          if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
        }

        this.browser = await chromium.launch({
          headless: config.browser.headless,
          channel: 'chrome',
          args: [
            '--disable-blink-features=AutomationControlled',
            '--no-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--lang=pt-BR',
          ],
        });

        this.context = await this.browser.newContext({
          viewport: { width: 1920, height: 1080 },
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          acceptDownloads: true,
          ignoreHTTPSErrors: true,
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        });

        this.page = await this.context.newPage();
        this.page.setDefaultTimeout(config.browser.timeout);
        this.page.on('dialog', async (d) => {
          logger.info(`Dialog: ${d.message()}`);
          await d.accept().catch(() => {});
        });

        await this.page.addInitScript(() => {
          Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        });

        logger.info('Navegador pronto');
        return this.page;
      },
      { maxAttempts: 3, context: 'BrowserManager.init' }
    );
  }

  getContext(): BrowserContext | null {
    return this.context;
  }

  getPage(): Page | null {
    return this.page;
  }

  async screenshot(name: string): Promise<string> {
    if (!this.page) return '';
    try {
      if (!fs.existsSync(config.paths.screenshots)) {
        fs.mkdirSync(config.paths.screenshots, { recursive: true });
      }
      const filePath = path.join(config.paths.screenshots, `${sanitizeForFilename(name)}.png`);
      await this.page.screenshot({ path: filePath, fullPage: true, timeout: 10000 });
      return filePath;
    } catch {
      return '';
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
