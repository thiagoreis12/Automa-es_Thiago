import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockReadFileSync = vi.fn().mockReturnValue(`
  <?xml version="1.0"?>
  <mensagemTISS>
    <operadoraParaPrestador>
      <demonstrativosRetorno>
        <demonstrativoAnaliseConta>
          <cabecalhoDemonstrativo>
            <registroANS>123456</registroANS>
            <nomeOperadora>Test Operadora</nomeOperadora>
            <numeroCNPJ>12345678000199</numeroCNPJ>
            <numeroDemonstrativo>DEMO001</numeroDemonstrativo>
            <dataEmissao>2025-01-01</dataEmissao>
          </cabecalhoDemonstrativo>
          <dadosPrestador>
            <dadosContratado>
              <nomeContratado>Test Prestador</nomeContratado>
              <cnpjContratado>98765432000199</cnpjContratado>
            </dadosContratado>
            <CNES>1234567</CNES>
          </dadosPrestador>
          <dadosConta>
            <dadosProtocolo>
              <numeroProtocolo>PROT001</numeroProtocolo>
              <dataProtocolo>2025-01-15</dataProtocolo>
              <situacaoProtrocolo>6</situacaoProtrocolo>
              <relacaoGuias>
                <numeroGuiaPrestador>GUIA001</numeroGuiaPrestador>
                <numeroGuiaOperadora>GUIAOP001</numeroGuiaOperadora>
                <senha>SENHA001</senha>
                <numeroCarteira>CART001</numeroCarteira>
                <situacaoGuia>6</situacaoGuia>
                <valorInformadoGuia>100.00</valorInformadoGuia>
                <valorProcessadoGuia>100.00</valorProcessadoGuia>
                <valorLiberadoGuia>100.00</valorLiberadoGuia>
                <valorGlosaGuia>0.00</valorGlosaGuia>
                <detalhesGuia>
                  <dataRealizacao>2025-01-10</dataRealizacao>
                  <sequencialItem>1</sequencialItem>
                  <procedimento>
                    <codigoTabela>22</codigoTabela>
                    <codigoProcedimento>10101012</codigoProcedimento>
                    <descricaoProcedimento>Consulta</descricaoProcedimento>
                  </procedimento>
                  <grauParticipacao>00</grauParticipacao>
                  <qtdExecutada>1</qtdExecutada>
                  <valorInformado>100.00</valorInformado>
                  <valorProcessado>100.00</valorProcessado>
                  <valorLiberado>100.00</valorLiberado>
                  <relacaoGlosa>
                    <tipoGlosa></tipoGlosa>
                    <valorGlosa>0.00</valorGlosa>
                  </relacaoGlosa>
                </detalhesGuia>
              </relacaoGuias>
            </dadosProtocolo>
          </dadosConta>
        </demonstrativoAnaliseConta>
      </demonstrativosRetorno>
    </operadoraParaPrestador>
  </mensagemTISS>
`);

const mockExistsSync = vi.fn().mockReturnValue(true);
const mockMkdirSync = vi.fn();
const mockWriteFileSync = vi.fn();
const mockWriteFile = vi.fn().mockResolvedValue(undefined);

// Mock fs
vi.mock('fs', () => ({
  readFileSync: () => mockReadFileSync(),
  existsSync: () => mockExistsSync(),
  mkdirSync: () => mockMkdirSync(),
  writeFileSync: () => mockWriteFileSync()
}));

// Mock ExcelJS com classe real
const mockWorksheet = {
  columns: [],
  getRow: vi.fn().mockReturnValue({
    font: {},
    fill: {}
  }),
  addRow: vi.fn(),
  eachRow: vi.fn()
};

class MockWorkbook {
  creator = '';
  created: Date | null = null;

  addWorksheet() {
    return mockWorksheet;
  }

  xlsx = {
    writeFile: mockWriteFile
  };
}

vi.mock('exceljs', () => ({
  default: {
    Workbook: MockWorkbook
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

describe('XmlToExcelService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export XmlToExcelService class', async () => {
    const { XmlToExcelService } = await import('../XmlToExcelService.js');
    expect(XmlToExcelService).toBeDefined();
  });

  it('should export xmlToExcelService singleton', async () => {
    const { xmlToExcelService } = await import('../XmlToExcelService.js');
    expect(xmlToExcelService).toBeDefined();
  });

  it('should create instance', async () => {
    const { XmlToExcelService } = await import('../XmlToExcelService.js');
    const service = new XmlToExcelService();
    expect(service).toBeDefined();
  });

  describe('getGlosaDescricao', () => {
    it('should return empty string (de-para de glosa removido com o banco)', async () => {
      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      const descricao = service.getGlosaDescricao('001');

      expect(descricao).toBe('');
    });
  });

  describe('parsePagamentoXml', () => {
    it('should parse pagamento XML and populate map', async () => {
      mockReadFileSync.mockReturnValue(`
        <?xml version="1.0"?>
        <mensagemTISS>
          <operadoraParaPrestador>
            <demonstrativosRetorno>
              <demonstrativoPagamento>
                <pagamentos>
                  <pagamentosPorData>
                    <dadosPagamento>
                      <dataPagamento>2025-01-20</dataPagamento>
                    </dadosPagamento>
                    <dadosResumo>
                      <relacaoProtocolos>
                        <numeroProtocolo>PROT001</numeroProtocolo>
                        <valorLiberado>100.00</valorLiberado>
                      </relacaoProtocolos>
                    </dadosResumo>
                  </pagamentosPorData>
                </pagamentos>
              </demonstrativoPagamento>
            </demonstrativosRetorno>
          </operadoraParaPrestador>
        </mensagemTISS>
      `);

      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      service.parsePagamentoXml('/path/to/pagamento.xml');

      const dataPagamento = service.getDataPagamento('PROT001');
      expect(dataPagamento).toBe('2025-01-20');
    });

    it('should handle invalid XML gracefully', async () => {
      mockReadFileSync.mockReturnValue('<invalid>');

      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      // Should not throw
      service.parsePagamentoXml('/path/to/invalid.xml');
    });
  });

  describe('getDataPagamento', () => {
    it('should return empty string for unknown protocol', async () => {
      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      const dataPagamento = service.getDataPagamento('UNKNOWN');

      expect(dataPagamento).toBe('');
    });
  });

  describe('clearPagamentoMap', () => {
    it('should clear the pagamento map', async () => {
      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      service.clearPagamentoMap();

      // After clearing, getDataPagamento should return empty
      expect(service.getDataPagamento('ANY')).toBe('');
    });
  });

  describe('parseXmlFile', () => {
    it('should parse XML file and return rows', async () => {
      mockReadFileSync.mockReturnValue(`
        <?xml version="1.0"?>
        <mensagemTISS>
          <operadoraParaPrestador>
            <demonstrativosRetorno>
              <demonstrativoAnaliseConta>
                <cabecalhoDemonstrativo>
                  <registroANS>123456</registroANS>
                  <nomeOperadora>Test Operadora</nomeOperadora>
                  <numeroCNPJ>12345678000199</numeroCNPJ>
                  <numeroDemonstrativo>DEMO001</numeroDemonstrativo>
                  <dataEmissao>2025-01-01</dataEmissao>
                </cabecalhoDemonstrativo>
                <dadosPrestador>
                  <dadosContratado>
                    <nomeContratado>Test Prestador</nomeContratado>
                    <cnpjContratado>98765432000199</cnpjContratado>
                  </dadosContratado>
                  <CNES>1234567</CNES>
                </dadosPrestador>
                <dadosConta>
                  <dadosProtocolo>
                    <numeroProtocolo>PROT001</numeroProtocolo>
                    <dataProtocolo>2025-01-15</dataProtocolo>
                    <situacaoProtrocolo>6</situacaoProtrocolo>
                    <relacaoGuias>
                      <numeroGuiaPrestador>GUIA001</numeroGuiaPrestador>
                      <numeroGuiaOperadora>GUIAOP001</numeroGuiaOperadora>
                      <senha>SENHA001</senha>
                      <numeroCarteira>CART001</numeroCarteira>
                      <situacaoGuia>6</situacaoGuia>
                      <valorInformadoGuia>100.00</valorInformadoGuia>
                      <valorProcessadoGuia>100.00</valorProcessadoGuia>
                      <valorLiberadoGuia>100.00</valorLiberadoGuia>
                      <valorGlosaGuia>0.00</valorGlosaGuia>
                      <detalhesGuia>
                        <dataRealizacao>2025-01-10</dataRealizacao>
                        <sequencialItem>1</sequencialItem>
                        <procedimento>
                          <codigoTabela>22</codigoTabela>
                          <codigoProcedimento>10101012</codigoProcedimento>
                          <descricaoProcedimento>Consulta</descricaoProcedimento>
                        </procedimento>
                        <grauParticipacao>00</grauParticipacao>
                        <qtdExecutada>1</qtdExecutada>
                        <valorInformado>100.00</valorInformado>
                        <valorProcessado>100.00</valorProcessado>
                        <valorLiberado>100.00</valorLiberado>
                        <relacaoGlosa>
                          <tipoGlosa></tipoGlosa>
                          <valorGlosa>0.00</valorGlosa>
                        </relacaoGlosa>
                      </detalhesGuia>
                    </relacaoGuias>
                  </dadosProtocolo>
                </dadosConta>
              </demonstrativoAnaliseConta>
            </demonstrativosRetorno>
          </operadoraParaPrestador>
        </mensagemTISS>
      `);

      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      const rows = service.parseXmlFile('/path/to/file.xml');

      expect(Array.isArray(rows)).toBe(true);
    });

    it('should return empty array for invalid XML', async () => {
      mockReadFileSync.mockReturnValue('<invalid>');

      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      const rows = service.parseXmlFile('/path/to/invalid.xml');

      expect(rows).toEqual([]);
    });
  });

  describe('exportToExcel', () => {
    it('should export rows to Excel file', async () => {
      const { XmlToExcelService } = await import('../XmlToExcelService.js');
      const service = new XmlToExcelService();

      const rows = [{
        registro_ans: '123',
        nome_operadora: 'Test',
        cnpj_operadora: '12345678000199',
        nome_clinic: 'Prestador',
        cnpj_clinic: '98765432000199',
        cnes: '1234567',
        numero_demonstrativo: 'DEMO001',
        numero_protocolo: 'PROT001',
        data_protocolo: '2025-01-15',
        situacao_protocolo: 'Pagamento efetuado',
        data_pagamento: '2025-01-20',
        numero_guia_prestador: 'GUIA001',
        numero_guia_operadora: 'GUIAOP001',
        situacao_guia: 'Pagamento efetuado',
        senha_beneficiario: 'SENHA001',
        numero_carteira: 'CART001',
        data_emissao: '2025-01-01',
        data_inicio_faturamento: '2025-01-01',
        data_realizacao: '2025-01-10',
        sequencia_item: '1',
        codigo_tabela: '22',
        codigo_procedimento: '10101012',
        descricao_procedimento: 'Consulta',
        grau_participacao: '00',
        quantidade_executada: '1',
        valor_informado_item: '100.00',
        valor_processado_item: '100.00',
        valor_liberado_item: '100.00',
        valor_glosa_item: '0.00',
        tipo_glosa: '',
        glosa: '',
        valor_informado_guia: '100.00',
        valor_processado_guia: '100.00',
        valor_liberado_guia: '100.00',
        valor_glosa_guia: '0.00',
        valor_informado_protocolo: '100.00',
        valor_processado_protocolo: '100.00',
        valor_liberado_protocolo: '100.00',
        valor_glosa_protocolo: '0.00'
      }];

      const result = await service.exportToExcel(rows as any, '/path/to/output.xlsx');

      expect(result).toBe('/path/to/output.xlsx');
    });
  });
});
