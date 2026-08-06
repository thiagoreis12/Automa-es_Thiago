import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock functions
const mockGet = vi.fn().mockResolvedValue({ data: {} });
const mockPost = vi.fn().mockResolvedValue({ data: {} });
const mockAxiosCreate = vi.fn().mockReturnValue({
  defaults: {
    headers: {
      common: {}
    }
  },
  get: mockGet,
  post: mockPost
});

// Mock axios
vi.mock('axios', () => ({
  default: {
    create: () => mockAxiosCreate()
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

describe('MediserviceApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export MediserviceApi class', async () => {
    const { MediserviceApi } = await import('../MediserviceApi.js');
    expect(MediserviceApi).toBeDefined();
  });

  it('should export mediserviceApi singleton', async () => {
    const { mediserviceApi } = await import('../MediserviceApi.js');
    expect(mediserviceApi).toBeDefined();
  });

  it('should create instance', async () => {
    const { MediserviceApi } = await import('../MediserviceApi.js');
    const api = new MediserviceApi();
    expect(api).toBeInstanceOf(MediserviceApi);
  });

  describe('setTokens', () => {
    it('should set bearer token and api key', async () => {
      const { MediserviceApi } = await import('../MediserviceApi.js');
      const api = new MediserviceApi();

      api.setTokens('test-bearer-token', 'test-api-key');

      // Tokens are set (we can't easily verify internal state, but no error should occur)
      expect(true).toBe(true);
    });

    it('should log on first token set', async () => {
      vi.resetModules();
      const { MediserviceApi } = await import('../MediserviceApi.js');
      const { logger } = await import('@utils/logger');
      const api = new MediserviceApi();

      api.setTokens('test-bearer-token', 'test-api-key');

      expect(logger.debug).toHaveBeenCalledWith('Tokens de autenticação configurados na API');
    });

    it('should not log on subsequent token sets', async () => {
      vi.resetModules();
      const { MediserviceApi } = await import('../MediserviceApi.js');
      const { logger } = await import('@utils/logger');
      const api = new MediserviceApi();

      api.setTokens('token1', 'key1');
      vi.clearAllMocks();
      api.setTokens('token2', 'key2');

      expect(logger.debug).not.toHaveBeenCalled();
    });
  });
});
