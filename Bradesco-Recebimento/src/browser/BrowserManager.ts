import { chromium, Browser, BrowserContext, Page } from 'playwright';
import { mkdirSync } from 'fs';
import path from 'path';
import { config } from '../config';
import { logger } from '@utils/logger';
import { retry } from '@utils/retry';

/**
 * Configuracoes de retry para operacoes do browser
 */
const RETRY_CONFIG = {
  browserInit: {
    maxAttempts: 3,
    delayMs: 2000,
    backoffMultiplier: 2,
    maxDelayMs: 10000
  },
  navigation: {
    maxAttempts: 3,
    delayMs: 1000,
    backoffMultiplier: 2,
    maxDelayMs: 5000
  }
} as const;

/**
 * Gerenciador de Browser - Singleton Pattern
 * Responsavel por criar, gerenciar e fechar instancias do browser
 * Inclui sistema de retry com exponential backoff
 */
class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  /**
   * Inicializa o browser com configuracoes otimizadas
   * Inclui retry automatico em caso de falha
   */
  async init(): Promise<Page> {
    return retry(
      async () => {
        // Fechar browser anterior se existir
        if (this.browser) {
          await this.close();
        }

        logger.info('Iniciando browser...');

        this.browser = await chromium.launch({
          headless: config.browser.headless,
          slowMo: config.browser.slowMo,
          args: [
            '--disable-blink-features=AutomationControlled',
            '--disable-infobars',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--disable-gpu',
            '--window-size=1920,1080'
          ]
        });

        // Garantir que as pastas existem
        mkdirSync(config.logsDir, { recursive: true });
        mkdirSync(config.downloadsDir, { recursive: true });
        mkdirSync(config.screenshotsDir, { recursive: true });

        this.context = await this.browser.newContext({
          viewport: config.browser.viewport,
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          ignoreHTTPSErrors: true,
          acceptDownloads: true
        });

        // Configurar timeout padrao
        this.context.setDefaultTimeout(config.browser.timeout);
        this.context.setDefaultNavigationTimeout(config.browser.timeout);

        this.page = await this.context.newPage();

        // Aplicar tecnicas de anti-deteccao
        await this.applyStealthMode();

        // Interceptar erros da pagina (ignorar erros de JS do site)
        this.page.on('pageerror', (error) => {
          // Ignorar erros comuns de JavaScript do proprio site
          const ignorar = [
            'Unexpected token',
            'Script error',
            'ResizeObserver',
            'Loading chunk'
          ];

          const deveIgnorar = ignorar.some(msg => error.message.includes(msg));
          if (!deveIgnorar) {
            logger.error(`Erro na pagina: ${error.message}`);
          }
        });

        logger.info('Browser iniciado com sucesso');
        return this.page;
      },
      {
        ...RETRY_CONFIG.browserInit,
        context: 'Inicializacao do Browser'
      }
    );
  }

  /**
   * Aplica tecnicas de anti-deteccao (stealth mode)
   */
  private async applyStealthMode(): Promise<void> {
    if (!this.context) return;

    // Usar string para evitar transformacao do esbuild que causa "__name is not defined"
    await this.context.addInitScript(`
      // Remover navigator.webdriver
      Object.defineProperty(navigator, 'webdriver', {
        get: function() { return undefined; }
      });

      // Simular plugins do Chrome
      Object.defineProperty(navigator, 'plugins', {
        get: function() {
          return [
            { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
            { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '' },
            { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' }
          ];
        }
      });

      // Simular linguagens
      Object.defineProperty(navigator, 'languages', {
        get: function() { return ['pt-BR', 'pt', 'en-US', 'en']; }
      });

      // Chrome Runtime
      window.chrome = {
        runtime: {},
        loadTimes: function() {},
        csi: function() {},
        app: {}
      };

      // Ocultar automacao no navigator
      Object.defineProperty(navigator, 'maxTouchPoints', {
        get: function() { return 1; }
      });

      // Permissions API
      (function() {
        var originalQuery = window.navigator.permissions.query;
        window.navigator.permissions.query = function(parameters) {
          return parameters.name === 'notifications'
            ? Promise.resolve({ state: Notification.permission })
            : originalQuery.call(window.navigator.permissions, parameters);
        };
      })();

      // WebGL Vendor e Renderer
      (function() {
        var getParameter = WebGLRenderingContext.prototype.getParameter;
        WebGLRenderingContext.prototype.getParameter = function(parameter) {
          if (parameter === 37445) return 'Intel Inc.';
          if (parameter === 37446) return 'Intel Iris OpenGL Engine';
          return getParameter.call(this, parameter);
        };
      })();

      // Ocultar Playwright/Puppeteer
      delete window.__playwright;
      delete window.__puppeteer_evaluation_script__;
      delete window.__selenium_evaluate;
      delete window.__webdriver_script_fn;
      delete window.__webdriver_script_func;
      delete window.__webdriver_script_function;
      delete window.__lastWatirAlert;
      delete window.__lastWatirConfirm;
      delete window.__lastWatirPrompt;
      delete window._Selenium_IDE_Recorder;
      delete window._selenium;
      delete window.calledSelenium;
      delete document.__webdriver_script_fn;
      delete document.__driver_evaluate;
      delete document.__webdriver_evaluate;
      delete document.__selenium_evaluate;
      delete document.__fxdriver_evaluate;
      delete document.__driver_unwrapped;
      delete document.__webdriver_unwrapped;
      delete document.__selenium_unwrapped;
      delete document.__fxdriver_unwrapped;
    `);

    logger.debug('Stealth mode aplicado');
  }

  /**
   * Navega para uma URL com retry automatico
   */
  async navigateTo(url: string): Promise<void> {
    await retry(
      async () => {
        if (!this.page) throw new Error('Browser nao inicializado');

        logger.info(`Navegando para: ${url}`);

        const response = await this.page.goto(url, {
          waitUntil: 'domcontentloaded',
          timeout: 60000
        });

        if (response && !response.ok() && response.status() >= 500) {
          throw new Error(`Servidor retornou status ${response.status()}`);
        }

        logger.info(`Pagina carregada: ${this.page.url()}`);
      },
      {
        ...RETRY_CONFIG.navigation,
        context: `Navegacao para ${url.substring(0, 50)}...`
      }
    );
  }

  /**
   * Tira screenshot da pagina atual
   */
  async screenshot(filename: string): Promise<void> {
    try {
      if (!this.page) return;

      const filepath = path.join(config.screenshotsDir, filename);
      await this.page.screenshot({ path: filepath, fullPage: true });
      logger.info(`Screenshot salvo: ${filepath}`);
    } catch (error) {
      logger.error(`Falha ao tirar screenshot: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * Fecha o browser e libera recursos
   */
  async close(): Promise<void> {
    try {
      if (this.browser) {
        await this.browser.close();
        this.browser = null;
        this.context = null;
        this.page = null;
        logger.info('Browser fechado');
      }
    } catch (error) {
      logger.error(`Erro ao fechar browser: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * Retorna o contexto atual
   */
  getContext(): BrowserContext | null {
    return this.context;
  }
}

// Singleton export
export const browserManager = new BrowserManager();
