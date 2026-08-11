import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock config
vi.mock('@config/index', () => ({
  config: {
    logLevel: 'info',
    logsDir: '/tmp/logs'
  }
}));

// Mock winston
vi.mock('winston', () => {
  const mockLogger = {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  };

  return {
    default: {
      createLogger: vi.fn().mockReturnValue(mockLogger),
      format: {
        combine: vi.fn(),
        timestamp: vi.fn(),
        printf: vi.fn().mockReturnValue(vi.fn()),
        errors: vi.fn()
      },
      transports: {
        Console: vi.fn(),
        File: vi.fn()
      }
    },
    createLogger: vi.fn().mockReturnValue(mockLogger),
    format: {
      combine: vi.fn(),
      timestamp: vi.fn(),
      printf: vi.fn().mockReturnValue(vi.fn()),
      errors: vi.fn()
    },
    transports: {
      Console: vi.fn(),
      File: vi.fn()
    }
  };
});

describe('logger', () => {
  let originalConsoleLog: typeof console.log;

  beforeEach(() => {
    vi.clearAllMocks();
    originalConsoleLog = console.log;
    console.log = vi.fn();
  });

  afterEach(() => {
    console.log = originalConsoleLog;
  });

  it('should export logger', async () => {
    const { logger } = await import('../logger.js');
    expect(logger).toBeDefined();
  });

  it('should have info method', async () => {
    const { logger } = await import('../logger.js');
    expect(typeof logger.info).toBe('function');
  });

  it('should have debug method', async () => {
    const { logger } = await import('../logger.js');
    expect(typeof logger.debug).toBe('function');
  });

  it('should have warn method', async () => {
    const { logger } = await import('../logger.js');
    expect(typeof logger.warn).toBe('function');
  });

  it('should have error method', async () => {
    const { logger } = await import('../logger.js');
    expect(typeof logger.error).toBe('function');
  });

  describe('logHeader', () => {
    it('should export logHeader function', async () => {
      const { logHeader } = await import('../logger.js');
      expect(typeof logHeader).toBe('function');
    });

    it('should print formatted header', async () => {
      const { logHeader } = await import('../logger.js');
      logHeader('Test Header');
      expect(console.log).toHaveBeenCalled();
    });
  });

  describe('logSection', () => {
    it('should export logSection function', async () => {
      const { logSection } = await import('../logger.js');
      expect(typeof logSection).toBe('function');
    });

    it('should print formatted section', async () => {
      const { logSection } = await import('../logger.js');
      logSection('Test Section');
      expect(console.log).toHaveBeenCalled();
    });
  });

  describe('logSuccess', () => {
    it('should export logSuccess function', async () => {
      const { logSuccess } = await import('../logger.js');
      expect(typeof logSuccess).toBe('function');
    });

    it('should print success message', async () => {
      const { logSuccess } = await import('../logger.js');
      logSuccess('Test Success');
      expect(console.log).toHaveBeenCalled();
    });
  });

  describe('showSeparator', () => {
    it('should export showSeparator function', async () => {
      const { showSeparator } = await import('../logger.js');
      expect(typeof showSeparator).toBe('function');
    });

    it('should print separator', async () => {
      const { showSeparator } = await import('../logger.js');
      showSeparator();
      expect(console.log).toHaveBeenCalled();
    });
  });
});
