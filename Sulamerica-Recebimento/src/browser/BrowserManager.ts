import { Browser, BrowserContext, Page, chromium } from 'playwright';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import path from 'path';
import fs from 'fs';

export class BrowserManager {
  private static instance: BrowserManager;
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  private constructor() {}

  public static getInstance(): BrowserManager {
    if (!BrowserManager.instance) {
      BrowserManager.instance = new BrowserManager();
    }
    return BrowserManager.instance;
  }

  public async init(): Promise<void> {
    logger.info('Inicializando navegador...');

    this.browser = await chromium.launch({
      headless: config.browser.headless,
      slowMo: config.browser.slowMo,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--window-size=1920,1080',
        '--disable-blink-features=AutomationControlled',
      ],
    });

    await this.createContext();

    logger.info('Navegador inicializado com sucesso');
  }

  /**
   * Cria um contexto novo (cookies/sessao zerados) + page com stealth.
   */
  private async createContext(): Promise<void> {
    if (!this.browser) {
      throw new Error('Browser não iniciado. Chame init() primeiro.');
    }

    this.context = await this.browser.newContext({
      viewport: { width: 1920, height: 1080 },
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
    });

    this.page = await this.context.newPage();

    // Aplica stealth mode
    await this.applyStealthMode();
  }

  /**
   * Fecha o contexto atual e cria um novo, com sessao LIMPA. Usado ENTRE
   * empresas: sem isso, os cookies/sessao do CNPJ anterior persistem e o
   * portal da Sulamerica pula o formulario de login (o campo #code nao
   * aparece -> waitForSelector timeout no 2o CNPJ em diante).
   */
  public async resetContext(): Promise<void> {
    logger.info('Resetando contexto do navegador (sessão limpa)...');

    if (this.page) {
      await this.page.close().catch(() => {});
      this.page = null;
    }
    if (this.context) {
      await this.context.close().catch(() => {});
      this.context = null;
    }

    if (!this.browser) {
      await this.init();
      return;
    }

    await this.createContext();
  }

  private async applyStealthMode(): Promise<void> {
    if (!this.page) return;

    await this.page.addInitScript(() => {
      // Remove webdriver flag
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
      });

      // Simula plugins
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          {
            0: { type: 'application/x-google-chrome-pdf' },
            description: 'Portable Document Format',
            filename: 'internal-pdf-viewer',
            length: 1,
            name: 'Chrome PDF Plugin',
          },
        ],
      });

      // Simula linguagens
      Object.defineProperty(navigator, 'languages', {
        get: () => ['pt-BR', 'pt', 'en-US', 'en'],
      });

      // Simula plataforma
      Object.defineProperty(navigator, 'platform', {
        get: () => 'Win32',
      });

      // Remove automation indicators
      const originalQuery = window.navigator.permissions.query;
      window.navigator.permissions.query = (parameters: PermissionDescriptor) =>
        parameters.name === 'notifications'
          ? Promise.resolve({ state: 'denied' } as PermissionStatus)
          : originalQuery(parameters);
    });
  }

  public getPage(): Page {
    if (!this.page) {
      throw new Error('Browser não inicializado. Chame init() primeiro.');
    }
    return this.page;
  }

  public getContext(): BrowserContext {
    if (!this.context) {
      throw new Error('Browser não inicializado. Chame init() primeiro.');
    }
    return this.context;
  }

  public getBrowser(): Browser {
    if (!this.browser) {
      throw new Error('Browser não inicializado. Chame init() primeiro.');
    }
    return this.browser;
  }

  public async takeScreenshot(name: string): Promise<string> {
    if (!this.page) {
      throw new Error('Browser não inicializado.');
    }

    const screenshotsDir = config.paths.screenshots;
    if (!fs.existsSync(screenshotsDir)) {
      fs.mkdirSync(screenshotsDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `${name}_${timestamp}.png`;
    const filepath = path.join(screenshotsDir, filename);

    await this.page.screenshot({ path: filepath, fullPage: true });
    logger.debug(`Screenshot salva: ${filepath}`);

    return filepath;
  }

  public async close(): Promise<void> {
    logger.info('Fechando navegador...');

    if (this.page) {
      await this.page.close();
      this.page = null;
    }

    if (this.context) {
      await this.context.close();
      this.context = null;
    }

    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }

    logger.info('Navegador fechado');
  }

  public async newPage(): Promise<Page> {
    if (!this.context) {
      throw new Error('Browser não inicializado. Chame init() primeiro.');
    }
    return await this.context.newPage();
  }
}

export const browserManager = BrowserManager.getInstance();
