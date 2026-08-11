import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock winston
vi.mock('winston', () => {
  const mockLogger = {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  };

  return {
    default: {
      createLogger: vi.fn().mockReturnValue(mockLogger),
      format: {
        combine: vi.fn(),
        timestamp: vi.fn().mockReturnValue({}),
        printf: vi.fn().mockReturnValue({}),
        errors: vi.fn().mockReturnValue({}),
      },
      transports: {
        Console: vi.fn(),
        File: vi.fn(),
      },
    },
  };
});

vi.mock('@config/index.js', () => ({
  config: {
    log: {
      level: 'info',
    },
    paths: {
      logs: '/tmp/logs',
    },
  },
}));

describe('logger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('logger instance', () => {
    it('deve exportar instancia do logger', async () => {
      const { logger } = await import('../logger.js');

      expect(logger).toBeDefined();
    });

    it('deve ter metodo info', async () => {
      const { logger } = await import('../logger.js');

      expect(typeof logger.info).toBe('function');
    });

    it('deve ter metodo debug', async () => {
      const { logger } = await import('../logger.js');

      expect(typeof logger.debug).toBe('function');
    });

    it('deve ter metodo error', async () => {
      const { logger } = await import('../logger.js');

      expect(typeof logger.error).toBe('function');
    });

    it('deve ter metodo warn', async () => {
      const { logger } = await import('../logger.js');

      expect(typeof logger.warn).toBe('function');
    });
  });

  describe('logHeader', () => {
    it('deve exportar funcao logHeader', async () => {
      const { logHeader } = await import('../logger.js');

      expect(typeof logHeader).toBe('function');
    });

    it('deve imprimir header formatado', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const { logHeader } = await import('../logger.js');
      logHeader('Test Header');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('logSection', () => {
    it('deve exportar funcao logSection', async () => {
      const { logSection } = await import('../logger.js');

      expect(typeof logSection).toBe('function');
    });

    it('deve imprimir secao formatada', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const { logSection } = await import('../logger.js');
      logSection('Test Section');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('logSuccess', () => {
    it('deve exportar funcao logSuccess', async () => {
      const { logSuccess } = await import('../logger.js');

      expect(typeof logSuccess).toBe('function');
    });

    it('deve imprimir mensagem de sucesso formatada', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const { logSuccess } = await import('../logger.js');
      logSuccess('Operation completed');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });
});

describe('cores ANSI', () => {
  it('deve usar cores para formatacao no terminal', async () => {
    const { logHeader, logSection, logSuccess } = await import('../logger.js');

    // Funcoes devem existir e ser executaveis
    expect(() => logHeader('test')).not.toThrow();
    expect(() => logSection('test')).not.toThrow();
    expect(() => logSuccess('test')).not.toThrow();
  });
});
