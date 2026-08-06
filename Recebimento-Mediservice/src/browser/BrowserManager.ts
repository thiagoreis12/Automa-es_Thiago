import { chromium, type Browser, type Page, type BrowserContext } from 'playwright';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import { retry, RETRY_CONFIG } from '@utils/retry';
import * as path from 'path';
import * as fs from 'fs';

/**
 * Gerenciador de browser Singleton
 */
class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private isInitialized = false;

  /**
   * Inicializa o browser.
   *
   * @param opts.storageStatePath  Caminho de um storageState salvo (cookies de
   *   sessao). Se o arquivo existir, o contexto e criado ja autenticado — usado
   *   para reusar a sessao e pular o login (o portal usa reCAPTCHA no login).
   * @param opts.headless  Sobrescreve o HEADLESS do .env (o modo --login precisa
   *   de janela visivel para o login manual).
   */
  async initialize(opts?: { storageStatePath?: string; headless?: boolean }): Promise<Page> {
    if (this.isInitialized && this.page) {
      return this.page;
    }

    logger.info('Inicializando browser...');

    const headless = opts?.headless ?? config.browser.headless;

    this.browser = await retry(
      async () => {
        return chromium.launch({
          headless,
          slowMo: config.browser.slowMo,
          args: [
            '--disable-blink-features=AutomationControlled',
            '--no-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--window-size=1920,1080'
          ]
        });
      },
      { ...RETRY_CONFIG.browserInit, context: 'Inicialização do browser' }
    );

    const temSessao = !!opts?.storageStatePath && fs.existsSync(opts.storageStatePath);
    this.context = await this.browser.newContext({
      ...(temSessao ? { storageState: opts!.storageStatePath } : {}),
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      viewport: { width: 1920, height: 1080 },
      acceptDownloads: true
    });
    if (temSessao) {
      logger.info(`Sessao reutilizada de ${opts!.storageStatePath}`);
    }

    this.page = await this.context.newPage();

    await this.injectAntiDetection(this.page);
    this.setupErrorHandlers(this.page);

    this.isInitialized = true;
    logger.info('Browser inicializado com sucesso');

    return this.page;
  }

  /**
   * Salva o storageState (cookies de sessao) do contexto atual num arquivo,
   * para reuso posterior sem novo login.
   */
  async saveStorageState(filePath: string): Promise<void> {
    if (!this.context) {
      logger.warn('Sem contexto para salvar a sessao');
      return;
    }
    await this.context.storageState({ path: filePath });
    logger.info(`Sessao salva em ${filePath}`);
  }

  private async injectAntiDetection(page: Page): Promise<void> {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          { name: 'Chrome PDF Plugin' },
          { name: 'Chrome PDF Viewer' },
          { name: 'Native Client' }
        ]
      });
      Object.defineProperty(navigator, 'languages', {
        get: () => ['pt-BR', 'pt', 'en-US', 'en']
      });
    });
  }

  private setupErrorHandlers(page: Page): void {
    page.on('pageerror', (error) => {
      const ignorar = ['Unexpected token', 'ResizeObserver', 'Loading chunk'];
      const deveIgnorar = ignorar.some(msg => error.message.includes(msg));
      if (!deveIgnorar) {
        logger.debug(`Erro na página: ${error.message}`);
      }
    });
  }

  async screenshot(filename: string): Promise<void> {
    if (!this.page) {
      logger.warn('Nenhuma página para capturar screenshot');
      return;
    }

    if (!fs.existsSync(config.screenshotsDir)) {
      fs.mkdirSync(config.screenshotsDir, { recursive: true });
    }

    const filepath = path.join(config.screenshotsDir, filename);
    await this.page.screenshot({ path: filepath, fullPage: true });
    logger.debug(`Screenshot salvo: ${filepath}`);
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
      this.isInitialized = false;
      logger.info('Browser fechado');
    }
  }
}

export const browserManager = new BrowserManager();
