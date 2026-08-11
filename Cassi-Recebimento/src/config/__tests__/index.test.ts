import { describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('config', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('config object', () => {
    it('deve ter configuracao de environment', async () => {
      const { config } = await import('../index.js');

      expect(config.env).toBeDefined();
      expect(typeof config.env).toBe('string');
    });

    it('deve ter configuracao de browser', async () => {
      const { config } = await import('../index.js');

      expect(config.browser).toBeDefined();
      expect(typeof config.browser.headless).toBe('boolean');
      expect(typeof config.browser.slowMo).toBe('number');
      expect(typeof config.browser.timeout).toBe('number');
    });

    it('deve ter URLs configuradas', async () => {
      const { config } = await import('../index.js');

      expect(config.urls).toBeDefined();
      expect(config.urls.login).toContain('cassi.com.br');
      expect(config.urls.base).toContain('cassi.com.br');
    });

    it('deve ter paths configurados', async () => {
      const { config } = await import('../index.js');

      expect(config.paths).toBeDefined();
      expect(config.paths.logs).toBeDefined();
      expect(config.paths.downloads).toBeDefined();
      expect(config.paths.screenshots).toBeDefined();
    });

    it('deve ter configuracao de log', async () => {
      const { config } = await import('../index.js');

      expect(config.log).toBeDefined();
      expect(config.log.level).toBeDefined();
    });
  });

  describe('isDevelopment', () => {
    it('deve retornar true quando NODE_ENV e development', async () => {
      process.env.NODE_ENV = 'development';
      vi.resetModules();

      const { isDevelopment } = await import('../index.js');
      expect(isDevelopment()).toBe(true);
    });

    it('deve retornar false quando NODE_ENV e production', async () => {
      process.env.NODE_ENV = 'production';
      vi.resetModules();

      const { isDevelopment } = await import('../index.js');
      expect(isDevelopment()).toBe(false);
    });
  });

  describe('browser config', () => {
    it('deve parsear HEADLESS do env', async () => {
      process.env.HEADLESS = 'true';
      vi.resetModules();

      const { config } = await import('../index.js');
      expect(config.browser.headless).toBe(true);
    });

    it('deve parsear SLOW_MO do env', async () => {
      process.env.SLOW_MO = '100';
      vi.resetModules();

      const { config } = await import('../index.js');
      expect(config.browser.slowMo).toBe(100);
    });

    it('deve parsear TIMEOUT do env', async () => {
      process.env.TIMEOUT = '60000';
      vi.resetModules();

      const { config } = await import('../index.js');
      expect(config.browser.timeout).toBe(60000);
    });

    it('deve usar valores padrao quando env nao definido', async () => {
      delete process.env.HEADLESS;
      delete process.env.SLOW_MO;
      delete process.env.TIMEOUT;
      vi.resetModules();

      const { config } = await import('../index.js');
      expect(config.browser.headless).toBe(false);
      expect(config.browser.slowMo).toBe(0);
      expect(config.browser.timeout).toBe(30000);
    });
  });
});
