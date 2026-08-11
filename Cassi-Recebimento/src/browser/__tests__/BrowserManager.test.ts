import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { chromium } from 'playwright';

// Mock dependencies
vi.mock('playwright', () => ({
  chromium: {
    launch: vi.fn(),
  },
}));

vi.mock('@config/index.js', () => ({
  config: {
    browser: {
      headless: true,
      slowMo: 0,
      timeout: 30000,
    },
    paths: {
      screenshots: '/tmp/screenshots',
    },
  },
}));

vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('@utils/retry.js', () => ({
  retry: vi.fn((fn) => fn()),
}));

vi.mock('fs', () => ({
  existsSync: vi.fn(() => true),
  mkdirSync: vi.fn(),
}));

describe('BrowserManager', () => {
  let mockPage: any;
  let mockContext: any;
  let mockBrowser: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockPage = {
      setDefaultTimeout: vi.fn(),
      addInitScript: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      screenshot: vi.fn().mockResolvedValue(undefined),
    };

    mockContext = {
      newPage: vi.fn().mockResolvedValue(mockPage),
    };

    mockBrowser = {
      newContext: vi.fn().mockResolvedValue(mockContext),
      close: vi.fn().mockResolvedValue(undefined),
    };

    (chromium.launch as any).mockResolvedValue(mockBrowser);
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('getInstance', () => {
    it('deve retornar a mesma instancia (singleton)', async () => {
      const { BrowserManager } = await import('../BrowserManager.js');

      const instance1 = BrowserManager.getInstance();
      const instance2 = BrowserManager.getInstance();

      expect(instance1).toBe(instance2);
    });
  });

  describe('init', () => {
    it('deve iniciar o navegador com configuracoes corretas', async () => {
      const { BrowserManager } = await import('../BrowserManager.js');
      const manager = BrowserManager.getInstance();

      const page = await manager.init();

      expect(chromium.launch).toHaveBeenCalledWith(
        expect.objectContaining({
          headless: true,
          slowMo: 0,
        })
      );
      expect(mockBrowser.newContext).toHaveBeenCalled();
      expect(mockContext.newPage).toHaveBeenCalled();
      expect(page).toBe(mockPage);
    });

    it('deve configurar viewport e locale', async () => {
      const { BrowserManager } = await import('../BrowserManager.js');
      const manager = BrowserManager.getInstance();

      await manager.init();

      expect(mockBrowser.newContext).toHaveBeenCalledWith(
        expect.objectContaining({
          viewport: { width: 1920, height: 1080 },
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
        })
      );
    });

    it('deve configurar timeout padrao da pagina', async () => {
      const { BrowserManager } = await import('../BrowserManager.js');
      const manager = BrowserManager.getInstance();

      await manager.init();

      expect(mockPage.setDefaultTimeout).toHaveBeenCalledWith(30000);
    });

    it('deve injetar script anti-deteccao', async () => {
      const { BrowserManager } = await import('../BrowserManager.js');
      const manager = BrowserManager.getInstance();

      await manager.init();

      expect(mockPage.addInitScript).toHaveBeenCalled();
    });

    it('deve configurar handlers de erro', async () => {
      const { BrowserManager } = await import('../BrowserManager.js');
      const manager = BrowserManager.getInstance();

      await manager.init();

      expect(mockPage.on).toHaveBeenCalledWith('pageerror', expect.any(Function));
      expect(mockPage.on).toHaveBeenCalledWith('console', expect.any(Function));
    });
  });

  describe('close', () => {
    it('deve fechar o navegador', async () => {
      const { BrowserManager } = await import('../BrowserManager.js');
      const manager = BrowserManager.getInstance();

      await manager.init();
      await manager.close();

      expect(mockBrowser.close).toHaveBeenCalled();
    });
  });
});
