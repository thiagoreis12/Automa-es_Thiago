import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import * as path from 'path';
import * as fs from 'fs';
import { config } from '@config/index.js';
import { logger } from '@utils/logger.js';
import { retry } from '@utils/retry.js';
import { sanitizeForFilename } from '@utils/sanitize.js';

export class BrowserManager {
  private static instance: BrowserManager | null = null;

  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  private constructor() {}

  static getInstance(): BrowserManager {
    if (!BrowserManager.instance) {
      BrowserManager.instance = new BrowserManager();
    }
    return BrowserManager.instance;
  }

  async init(): Promise<Page> {
    return retry(
      async () => {
        logger.info('Iniciando navegador...');

        this.browser = await chromium.launch({
          headless: config.browser.headless,
          slowMo: config.browser.slowMo,
          args: [
            '--disable-blink-features=AutomationControlled',
            '--disable-features=IsolateOrigins,site-per-process',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--disable-gpu',
            '--lang=pt-BR',
          ],
        });

        this.context = await this.browser.newContext({
          viewport: { width: 1920, height: 1080 },
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        });

        this.page = await this.context.newPage();
        this.page.setDefaultTimeout(config.browser.timeout);

        await this.injectAntiDetection(this.page);
        this.setupErrorHandlers(this.page);

        logger.info('Navegador iniciado com sucesso');
        return this.page;
      },
      { maxAttempts: 3, context: 'BrowserManager.init' }
    );
  }

  private async injectAntiDetection(page: Page): Promise<void> {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          { name: 'Chrome PDF Plugin' },
          { name: 'Chrome PDF Viewer' },
          { name: 'Native Client' },
        ],
      });
      Object.defineProperty(navigator, 'languages', {
        get: () => ['pt-BR', 'pt', 'en-US', 'en'],
      });
    });
  }

  private setupErrorHandlers(page: Page): void {
    page.on('pageerror', (error) => {
      const ignorar = ['Unexpected token', 'ResizeObserver', 'Loading chunk'];
      const shouldIgnore = ignorar.some((msg) => error.message.includes(msg));
      if (!shouldIgnore) {
        logger.debug(`Erro na pagina: ${error.message}`);
      }
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        logger.debug(`Console error: ${msg.text()}`);
      }
    });
  }

  /**
   * Captura um screenshot de DIAGNOSTICO. Nunca lanca: se a pagina do portal
   * estiver lenta (o fullPage pode estourar timeout "loading fonts") ou o
   * screenshot falhar, apenas registra um aviso e segue — um screenshot de
   * diagnostico jamais deve abortar o download. O nome e saneado porque o id/
   * name da empresa pode conter "/" (ex.: "Bco do Brasil / CASSI (PB)"), que
   * quebraria o path.
   */
  async screenshot(name: string): Promise<string> {
    if (!this.page) {
      logger.warn('Screenshot ignorado: pagina nao inicializada');
      return '';
    }

    try {
      if (!fs.existsSync(config.paths.screenshots)) {
        fs.mkdirSync(config.paths.screenshots, { recursive: true });
      }

      const filePath = path.join(config.paths.screenshots, `${sanitizeForFilename(name)}.png`);
      await this.page.screenshot({ path: filePath, fullPage: true, timeout: 10000 });
      logger.debug(`Screenshot salvo: ${filePath}`);
      return filePath;
    } catch (error) {
      logger.warn(`Screenshot "${name}" falhou (ignorado): ${error instanceof Error ? error.message : error}`);
      return '';
    }
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
      console.log(''); // Linha em branco
      logger.info('Navegador fechado');
    }
  }

}

export const browserManager = BrowserManager.getInstance();
