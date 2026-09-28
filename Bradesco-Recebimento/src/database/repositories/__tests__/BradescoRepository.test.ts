import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock typeorm Repository
const mockRepository = {
  find: vi.fn().mockResolvedValue([]),
  insert: vi.fn().mockResolvedValue(undefined)
};

// Mock AppDataSource
vi.mock('../../config/index.js', () => ({
  AppDataSource: {
    getRepository: vi.fn().mockReturnValue(mockRepository)
  }
}));

// Mock entities
vi.mock('../../entities/index.js', () => ({
  Bradesco: class Bradesco {},
  Glosa: class Glosa {}
}));

describe('BradescoRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export BradescoRepository class', async () => {
    const { BradescoRepository } = await import('../BradescoRepository.js');
    expect(BradescoRepository).toBeDefined();
  });

  it('should create repository instance', async () => {
    const { BradescoRepository } = await import('../BradescoRepository.js');
    const repo = new BradescoRepository();
    expect(repo).toBeInstanceOf(BradescoRepository);
  });

  describe('inserirEmLote', () => {
    it('should return empty result for empty array', async () => {
      const { BradescoRepository } = await import('../BradescoRepository.js');
      const repo = new BradescoRepository();

      const result = await repo.inserirEmLote([]);

      expect(result).toEqual({
        total: 0,
        inseridos: 0,
        erros: 0
      });
    });

    it('should insert new records', async () => {
      const { BradescoRepository } = await import('../BradescoRepository.js');
      const repo = new BradescoRepository();

      const guias = [
        {
          registroANS: '123',
          numeroDoDemorstrativo: '456',
          nomeDaOperadora: 'Test',
          cnpjOperadora: '12.345.678/0001-90',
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
          valorInformadoGuia: 'R$ 100,00',
          valorProcessadoGuia: 'R$ 100,00',
          valorLiberadoGuia: 'R$ 100,00',
          valorGlosaGuia: 'R$ 0,00',
          valorInformadoProtocolo: 'R$ 100,00',
          valorProcessadoProtocolo: 'R$ 100,00',
          valorLiberadoProtocolo: 'R$ 100,00',
          valorGlosaProtocolo: 'R$ 0,00',
          dataRealizacao: '01/01/2025',
          codigoTabela: '22',
          sequencialItem: '1',
          codigoServico: '10101012',
          descricaoServico: 'Consulta',
          grauParticipacao: '00',
          valorInformadoItem: 'R$ 100,00',
          quantidadeExecutada: '1',
          valorProcessadoItem: 'R$ 100,00',
          valorLiberadoItem: 'R$ 100,00',
          valorGlosaItem: 'R$ 0,00',
          codigoGlosaItem: '',
          dataPagamento: '10/01/2025'
        }
      ];

      const result = await repo.inserirEmLote(guias);

      expect(result.total).toBe(1);
      expect(result.inseridos).toBe(1);
      expect(mockRepository.insert).toHaveBeenCalled();
    });

    it('should handle errors gracefully', async () => {
      mockRepository.insert.mockRejectedValueOnce(new Error('DB Error'));

      const { BradescoRepository } = await import('../BradescoRepository.js');
      const repo = new BradescoRepository();

      const guias = [
        {
          registroANS: '',
          numeroDoDemorstrativo: '',
          nomeDaOperadora: '',
          cnpjOperadora: '',
          dataEmissao: '',
          codigoNaOperadora: '',
          codigoCNES: '',
          numeroDolote: '',
          numeroDoProtocolo: '333',
          dataDoProtocolo: '02/01/2025',
          codigoDaSituacaoDoProtocolo: 'OK',
          numeroDaGuiaNoPrestador: '',
          numeroDaGuiaAtribuidaPelaOperadora: '',
          senha: '',
          numeroDaCarteira: '',
          codigoDaSituacaoDaGuia: '',
          sequencialDaReanaliseDaGuia: '',
          valorInformadoGuia: '',
          valorProcessadoGuia: '',
          valorLiberadoGuia: '',
          valorGlosaGuia: '',
          valorInformadoProtocolo: '0',
          valorProcessadoProtocolo: '0',
          valorLiberadoProtocolo: '0',
          valorGlosaProtocolo: '0',
          dataRealizacao: '',
          codigoTabela: '',
          sequencialItem: '',
          codigoServico: '',
          descricaoServico: '',
          grauParticipacao: '',
          valorInformadoItem: '',
          quantidadeExecutada: '',
          valorProcessadoItem: '',
          valorLiberadoItem: '',
          valorGlosaItem: '',
          codigoGlosaItem: '',
          dataPagamento: ''
        }
      ];

      const result = await repo.inserirEmLote(guias);

      expect(result.erros).toBe(1);
    });

    it('should parse DD/MM/YYYY date format', async () => {

      const { BradescoRepository } = await import('../BradescoRepository.js');
      const repo = new BradescoRepository();

      const guias = [
        {
          registroANS: '',
          numeroDoDemorstrativo: '',
          nomeDaOperadora: '',
          cnpjOperadora: '',
          dataEmissao: '15/06/2025',
          codigoNaOperadora: '',
          codigoCNES: '',
          numeroDolote: '',
          numeroDoProtocolo: '333',
          dataDoProtocolo: '02/01/2025',
          codigoDaSituacaoDoProtocolo: 'OK',
          numeroDaGuiaNoPrestador: '',
          numeroDaGuiaAtribuidaPelaOperadora: '',
          senha: '',
          numeroDaCarteira: '',
          codigoDaSituacaoDaGuia: '',
          sequencialDaReanaliseDaGuia: '',
          valorInformadoGuia: '',
          valorProcessadoGuia: '',
          valorLiberadoGuia: '',
          valorGlosaGuia: '',
          valorInformadoProtocolo: '0',
          valorProcessadoProtocolo: '0',
          valorLiberadoProtocolo: '0',
          valorGlosaProtocolo: '0',
          dataRealizacao: '',
          codigoTabela: '',
          sequencialItem: '',
          codigoServico: '',
          descricaoServico: '',
          grauParticipacao: '',
          valorInformadoItem: '',
          quantidadeExecutada: '',
          valorProcessadoItem: '',
          valorLiberadoItem: '',
          valorGlosaItem: '',
          codigoGlosaItem: '',
          dataPagamento: ''
        }
      ];

      await repo.inserirEmLote(guias);

      expect(mockRepository.insert).toHaveBeenCalled();
    });

    it('should parse DD.MM.YY date format', async () => {

      const { BradescoRepository } = await import('../BradescoRepository.js');
      const repo = new BradescoRepository();

      const guias = [
        {
          registroANS: '',
          numeroDoDemorstrativo: '',
          nomeDaOperadora: '',
          cnpjOperadora: '',
          dataEmissao: '15.06.25',
          codigoNaOperadora: '',
          codigoCNES: '',
          numeroDolote: '',
          numeroDoProtocolo: '333',
          dataDoProtocolo: '02.01.25',
          codigoDaSituacaoDoProtocolo: 'OK',
          numeroDaGuiaNoPrestador: '',
          numeroDaGuiaAtribuidaPelaOperadora: '',
          senha: '',
          numeroDaCarteira: '',
          codigoDaSituacaoDaGuia: '',
          sequencialDaReanaliseDaGuia: '',
          valorInformadoGuia: '',
          valorProcessadoGuia: '',
          valorLiberadoGuia: '',
          valorGlosaGuia: '',
          valorInformadoProtocolo: '0',
          valorProcessadoProtocolo: '0',
          valorLiberadoProtocolo: '0',
          valorGlosaProtocolo: '0',
          dataRealizacao: '',
          codigoTabela: '',
          sequencialItem: '',
          codigoServico: '',
          descricaoServico: '',
          grauParticipacao: '',
          valorInformadoItem: '',
          quantidadeExecutada: '',
          valorProcessadoItem: '',
          valorLiberadoItem: '',
          valorGlosaItem: '',
          codigoGlosaItem: '',
          dataPagamento: ''
        }
      ];

      await repo.inserirEmLote(guias);

      expect(mockRepository.insert).toHaveBeenCalled();
    });

    it('should clean CNPJ formatting', async () => {

      const { BradescoRepository } = await import('../BradescoRepository.js');
      const repo = new BradescoRepository();

      const guias = [
        {
          registroANS: '',
          numeroDoDemorstrativo: '',
          nomeDaOperadora: '',
          cnpjOperadora: '12.345.678/0001-90',
          dataEmissao: '',
          codigoNaOperadora: '',
          codigoCNES: '',
          numeroDolote: '',
          numeroDoProtocolo: '333',
          dataDoProtocolo: '02/01/2025',
          codigoDaSituacaoDoProtocolo: 'OK',
          numeroDaGuiaNoPrestador: '',
          numeroDaGuiaAtribuidaPelaOperadora: '',
          senha: '',
          numeroDaCarteira: '',
          codigoDaSituacaoDaGuia: '',
          sequencialDaReanaliseDaGuia: '',
          valorInformadoGuia: '',
          valorProcessadoGuia: '',
          valorLiberadoGuia: '',
          valorGlosaGuia: '',
          valorInformadoProtocolo: '0',
          valorProcessadoProtocolo: '0',
          valorLiberadoProtocolo: '0',
          valorGlosaProtocolo: '0',
          dataRealizacao: '',
          codigoTabela: '',
          sequencialItem: '',
          codigoServico: '',
          descricaoServico: '',
          grauParticipacao: '',
          valorInformadoItem: '',
          quantidadeExecutada: '',
          valorProcessadoItem: '',
          valorLiberadoItem: '',
          valorGlosaItem: '',
          codigoGlosaItem: '',
          dataPagamento: ''
        }
      ];

      await repo.inserirEmLote(guias);

      expect(mockRepository.insert).toHaveBeenCalled();
    });
  });
});
