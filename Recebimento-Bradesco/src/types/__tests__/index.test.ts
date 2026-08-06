import { describe, it, expect } from 'vitest';
import { EXCEL_HEADERS } from '../index.js';

describe('types/index', () => {
  describe('EXCEL_HEADERS', () => {
    it('should export EXCEL_HEADERS constant', () => {
      expect(EXCEL_HEADERS).toBeDefined();
    });

    it('should have all required headers', () => {
      // Dados da Operadora
      expect(EXCEL_HEADERS.registroANS).toBe('Registro ANS');
      expect(EXCEL_HEADERS.numeroDoDemorstrativo).toBe('Numero do Demonstrativo');
      expect(EXCEL_HEADERS.nomeDaOperadora).toBe('Nome da Operadora');
      expect(EXCEL_HEADERS.cnpjOperadora).toBe('CNPJ Operadora');
      expect(EXCEL_HEADERS.dataEmissao).toBe('Data Emissao');

      // Dados do Prestador
      expect(EXCEL_HEADERS.codigoNaOperadora).toBe('Codigo na Operadora');
      expect(EXCEL_HEADERS.codigoCNES).toBe('Codigo CNES');

      // Dados do Lote/Protocolo
      expect(EXCEL_HEADERS.numeroDolote).toBe('Numero do Lote');
      expect(EXCEL_HEADERS.numeroDoProtocolo).toBe('Numero do Protocolo');
      expect(EXCEL_HEADERS.dataDoProtocolo).toBe('Data do Protocolo');
      expect(EXCEL_HEADERS.codigoDaSituacaoDoProtocolo).toBe('Situacao do Protocolo');

      // Dados da Guia
      expect(EXCEL_HEADERS.numeroDaGuiaNoPrestador).toBe('Guia Prestador');
      expect(EXCEL_HEADERS.numeroDaGuiaAtribuidaPelaOperadora).toBe('Guia Operadora');
      expect(EXCEL_HEADERS.senha).toBe('Senha');
      expect(EXCEL_HEADERS.numeroDaCarteira).toBe('Carteirinha');
      expect(EXCEL_HEADERS.codigoDaSituacaoDaGuia).toBe('Situacao da Guia');
      expect(EXCEL_HEADERS.sequencialDaReanaliseDaGuia).toBe('Seq. Reanalise');

      // Total da Guia
      expect(EXCEL_HEADERS.valorInformadoGuia).toBe('Valor Informado Guia');
      expect(EXCEL_HEADERS.valorProcessadoGuia).toBe('Valor Processado Guia');
      expect(EXCEL_HEADERS.valorLiberadoGuia).toBe('Valor Liberado Guia');
      expect(EXCEL_HEADERS.valorGlosaGuia).toBe('Valor Glosa Guia');

      // Total do Protocolo
      expect(EXCEL_HEADERS.valorInformadoProtocolo).toBe('Valor Informado Protocolo');
      expect(EXCEL_HEADERS.valorProcessadoProtocolo).toBe('Valor Processado Protocolo');
      expect(EXCEL_HEADERS.valorLiberadoProtocolo).toBe('Valor Liberado Protocolo');
      expect(EXCEL_HEADERS.valorGlosaProtocolo).toBe('Valor Glosa Protocolo');

      // Dados do Procedimento/Item
      expect(EXCEL_HEADERS.dataRealizacao).toBe('Data Realizacao');
      expect(EXCEL_HEADERS.codigoTabela).toBe('Codigo Tabela');
      expect(EXCEL_HEADERS.sequencialItem).toBe('Sequencial Item');
      expect(EXCEL_HEADERS.codigoServico).toBe('Codigo Servico');
      expect(EXCEL_HEADERS.descricaoServico).toBe('Descricao Servico');
      expect(EXCEL_HEADERS.grauParticipacao).toBe('Grau Participacao');
      expect(EXCEL_HEADERS.valorInformadoItem).toBe('Valor Informado Item');
      expect(EXCEL_HEADERS.quantidadeExecutada).toBe('Qtd Executada');
      expect(EXCEL_HEADERS.valorProcessadoItem).toBe('Valor Processado Item');
      expect(EXCEL_HEADERS.valorLiberadoItem).toBe('Valor Liberado Item');
      expect(EXCEL_HEADERS.valorGlosaItem).toBe('Valor Glosa Item');
      expect(EXCEL_HEADERS.codigoGlosaItem).toBe('Codigo Glosa Item');

      // Data de Pagamento
      expect(EXCEL_HEADERS.dataPagamento).toBe('Data Pagamento');
    });

    it('should have all GuiaData keys', () => {
      const expectedKeys = [
        'registroANS',
        'numeroDoDemorstrativo',
        'nomeDaOperadora',
        'cnpjOperadora',
        'dataEmissao',
        'codigoNaOperadora',
        'codigoCNES',
        'numeroDolote',
        'numeroDoProtocolo',
        'dataDoProtocolo',
        'codigoDaSituacaoDoProtocolo',
        'numeroDaGuiaNoPrestador',
        'numeroDaGuiaAtribuidaPelaOperadora',
        'senha',
        'numeroDaCarteira',
        'codigoDaSituacaoDaGuia',
        'sequencialDaReanaliseDaGuia',
        'valorInformadoGuia',
        'valorProcessadoGuia',
        'valorLiberadoGuia',
        'valorGlosaGuia',
        'valorInformadoProtocolo',
        'valorProcessadoProtocolo',
        'valorLiberadoProtocolo',
        'valorGlosaProtocolo',
        'dataRealizacao',
        'codigoTabela',
        'sequencialItem',
        'codigoServico',
        'descricaoServico',
        'grauParticipacao',
        'valorInformadoItem',
        'quantidadeExecutada',
        'valorProcessadoItem',
        'valorLiberadoItem',
        'valorGlosaItem',
        'codigoGlosaItem',
        'dataPagamento'
      ];

      const actualKeys = Object.keys(EXCEL_HEADERS);

      expect(actualKeys).toEqual(expect.arrayContaining(expectedKeys));
      expect(actualKeys.length).toBe(expectedKeys.length);
    });
  });

  describe('Type exports', () => {
    it('should be able to import types', async () => {
      const types = await import('../index.js');

      // These are type exports, so we just verify the module loads
      expect(types).toBeDefined();
      expect(types.EXCEL_HEADERS).toBeDefined();
    });
  });
});
