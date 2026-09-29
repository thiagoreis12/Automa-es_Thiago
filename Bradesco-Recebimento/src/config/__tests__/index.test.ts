import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// O config chama dotenv.config() ao ser importado. Sem neutralizar isso, quem
// decide o resultado e o .env da maquina (aqui, NODE_ENV=production) e o teste
// passa ou falha dependendo de quem roda.
vi.mock('dotenv', () => ({ default: { config: vi.fn() } }));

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
    delete process.env.CAPSOLVER_API;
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
    expect(config.downloadsDir).toMatch(/downloads|Arquivos_Dowloads_Cl/i);
    expect(config.protocolosDir).toContain('Protocolos');
    expect(config.screenshotsDir).toContain('screenshots');
  });

  it('should have browser configuration', async () => {
    const { config } = await import('../index.js');

    expect(config.browser).toBeDefined();
    expect(config.browser.viewport).toEqual({ width: 1920, height: 1080 });
  });

  it('should have urls configuration', async () => {
    const { config } = await import('../index.js');

    expect(config.urls).toBeDefined();
    expect(config.urls.login).toContain('bradescosaude.com.br');
  });

  it('should have capsolver configuration', async () => {
    const { config } = await import('../index.js');

    expect(config.capsolver).toBeDefined();
    expect(config.capsolver.apiUrl).toBe('https://api.capsolver.com');
  });

  it('should have recaptcha configuration', async () => {
    const { config } = await import('../index.js');

    expect(config.recaptcha).toBeDefined();
    expect(config.recaptcha.siteKey).toBeDefined();
    expect(config.recaptcha.isInvisible).toBe(true);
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
});
