import { chromium, Browser, BrowserContext, Page } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';
import { retryWithBackoff, RETRY_CONFIG } from '../utils/retry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private screenshotsDir: string;

  constructor() {
    this.screenshotsDir = path.resolve(__dirname, '../../screenshots');
  }

  async init(): Promise<Page> {
    return retryWithBackoff(
      async () => {

        const launchArgs = [
          '--disable-blink-features=AutomationControlled',
          '--disable-infobars',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-web-security',
          '--disable-features=IsolateOrigins,site-per-process',
          '--window-size=1920,1080'
        ];

        this.browser = await chromium.launch({
          headless: config.browser.headless,
          slowMo: config.browser.slowMo,
          args: launchArgs
        });

        return await this.createContextAndPage();
      },
      RETRY_CONFIG.browserInit,
      'Browser initialization'
    );
  }

  /**
   * Cria um contexto novo (cookies/sessao zerados) + page com stealth.
   */
  private async createContextAndPage(): Promise<Page> {
    if (!this.browser) {
      throw new Error('Browser nao iniciado. Chame init() primeiro.');
    }

    this.context = await this.browser.newContext({
      viewport: { width: 1920, height: 1080 },
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      geolocation: { latitude: -23.5505, longitude: -46.6333 },
      permissions: ['geolocation'],
      ignoreHTTPSErrors: true,
      acceptDownloads: true,
      extraHTTPHeaders: {
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
      }
    });

    this.page = await this.context.newPage();

    await this.applyStealthMode();
    return this.page;
  }

  /**
   * Fecha o contexto atual e cria um novo, com sessao LIMPA. Usado ENTRE
   * prestadores: o portal Porto tem 1 login que serve varios prestadores, mas
   * so mostra a tela "selecionar-prestador" num login FRESCO — uma vez que se
   * entra num prestador, fica travado nele (nao ha "trocar prestador"). Sem
   * resetar a sessao, o 2o prestador em diante continuaria logado no anterior
   * e o bot baixaria os dados do prestador errado. Retorna a nova Page.
   */
  async resetContext(): Promise<Page> {
    logger.info('Resetando contexto do navegador (sessao limpa) entre prestadores...');

    if (this.page) {
      await this.page.close().catch(() => {});
      this.page = null;
    }
    if (this.context) {
      await this.context.close().catch(() => {});
      this.context = null;
    }

    if (!this.browser) {
      return this.init();
    }

    return this.createContextAndPage();
  }

  private async applyStealthMode(): Promise<void> {
    if (!this.page) throw new Error('Page not initialized');

    await this.page.addInitScript(() => {
      // Remove webdriver property
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined
      });

      // Remove automation indicators
      delete (window as any).__playwright;
      delete (window as any).__puppeteer_evaluation_script__;
      delete (window as any).__selenium_evaluate;
      delete (window as any).__fxdriver_evaluate;
      delete (window as any).__driver_evaluate;
      delete (window as any).__webdriver_evaluate;
      delete (window as any).__selenium_unwrapped;
      delete (window as any).__fxdriver_unwrapped;
      delete (window as any).__driver_unwrapped;
      delete (window as any).__webdriver_unwrapped;
      delete (window as any)._phantom;
      delete (window as any).__nightmare;
      delete (window as any)._selenium;
      delete (window as any).callPhantom;
      delete (window as any).callSelenium;
      delete (window as any)._Selenium_IDE_Recorder;

      // Fake plugins
      Object.defineProperty(navigator, 'plugins', {
        get: () => {
          const plugins = [
            {
              name: 'Chrome PDF Plugin',
              description: 'Portable Document Format',
              filename: 'internal-pdf-viewer',
              length: 1
            },
            {
              name: 'Chrome PDF Viewer',
              description: '',
              filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai',
              length: 1
            },
            {
              name: 'Native Client',
              description: '',
              filename: 'internal-nacl-plugin',
              length: 2
            }
          ];
          return plugins as unknown as PluginArray;
        }
      });

      // Fake languages
      Object.defineProperty(navigator, 'languages', {
        get: () => ['pt-BR', 'pt', 'en-US', 'en']
      });

      // Fake platform
      Object.defineProperty(navigator, 'platform', {
        get: () => 'MacIntel'
      });

      // Fake hardware concurrency
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        get: () => 8
      });

      // Fake device memory
      Object.defineProperty(navigator, 'deviceMemory', {
        get: () => 8
      });

      // Chrome runtime
      (window as any).chrome = {
        runtime: {
          connect: () => {},
          sendMessage: () => {},
          onMessage: {
            addListener: () => {},
            removeListener: () => {}
          }
        },
        loadTimes: () => ({
          commitLoadTime: Date.now() / 1000,
          connectionInfo: 'h2',
          finishDocumentLoadTime: Date.now() / 1000,
          finishLoadTime: Date.now() / 1000,
          firstPaintAfterLoadTime: 0,
          firstPaintTime: Date.now() / 1000,
          navigationType: 'Other',
          npnNegotiatedProtocol: 'h2',
          requestTime: Date.now() / 1000,
          startLoadTime: Date.now() / 1000,
          wasAlternateProtocolAvailable: false,
          wasFetchedViaSpdy: true,
          wasNpnNegotiated: true
        }),
        csi: () => ({
          onloadT: Date.now(),
          pageT: Date.now(),
          startE: Date.now(),
          tran: 15
        }),
        app: {
          isInstalled: false,
          InstallState: {
            DISABLED: 'disabled',
            INSTALLED: 'installed',
            NOT_INSTALLED: 'not_installed'
          },
          RunningState: {
            CANNOT_RUN: 'cannot_run',
            READY_TO_RUN: 'ready_to_run',
            RUNNING: 'running'
          }
        }
      };

      // Permissions API
      const originalQuery = window.navigator.permissions.query.bind(
        window.navigator.permissions
      );
      (window.navigator.permissions.query as any) = (parameters: any) => {
        if (parameters.name === 'notifications') {
          return Promise.resolve({ state: Notification.permission } as PermissionStatus);
        }
        return originalQuery(parameters);
      };

      // WebGL Vendor & Renderer
      const getParameterProxyHandler = {
        apply: function (target: any, ctx: any, args: any[]) {
          const param = args[0];
          const UNMASKED_VENDOR_WEBGL = 0x9245;
          const UNMASKED_RENDERER_WEBGL = 0x9246;

          if (param === UNMASKED_VENDOR_WEBGL) {
            return 'Google Inc. (Apple)';
          }
          if (param === UNMASKED_RENDERER_WEBGL) {
            return 'ANGLE (Apple, Apple M1 Pro, OpenGL 4.1)';
          }
          return Reflect.apply(target, ctx, args);
        }
      };

      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl');
      if (gl) {
        const getParameter = gl.getParameter.bind(gl);
        gl.getParameter = new Proxy(getParameter, getParameterProxyHandler);
      }
      const gl2 = canvas.getContext('webgl2');
      if (gl2) {
        const getParameter = gl2.getParameter.bind(gl2);
        gl2.getParameter = new Proxy(getParameter, getParameterProxyHandler);
      }

      // Override toString methods
      const originalToString = Function.prototype.toString;
      Function.prototype.toString = function () {
        if (this === navigator.permissions.query) {
          return 'function query() { [native code] }';
        }
        return originalToString.call(this);
      };
    });

    logger.debug('Stealth mode scripts applied');
  }

  getPage(): Page {
    if (!this.page) {
      throw new Error('Browser not initialized. Call init() first.');
    }
    return this.page;
  }

  getContext(): BrowserContext {
    if (!this.context) {
      throw new Error('Browser not initialized. Call init() first.');
    }
    return this.context;
  }

  async screenshot(name: string): Promise<void> {
    if (!this.page) return;

    const fs = await import('fs/promises');
    await fs.mkdir(this.screenshotsDir, { recursive: true });

    const filepath = path.join(this.screenshotsDir, `${name}-${Date.now()}.png`);
    await this.page.screenshot({ path: filepath, fullPage: true });
    logger.debug(`Screenshot saved: ${filepath}`);
  }

  async close(): Promise<void> {
    if (config.env === 'development') {
      return;
    }

    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
    }
  }
}

export const browserManager = new BrowserManager();
export default browserManager;
