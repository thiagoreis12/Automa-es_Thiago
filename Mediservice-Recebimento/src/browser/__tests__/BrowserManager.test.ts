import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock functions
const mockScreenshot = vi.fn().mockResolvedValue(undefined);
const mockNewPage = vi.fn().mockResolvedValue({
  addInitScript: vi.fn().mockResolvedValue(undefined),
  on: vi.fn(),
  screenshot: mockScreenshot
});
const mockNewContext = vi.fn().mockResolvedValue({
  newPage: mockNewPage
});
const mockBrowserClose = vi.fn().mockResolvedValue(undefined);
const mockLaunch = vi.fn().mockResolvedValue({
  newContext: mockNewContext,
  close: mockBrowserClose
});
const mockExistsSync = vi.fn().mockReturnValue(true);
const mockMkdirSync = vi.fn();

// Mock playwright
vi.mock('playwright', () => ({
  chromium: {
    launch: () => mockLaunch()
  }
}));

// Mock fs
vi.mock('fs', () => ({
  existsSync: () => mockExistsSync(),
  mkdirSync: () => mockMkdirSync()
}));

// Mock config
vi.mock('@config/index', () => ({
  config: {
    browser: {
      headless: true,
      slowMo: 0,
      timeout: 30000
    },
    screenshotsDir: '/tmp/screenshots'
  }
}));

// Mock logger
vi.mock('@utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock retry
vi.mock('@utils/retry', () => ({
  retry: vi.fn((fn: () => Promise<any>) => fn()),
  RETRY_CONFIG: {
    browserInit: { retries: 3, delay: 1000 }
  }
}));

describe('BrowserManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExistsSync.mockReturnValue(true);
  });

  afterEach(() => {
    vi.resetModules();
  });

  it('should export browserManager singleton', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(browserManager).toBeDefined();
  });

  it('should have initialize method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.initialize).toBe('function');
  });

  it('should have screenshot method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.screenshot).toBe('function');
  });

  it('should have close method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.close).toBe('function');
  });

  it('should initialize browser and return page', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    const page = await browserManager.initialize();
    expect(page).toBeDefined();
  });

  it('should return existing page if already initialized', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    const page1 = await browserManager.initialize();
    const page2 = await browserManager.initialize();
    expect(page1).toBe(page2);
  });

  it('should close browser without error', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    await browserManager.initialize();
    await expect(browserManager.close()).resolves.not.toThrow();
  });

  it('should handle close when browser is not initialized', async () => {
    vi.resetModules();
    const { browserManager } = await import('../BrowserManager.js');
    await expect(browserManager.close()).resolves.not.toThrow();
  });

  it('should take screenshot when page exists', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    await browserManager.initialize();
    await expect(browserManager.screenshot('test.png')).resolves.not.toThrow();
  });

  it('should warn when taking screenshot without page', async () => {
    vi.resetModules();
    const { browserManager } = await import('../BrowserManager.js');
    const { logger } = await import('@utils/logger');
    await browserManager.screenshot('test.png');
    expect(logger.warn).toHaveBeenCalledWith('Nenhuma página para capturar screenshot');
  });

  it('should create screenshots directory if it does not exist', async () => {
    vi.resetModules();
    mockExistsSync.mockReturnValue(false);

    const { browserManager } = await import('../BrowserManager.js');
    await browserManager.initialize();
    await browserManager.screenshot('test.png');

    expect(mockMkdirSync).toHaveBeenCalled();
  });
});
