import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BrowserContext } from 'playwright';

// Mock dependencies
vi.mock('../ApiClient.js', () => ({
  apiClient: {
    captureCookies: vi.fn().mockResolvedValue(undefined),
    postForm: vi.fn().mockResolvedValue('<html></html>'),
  },
}));

vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('@config/index.js', () => ({
  config: {
    paths: {
      downloads: '/tmp/downloads',
    },
  },
}));

vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(true),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
}));

describe('DemonstrativoService', () => {
  let mockContext: BrowserContext;

  beforeEach(() => {
    vi.clearAllMocks();

    mockContext = {
      cookies: vi.fn().mockResolvedValue([]),
    } as unknown as BrowserContext;
  });

  describe('constructor', () => {
    it('deve criar instancia do DemonstrativoService', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService();

      expect(service).toBeDefined();
    });
  });

  describe('init', () => {
    it('deve inicializar capturando cookies do contexto', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const { apiClient } = await import('../ApiClient.js');

      const service = new DemonstrativoService();
      await service.init(mockContext);

      expect(apiClient.captureCookies).toHaveBeenCalledWith(mockContext);
    });
  });

  describe('buscarProtocolos', () => {
    it('deve buscar protocolos por periodo', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const { apiClient } = await import('../ApiClient.js');

      // Mock HTML com protocolos
      (apiClient.postForm as any).mockResolvedValueOnce(`
        <form action="Exibir">
          <input name="numeroProtocolo" value="12345">
          <input name="dataPagamento" value="02/01/2025 00:00:00">
        </form>
        <form action="Exibir">
          <input name="numeroProtocolo" value="67890">
          <input name="dataPagamento" value="03/01/2025 00:00:00">
        </form>
      `);

      const service = new DemonstrativoService();
      const protocolos = await service.buscarProtocolos('01/01/2025', '31/01/2025');

      expect(apiClient.postForm).toHaveBeenCalledWith(
        expect.stringContaining('Consultar'),
        expect.objectContaining({
          DataInicial: '01/01/2025',
          DataFinal: '31/01/2025',
        })
      );
      expect(protocolos).toHaveLength(2);
      expect(protocolos[0].numeroProtocolo).toBe('12345');
    });

    it('deve retornar array vazio quando nao ha protocolos', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const { apiClient } = await import('../ApiClient.js');

      (apiClient.postForm as any).mockResolvedValueOnce('<html><body>Nenhum resultado</body></html>');

      const service = new DemonstrativoService();
      const protocolos = await service.buscarProtocolos('01/01/2025', '31/01/2025');

      expect(protocolos).toHaveLength(0);
    });
  });

  describe('buscarDemonstrativo', () => {
    it('deve buscar detalhes de um protocolo', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const { apiClient } = await import('../ApiClient.js');

      // Mock XML response
      (apiClient.postForm as any)
        .mockResolvedValueOnce('<?xml version="1.0"?><mensagemTISS>...</mensagemTISS>')
        .mockResolvedValueOnce('<html><body>Details</body></html>');

      const service = new DemonstrativoService();
      const protocolo = {
        numeroProtocolo: '12345',
        dataPagamento: '02/01/2025',
      };

      const result = await service.buscarDemonstrativo(protocolo, 'Ortodoc');

      expect(result).toBeDefined();
      expect(result.protocolo).toBe(protocolo);
    });
  });

  describe('baixarXml', () => {
    it('deve baixar XML do protocolo', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const { apiClient } = await import('../ApiClient.js');

      (apiClient.postForm as any).mockResolvedValueOnce(
        '<?xml version="1.0"?><mensagemTISS>XML Content</mensagemTISS>'
      );

      const service = new DemonstrativoService();
      const protocolo = {
        numeroProtocolo: '12345',
        dataPagamento: '02/01/2025',
      };

      const result = await service.baixarXml(protocolo, 'Ortodoc');

      expect(result).toContain('<?xml');
    });

    it('deve retornar undefined quando resposta nao e XML', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const { apiClient } = await import('../ApiClient.js');

      (apiClient.postForm as any).mockResolvedValueOnce('<html>Not XML</html>');

      const service = new DemonstrativoService();
      const protocolo = {
        numeroProtocolo: '12345',
        dataPagamento: '02/01/2025',
      };

      const result = await service.baixarXml(protocolo, 'Ortodoc');

      expect(result).toBeUndefined();
    });
  });

  describe('processarPeriodo', () => {
    it('deve processar todos os protocolos de um periodo', async () => {
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const { apiClient } = await import('../ApiClient.js');

      // Mock buscarProtocolos
      (apiClient.postForm as any)
        .mockResolvedValueOnce(`
          <form action="Exibir">
            <input name="numeroProtocolo" value="12345">
            <input name="dataPagamento" value="02/01/2025 00:00:00">
          </form>
        `)
        // Mock baixarXml
        .mockResolvedValueOnce('<?xml?><mensagemTISS>...</mensagemTISS>')
        // Mock buscarDemonstrativo HTML
        .mockResolvedValueOnce('<html>Details</html>');

      const service = new DemonstrativoService();
      const demonstrativos = await service.processarPeriodo('01/01/2025', '31/01/2025', 'Ortodoc');

      expect(demonstrativos).toHaveLength(1);
    });
  });

  describe('demonstrativoService singleton', () => {
    it('deve exportar instancia singleton', async () => {
      const { demonstrativoService } = await import('../DemonstrativoService.js');

      expect(demonstrativoService).toBeDefined();
      expect(typeof demonstrativoService.init).toBe('function');
      expect(typeof demonstrativoService.buscarProtocolos).toBe('function');
      expect(typeof demonstrativoService.buscarDemonstrativo).toBe('function');
      expect(typeof demonstrativoService.baixarXml).toBe('function');
      expect(typeof demonstrativoService.processarPeriodo).toBe('function');
    });
  });
});
