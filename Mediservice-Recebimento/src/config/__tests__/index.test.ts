import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock dotenv before importing config
vi.mock('dotenv', () => ({
  default: {
    config: vi.fn()
  }
}));

describe('config', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('should export config object with default values', async () => {
    delete process.env.NODE_ENV;
    delete process.env.HEADLESS;
    delete process.env.SLOW_MO;
    delete process.env.TIMEOUT;
    delete process.env.LOG_LEVEL;

    const { config } = await import('../index.js');

    expect(config).toBeDefined();
    expect(config.env).toBe('development');
    expect(config.isProduction).toBe(false);
    expect(config.browser.headless).toBe(false);
    expect(config.browser.slowMo).toBe(0);
    expect(config.browser.timeout).toBe(30000);
    expect(config.logLevel).toBe('info');
  });

  it('should have correct directory paths', async () => {
    const { config } = await import('../index.js');

    expect(config.rootDir).toBeDefined();
    expect(config.logsDir).toContain('logs');
    expect(config.screenshotsDir).toContain('screenshots');
  });

  it('should have browser configuration', async () => {
    const { config } = await import('../index.js');

    expect(config.browser).toBeDefined();
    expect(typeof config.browser.headless).toBe('boolean');
    expect(typeof config.browser.slowMo).toBe('number');
    expect(typeof config.browser.timeout).toBe('number');
  });

  it('should have urls configuration', async () => {
    const { config } = await import('../index.js');

    expect(config.urls).toBeDefined();
    expect(config.urls.login).toContain('mediservice.com.br');
  });

  it('should have capmonster configuration', async () => {
    const { config } = await import('../index.js');

    expect(config.capmonster).toBeDefined();
    expect(config.capmonster.apiUrl).toBe('https://api.capmonster.cloud');
  });

  it('should respect HEADLESS environment variable', async () => {
    process.env.HEADLESS = 'true';
    vi.resetModules();

    const { config } = await import('../index.js');
    expect(config.browser.headless).toBe(true);
  });

  it('should respect NODE_ENV production', async () => {
    process.env.NODE_ENV = 'production';
    vi.resetModules();

    const { config } = await import('../index.js');
    expect(config.env).toBe('production');
    expect(config.isProduction).toBe(true);
  });

  it('should parse SLOW_MO as integer', async () => {
    process.env.SLOW_MO = '100';
    vi.resetModules();

    const { config } = await import('../index.js');
    expect(config.browser.slowMo).toBe(100);
  });

  it('should parse TIMEOUT as integer', async () => {
    process.env.TIMEOUT = '60000';
    vi.resetModules();

    const { config } = await import('../index.js');
    expect(config.browser.timeout).toBe(60000);
  });
});
