import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock playwright
vi.mock('playwright', () => ({
  chromium: {
    launch: vi.fn().mockResolvedValue({
      newContext: vi.fn().mockResolvedValue({
        setDefaultTimeout: vi.fn(),
        setDefaultNavigationTimeout: vi.fn(),
        addInitScript: vi.fn(),
        newPage: vi.fn().mockResolvedValue({
          goto: vi.fn().mockResolvedValue({ ok: () => true, status: () => 200 }),
          url: vi.fn().mockReturnValue('https://example.com'),
          screenshot: vi.fn().mockResolvedValue(undefined),
          on: vi.fn()
        }),
        cookies: vi.fn().mockResolvedValue([])
      }),
      close: vi.fn().mockResolvedValue(undefined)
    })
  }
}));

// Mock fs
vi.mock('fs', () => ({
  mkdirSync: vi.fn()
}));

// Mock config
vi.mock('../../config/index.js', () => ({
  config: {
    browser: {
      headless: true,
      slowMo: 0,
      timeout: 30000,
      viewport: { width: 1920, height: 1080 }
    },
    logsDir: '/tmp/logs',
    downloadsDir: '/tmp/downloads',
    screenshotsDir: '/tmp/screenshots'
  }
}));

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock retry
vi.mock('../../utils/retry.js', () => ({
  retry: vi.fn((fn) => fn())
}));

describe('BrowserManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it('should export browserManager singleton', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(browserManager).toBeDefined();
  });

  it('should have init method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.init).toBe('function');
  });

  it('should have navigateTo method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.navigateTo).toBe('function');
  });

  it('should have screenshot method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.screenshot).toBe('function');
  });

  it('should have close method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.close).toBe('function');
  });

  it('should have getContext method', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    expect(typeof browserManager.getContext).toBe('function');
  });

  it('should initialize browser and return page', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    const page = await browserManager.init();
    expect(page).toBeDefined();
  });

  it('should create directories on init', async () => {
    const fs = await import('fs');
    const { browserManager } = await import('../BrowserManager.js');
    await browserManager.init();
    expect(fs.mkdirSync).toHaveBeenCalled();
  });

  it('should close browser without error', async () => {
    const { browserManager } = await import('../BrowserManager.js');
    await browserManager.init();
    await expect(browserManager.close()).resolves.not.toThrow();
  });

  it('should handle close when browser is not initialized', async () => {
    vi.resetModules();
    const { browserManager } = await import('../BrowserManager.js');
    await expect(browserManager.close()).resolves.not.toThrow();
  });

  it('should return null context before init', async () => {
    vi.resetModules();
    const { browserManager } = await import('../BrowserManager.js');
    expect(browserManager.getContext()).toBeNull();
  });
});
