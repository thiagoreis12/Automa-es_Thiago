import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock global fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('ApiClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should export ApiClient class', async () => {
    const { ApiClient } = await import('../ApiClient.js');
    expect(ApiClient).toBeDefined();
  });

  it('should export apiClient singleton', async () => {
    const { apiClient } = await import('../ApiClient.js');
    expect(apiClient).toBeDefined();
  });

  it('should create instance with default base URL', async () => {
    const { ApiClient } = await import('../ApiClient.js');
    const client = new ApiClient();
    expect(client).toBeInstanceOf(ApiClient);
  });

  it('should create instance with custom base URL', async () => {
    const { ApiClient } = await import('../ApiClient.js');
    const client = new ApiClient('https://custom.api.com');
    expect(client).toBeInstanceOf(ApiClient);
  });

  describe('updateCookiesFromContext', () => {
    it('should update cookies from browser context', async () => {
      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      const mockContext = {
        cookies: vi.fn().mockResolvedValue([
          { name: 'session', value: 'abc123' },
          { name: 'token', value: 'xyz789' }
        ])
      };

      await client.updateCookiesFromContext(mockContext as any);

      expect(mockContext.cookies).toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('should make GET request', async () => {
      const mockResponse = {
        status: 200,
        text: vi.fn().mockResolvedValue('<html>Test</html>'),
        headers: new Map([['content-type', 'text/html']])
      };
      mockResponse.headers.forEach = vi.fn((cb) => {
        cb('text/html', 'content-type');
      });
      mockFetch.mockResolvedValue(mockResponse);

      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      const result = await client.get('/test');

      expect(result.status).toBe(200);
      expect(result.html).toBe('<html>Test</html>');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/test'),
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('should handle full URL', async () => {
      const mockResponse = {
        status: 200,
        text: vi.fn().mockResolvedValue(''),
        headers: new Map()
      };
      mockResponse.headers.forEach = vi.fn();
      mockFetch.mockResolvedValue(mockResponse);

      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      await client.get('https://external.com/api');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://external.com/api',
        expect.any(Object)
      );
    });
  });

  describe('post', () => {
    it('should make POST request with form data', async () => {
      const mockResponse = {
        status: 200,
        text: vi.fn().mockResolvedValue('<html>Response</html>'),
        headers: new Map()
      };
      mockResponse.headers.forEach = vi.fn();
      mockFetch.mockResolvedValue(mockResponse);

      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      const result = await client.post('/submit', {
        field1: 'value1',
        field2: 'value2'
      });

      expect(result.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/submit'),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/x-www-form-urlencoded'
          })
        })
      );
    });

    it('should handle array values in form data', async () => {
      const mockResponse = {
        status: 200,
        text: vi.fn().mockResolvedValue(''),
        headers: new Map()
      };
      mockResponse.headers.forEach = vi.fn();
      mockFetch.mockResolvedValue(mockResponse);

      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      await client.post('/submit', {
        checkbox: ['value1', 'value2', 'value3']
      });

      expect(mockFetch).toHaveBeenCalled();
    });

    it('nao repassa o header Cookie quando usa o request do contexto', async () => {
      const postSpy = vi.fn().mockResolvedValue({
        status: () => 200,
        text: vi.fn().mockResolvedValue(''),
        headers: () => ({})
      });

      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();
      await client.updateCookiesFromContext({
        cookies: vi.fn().mockResolvedValue([{ name: 'session', value: 'abc123' }]),
        request: { post: postSpy }
      } as any);

      await client.post('/submit', { test: 'value' });

      // O proprio contexto ja carrega os cookies; mandar o header de novo
      // duplicaria a sessao.
      expect(postSpy).toHaveBeenCalled();
      expect(postSpy.mock.calls[0][1].headers.Cookie).toBeUndefined();
    });

    it('preserva campos repetidos quando usa o request do contexto', async () => {
      const postSpy = vi.fn().mockResolvedValue({
        status: () => 200,
        text: vi.fn().mockResolvedValue(''),
        headers: () => ({})
      });

      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();
      await client.updateCookiesFromContext({
        cookies: vi.fn().mockResolvedValue([]),
        request: { post: postSpy }
      } as any);

      await client.post('/submit', { checkbox: ['a', 'b', 'c'] });

      // O portal espera uma ocorrencia do campo por operadora; serializar num
      // objeto deixaria so a ultima.
      expect(postSpy.mock.calls[0][1].data).toBe('checkbox=a&checkbox=b&checkbox=c');
    });
  });

  describe('parseFilenameFromDisposition', () => {
    it('extrai o filename de um Content-Disposition attachment', async () => {
      const { parseFilenameFromDisposition } = await import('../ApiClient.js');
      expect(parseFilenameFromDisposition('attachment; filename=demonstrativoEmpresas.zip')).toBe(
        'demonstrativoEmpresas.zip'
      );
    });

    it('lida com aspas e filename*', async () => {
      const { parseFilenameFromDisposition } = await import('../ApiClient.js');
      expect(parseFilenameFromDisposition('attachment; filename="arq.xml"')).toBe('arq.xml');
      expect(parseFilenameFromDisposition("attachment; filename*=UTF-8''rel%20a.zip")).toBe('rel a.zip');
    });

    it('retorna null quando nao ha disposition', async () => {
      const { parseFilenameFromDisposition } = await import('../ApiClient.js');
      expect(parseFilenameFromDisposition('')).toBeNull();
      expect(parseFilenameFromDisposition('inline')).toBeNull();
    });
  });

  describe('downloadBuffer', () => {
    it('baixa conteudo binario como Buffer com metadados', async () => {
      const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]);
      const mockResponse = {
        status: 200,
        arrayBuffer: vi.fn().mockResolvedValue(zipBytes.buffer),
        headers: new Map([
          ['content-type', 'application/zip'],
          ['content-disposition', 'attachment; filename=demonstrativoEmpresas.zip']
        ])
      };
      mockFetch.mockResolvedValue(mockResponse);

      const { ApiClient } = await import('../ApiClient.js');
      const client = new ApiClient();

      const result = await client.downloadBuffer('/PCBS-DemonstrativosTiss/obterCMXML.do?x=1');

      expect(result.status).toBe(200);
      expect(Buffer.isBuffer(result.buffer)).toBe(true);
      expect(result.buffer.length).toBe(5);
      expect(result.contentType).toBe('application/zip');
      expect(result.suggestedFilename).toBe('demonstrativoEmpresas.zip');
    });
  });
});
