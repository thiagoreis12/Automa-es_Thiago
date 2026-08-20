import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { retry, sanitizeForFilename } from '../utils/retry.js';

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  async init(downloadDir?: string): Promise<Page> {
    return retry(
      async () => {
        logger.info('Iniciando navegador (headless)...');

        if (!fs.existsSync(config.paths.logs)) fs.mkdirSync(config.paths.logs, { recursive: true });
        if (!fs.existsSync(config.paths.downloads)) fs.mkdirSync(config.paths.downloads, { recursive: true });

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

        // O portal devolve Location: http://... apos o login; Chrome recusa a porta 80.
        // route.continue() nao pode trocar o protocolo — devolvemos 302 para HTTPS.
        await this.context.route(/http:\/\/[^/]*cloudmv\.com\.br/i, async (route) => {
          const httpsUrl = route.request().url().replace(/^http:\/\//i, 'https://');
          logger.info(`Upgrade HTTP -> HTTPS: ${httpsUrl}`);
          await route.fulfill({
            status: 302,
            headers: { location: httpsUrl, 'content-type': 'text/html' },
            body: '',
          });
        });

        if (downloadDir) {
          await this.context.tracing?.stop().catch(() => {});
        }

        this.page = await this.context.newPage();
        this.page.setDefaultTimeout(config.browser.timeout);
        this.page.on('dialog', async (d) => {
          logger.info(`Dialog do portal: ${d.message()}`);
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
