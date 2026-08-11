import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  },
  logHeader: vi.fn(),
  logSection: vi.fn()
}));

describe('ProtocoloApiService', () => {
  const mockApiClient = {
    post: vi.fn(),
    get: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export ProtocoloApiService class', async () => {
    const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
    expect(ProtocoloApiService).toBeDefined();
  });

  it('should create instance with apiClient', async () => {
    const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
    const service = new ProtocoloApiService(mockApiClient as any);
    expect(service).toBeInstanceOf(ProtocoloApiService);
  });

  describe('buscarPorPeriodo', () => {
    it('should make POST request to search endpoint', async () => {
      mockApiClient.post.mockResolvedValue({
        status: 200,
        html: '<html></html>'
      });

      const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
      const service = new ProtocoloApiService(mockApiClient as any);

      const result = await service.buscarPorPeriodo({
        cdReferencia: '123',
        cnpjCpf: '12345678901234',
        dataIni: '01/01/2025',
        dataFim: '31/01/2025'
      });

      expect(mockApiClient.post).toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('should throw error on non-200 response', async () => {
      mockApiClient.post.mockResolvedValue({
        status: 500,
        html: 'Error'
      });

      const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
      const service = new ProtocoloApiService(mockApiClient as any);

      await expect(service.buscarPorPeriodo({
        cdReferencia: '123',
        cnpjCpf: '12345678901234',
        dataIni: '01/01/2025',
        dataFim: '31/01/2025'
      })).rejects.toThrow('Erro na busca de protocolos');
    });

    it('should parse protocolos from HTML with submeterXML', async () => {
      const htmlWithProtocolo = `
        <html>
          <table>
            <tr>
              <td><span class="off">BRADESCO</span></td>
              <td><a href="#" onclick="submeterXML('/PCBS/obterCM.do','892998','45045973','341218066188','4.01.00','05.01.2025','421715')">341218066188</a></td>
              <td>05/01/2025</td>
            </tr>
          </table>
          <span>10 itens encontrados</span>
        </html>
      `;
      mockApiClient.post.mockResolvedValue({
        status: 200,
        html: htmlWithProtocolo
      });

      const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
      const service = new ProtocoloApiService(mockApiClient as any);

      const result = await service.buscarPorPeriodo({
        cdReferencia: '123',
        cnpjCpf: '12345678901234',
        dataIni: '01/01/2025',
        dataFim: '31/01/2025'
      });

      expect(result).toHaveLength(1);
      expect(result[0].codProtocolo).toBe('341218066188');
      expect(result[0].seqProtocolo).toBe('45045973');
      expect(result[0].cdOperadora).toBe('421715');
    });

    it('should handle pagination', async () => {
      const htmlWithPagination = `
        <html>
          <a href="?d-12345-p=2">Page 2</a>
          <span>15 itens encontrados</span>
          <a href="#" onclick="submeterXML('/PCBS/obterCM.do','892998','45045973','341218066188','4.01.00','05.01.2025','421715')">341218066188</a>
        </html>
      `;
      mockApiClient.post.mockResolvedValue({
        status: 200,
        html: htmlWithPagination
      });
      mockApiClient.get.mockResolvedValue({
        status: 200,
        html: '<html></html>'
      });

      const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
      const service = new ProtocoloApiService(mockApiClient as any);

      const result = await service.buscarPorPeriodo({
        cdReferencia: '123',
        cnpjCpf: '12345678901234',
        dataIni: '01/01/2025',
        dataFim: '31/01/2025'
      });

      expect(result.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('buscarTodosPeriodo', () => {
    it('should call buscarPorPeriodo and remove duplicates', async () => {
      mockApiClient.post.mockResolvedValue({
        status: 200,
        html: `
          <html>
            <a href="#" onclick="submeterXML('/PCBS/obterCM.do','123','456','789','4.01.00','05.01.2025','999')">789</a>
            <a href="#" onclick="submeterXML('/PCBS/obterCM.do','123','456','789','4.01.00','05.01.2025','999')">789</a>
          </html>
        `
      });

      const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
      const service = new ProtocoloApiService(mockApiClient as any);

      const result = await service.buscarTodosPeriodo(
        ['123'],
        '12345678901234',
        '01/01/2025',
        '31/01/2025'
      );

      expect(result).toHaveLength(1);
    });
  });

  describe('retry on 503', () => {
    it('should retry on 503 error', async () => {
      mockApiClient.post
        .mockResolvedValueOnce({ status: 503, html: '' })
        .mockResolvedValueOnce({ status: 200, html: '<html></html>' });

      const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
      const service = new ProtocoloApiService(mockApiClient as any);

      const result = await service.buscarPorPeriodo({
        cdReferencia: '123',
        cnpjCpf: '12345678901234',
        dataIni: '01/01/2025',
        dataFim: '31/01/2025'
      });

      expect(mockApiClient.post).toHaveBeenCalledTimes(2);
      expect(result).toEqual([]);
    });

    it('should fail after max retries', async () => {
      mockApiClient.post.mockResolvedValue({ status: 503, html: '' });

      const { ProtocoloApiService } = await import('../ProtocoloApiService.js');
      const service = new ProtocoloApiService(mockApiClient as any);

      await expect(service.buscarPorPeriodo({
        cdReferencia: '123',
        cnpjCpf: '12345678901234',
        dataIni: '01/01/2025',
        dataFim: '31/01/2025'
      })).rejects.toThrow();
    });
  });
});
