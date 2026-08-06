import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock do playwright
vi.mock('playwright', () => ({
  chromium: {
    launch: vi.fn().mockResolvedValue({
      newContext: vi.fn().mockResolvedValue({
        newPage: vi.fn().mockResolvedValue({
          addInitScript: vi.fn().mockResolvedValue(undefined),
          goto: vi.fn().mockResolvedValue(undefined),
          screenshot: vi.fn().mockResolvedValue(undefined),
          close: vi.fn().mockResolvedValue(undefined),
        }),
        close: vi.fn().mockResolvedValue(undefined),
      }),
      close: vi.fn().mockResolvedValue(undefined),
    }),
  },
}));

// Mock do config
vi.mock('../../config/index.js', () => ({
  config: {
    browser: {
      headless: true,
      slowMo: 0,
      timeout: 30000,
    },
    paths: {
      screenshots: '/tmp/screenshots',
      logs: '/tmp/logs',
    },
    log: {
      level: 'info',
    },
  },
}));

// Mock do logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock do fs
vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn().mockReturnValue(true),
    mkdirSync: vi.fn(),
  },
  existsSync: vi.fn().mockReturnValue(true),
  mkdirSync: vi.fn(),
}));

describe('BrowserManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it('deve ser um singleton', async () => {
    const { BrowserManager } = await import('../BrowserManager.js');

    const instance1 = BrowserManager.getInstance();
    const instance2 = BrowserManager.getInstance();

    expect(instance1).toBe(instance2);
  });

  it('deve inicializar o browser corretamente', async () => {
    const { BrowserManager } = await import('../BrowserManager.js');
    const { chromium } = await import('playwright');

    const manager = BrowserManager.getInstance();
    await manager.init();

    expect(chromium.launch).toHaveBeenCalledWith(
      expect.objectContaining({
        headless: true,
        slowMo: 0,
      })
    );
  });

  it('deve criar instância corretamente', async () => {
    const { BrowserManager } = await import('../BrowserManager.js');

    const manager = BrowserManager.getInstance();
    expect(manager).toBeDefined();
  });
});
