import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock AppDataSource
vi.mock('../../config/index.js', () => ({
  AppDataSource: {
    isInitialized: false,
    initialize: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined)
  }
}));

// Mock BradescoRepository
vi.mock('../../repositories/index.js', () => ({
  BradescoRepository: vi.fn().mockImplementation(() => ({
    inserirEmLote: vi.fn().mockResolvedValue({
      total: 10,
      inseridos: 10,
      erros: 0
    })
  }))
}));

// Mock logger
vi.mock('../../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('DatabaseService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export DatabaseService class', async () => {
    const { DatabaseService } = await import('../DatabaseService.js');
    expect(DatabaseService).toBeDefined();
  });

  it('should export databaseService singleton', async () => {
    const { databaseService } = await import('../DatabaseService.js');
    expect(databaseService).toBeDefined();
  });

  describe('init', () => {
    it('should initialize database connection', async () => {
      const { DatabaseService } = await import('../DatabaseService.js');
      const service = new DatabaseService();

      await expect(service.init()).resolves.not.toThrow();
    });

    it('should not reinitialize if already initialized', async () => {
      const { DatabaseService } = await import('../DatabaseService.js');
      const service = new DatabaseService();

      await service.init();
      await service.init();
      // Should not throw
    });
  });

  describe('close', () => {
    it('should close database connection', async () => {
      const { DatabaseService } = await import('../DatabaseService.js');
      const service = new DatabaseService();

      await service.init();
      await expect(service.close()).resolves.not.toThrow();
    });
  });

  describe('processarEInserir', () => {
    it('should process and insert guias', async () => {
      const { DatabaseService } = await import('../DatabaseService.js');
      const service = new DatabaseService();

      const guias = [
        {
          registroANS: '123',
          numeroDoDemorstrativo: '456',
          nomeDaOperadora: 'Test',
          cnpjOperadora: '12345678901234',
          dataEmissao: '01/01/2025',
          codigoNaOperadora: '789',
          codigoCNES: '111',
          numeroDolote: '222',
          numeroDoProtocolo: '333',
          dataDoProtocolo: '02/01/2025',
          codigoDaSituacaoDoProtocolo: 'OK',
          numeroDaGuiaNoPrestador: '444',
          numeroDaGuiaAtribuidaPelaOperadora: '555',
          senha: '666',
          numeroDaCarteira: '777',
          codigoDaSituacaoDaGuia: 'PAGA',
          sequencialDaReanaliseDaGuia: '',
          valorInformadoGuia: '100.00',
          valorProcessadoGuia: '100.00',
          valorLiberadoGuia: '100.00',
          valorGlosaGuia: '0.00',
          valorInformadoProtocolo: '100.00',
          valorProcessadoProtocolo: '100.00',
          valorLiberadoProtocolo: '100.00',
          valorGlosaProtocolo: '0.00',
          dataRealizacao: '01/01/2025',
          codigoTabela: '22',
          sequencialItem: '1',
          codigoServico: '10101012',
          descricaoServico: 'Consulta',
          grauParticipacao: '00',
          valorInformadoItem: '100.00',
          quantidadeExecutada: '1',
          valorProcessadoItem: '100.00',
          valorLiberadoItem: '100.00',
          valorGlosaItem: '0.00',
          codigoGlosaItem: '',
          dataPagamento: '10/01/2025'
        }
      ];

      const result = await service.processarEInserir(guias);

      expect(result).toBeDefined();
      expect(result.insercao).toBeDefined();
      expect(result.insercao.total).toBe(10);
      expect(result.insercao.inseridos).toBe(10);
      expect(result.insercao.erros).toBe(0);
    });

    it('should handle empty guias array', async () => {
      vi.resetModules();

      vi.mock('../../repositories/index.js', () => ({
        BradescoRepository: vi.fn().mockImplementation(() => ({
          inserirEmLote: vi.fn().mockResolvedValue({
            total: 0,
            inseridos: 0,
            erros: 0
          })
        }))
      }));

      const { DatabaseService } = await import('../DatabaseService.js');
      const service = new DatabaseService();

      const result = await service.processarEInserir([]);
      expect(result.insercao.total).toBe(0);
    });
  });
});
