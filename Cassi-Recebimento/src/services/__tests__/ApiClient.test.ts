import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { BrowserContext } from 'playwright';

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('ApiClient', () => {
  let mockContext: BrowserContext;

  beforeEach(() => {
    vi.clearAllMocks();

    mockContext = {
      cookies: vi.fn().mockResolvedValue([
        { name: 'session', value: 'abc123' },
        { name: 'auth', value: 'token456' },
      ]),
    } as unknown as BrowserContext;

    mockFetch.mockResolvedValue({
      ok: true,
      text: vi.fn().mockResolvedValue('<html>Response</html>'),
    });
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('constructor', () => {
    it('deve criar instancia do ApiClient', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      expect(client).toBeDefined();
    });
  });

  describe('captureCookies', () => {
    it('deve capturar cookies do contexto do navegador', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      await client.captureCookies(mockContext);

      expect(mockContext.cookies).toHaveBeenCalled();
    });
  });

  describe('postForm', () => {
    it('deve fazer POST com form data', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      await client.captureCookies(mockContext);

      const result = await client.postForm('/test/path', {
        field1: 'value1',
        field2: 'value2',
      });

      expect(mockFetch).toHaveBeenCalledWith(
        'https://servicosonline.cassi.com.br/test/path',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/x-www-form-urlencoded',
          }),
        })
      );
      expect(result).toBe('<html>Response</html>');
    });

    it('deve usar URL completa quando fornecida', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      await client.captureCookies(mockContext);

      await client.postForm('https://outro.site.com/path', { field: 'value' });

      expect(mockFetch).toHaveBeenCalledWith(
        'https://outro.site.com/path',
        expect.any(Object)
      );
    });

    it('deve incluir cookies no header', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      await client.captureCookies(mockContext);

      await client.postForm('/test', { field: 'value' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            Cookie: 'session=abc123; auth=token456',
          }),
        })
      );
    });

    it('deve lancar erro imediatamente quando 4xx (nao retentavel)', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      });

      await client.captureCookies(mockContext);

      await expect(client.postForm('/test', {})).rejects.toThrow('HTTP 404');
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('faz retry em erro de conexao (fetch failed) e depois lanca', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      mockFetch.mockRejectedValue(new TypeError('fetch failed'));

      await client.captureCookies(mockContext);

      // maxRetries=2, delay=0 para o teste ser rapido
      await expect(client.postForm('/test', {}, 2, 0)).rejects.toThrow('fetch failed');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('apiClient singleton', () => {
    it('deve exportar instancia singleton', async () => {
      const { apiClient } = await import('../ApiClient.js');

      expect(apiClient).toBeDefined();
      expect(typeof apiClient.captureCookies).toBe('function');
      expect(typeof apiClient.postForm).toBe('function');
    });
  });
});
