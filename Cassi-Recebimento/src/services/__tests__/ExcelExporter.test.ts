import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies - usando classe para funcionar como construtor
const mockWorksheet = {
  addRow: vi.fn().mockReturnValue({
    font: {},
    fill: {},
    alignment: {},
  }),
  getColumn: vi.fn().mockReturnValue({ width: 10 }),
  views: [],
  autoFilter: {},
};

class MockWorkbook {
  creator = '';
  created: Date | null = null;

  addWorksheet() {
    return mockWorksheet;
  }

  xlsx = {
    writeFile: vi.fn().mockResolvedValue(undefined),
  };
}

vi.mock('exceljs', () => ({
  default: {
    Workbook: MockWorkbook,
  },
}));

vi.mock('@config/index.js', () => ({
  config: {
    paths: {
      downloads: '/tmp/downloads',
    },
  },
  dirDemonstrativoConta: vi.fn(() => '/tmp/downloads/Clinica/Cassi/Demonstrativo de Conta'),
}));

vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(true),
  mkdirSync: vi.fn(),
}));

vi.mock('path', () => ({
  join: vi.fn((...args) => args.join('/')),
}));

describe('ExcelExporter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('deve criar instancia do ExcelExporter', async () => {
      const { ExcelExporter } = await import('../ExcelExporter.js');
      const exporter = new ExcelExporter();

      expect(exporter).toBeDefined();
    });

    it('deve criar diretorio de saida se nao existir', async () => {
      const fs = await import('fs');
      (fs.existsSync as any).mockReturnValueOnce(false);

      const { ExcelExporter } = await import('../ExcelExporter.js');
      await new ExcelExporter().exportar([], 'TestCompany');

      expect(fs.mkdirSync).toHaveBeenCalled();
    });
  });

  describe('exportar', () => {
    it('deve criar workbook com planilha', async () => {
      const { ExcelExporter } = await import('../ExcelExporter.js');
      const exporter = new ExcelExporter();

      const mockRows = [
        {
          registroANS: '123456',
          numeroDemonstrativo: 'DEMO001',
          nomeOperadora: 'Cassi-Recebimento',
          cnpjOperadora: '12345678000190',
          dataEmissao: '01/01/2025',
          cnpjPrestador: '98765432000110',
          cnes: '1234567',
          numeroProtocolo: 'PROT001',
          dataProtocolo: '01/01/2025',
          situacaoProtocolo: 'Aprovado',
          valorInformadoProtocolo: '1000.00',
          valorProcessadoProtocolo: '950.00',
          valorLiberadoProtocolo: '900.00',
          valorGlosaProtocolo: '50.00',
          dataPagamento: '15/01/2025',
          numeroGuiaPrestador: 'G001',
          numeroGuiaOperadora: 'OP001',
          senha: 'SENHA',
          numeroCarteira: 'CART123',
          dataInicioFat: '01/01/2025',
          situacaoGuia: 'Aprovada',
          valorInformadoGuia: '500.00',
          valorProcessadoGuia: '480.00',
          valorLiberadoGuia: '470.00',
          valorGlosaGuia: '20.00',
          sequencialItem: '1',
          dataRealizacao: '10/01/2025',
          codigoTabela: '22',
          codigoProcedimento: '40302610',
          descricaoProcedimento: 'Consulta',
          grauParticipacao: '1',
          valorInformado: '150.00',
          qtdExecutada: '1',
          valorProcessado: '150.00',
          valorLiberado: '150.00',
          valorGlosa: '0.00',
          tipoGlosa: '',
        },
      ];

      const filePath = await exporter.exportar(mockRows as any, 'Ortodoc');

      expect(filePath).toContain('Ortodoc');
      expect(filePath).toContain('.xlsx');
    });

    it('deve adicionar header com estilo', async () => {
      const ExcelJS = await import('exceljs');
      const { ExcelExporter } = await import('../ExcelExporter.js');
      const exporter = new ExcelExporter();

      await exporter.exportar([], 'TestCompany');

      const workbook = new (ExcelJS.default.Workbook as any)();
      const worksheet = workbook.addWorksheet();

      expect(worksheet.addRow).toHaveBeenCalled();
    });

    it('deve salvar arquivo no caminho correto', async () => {
      const ExcelJS = await import('exceljs');
      const { ExcelExporter } = await import('../ExcelExporter.js');
      const exporter = new ExcelExporter();

      const filePath = await exporter.exportar([], 'TestCompany');

      expect(filePath).toContain('TestCompany');
      expect(filePath).toContain('Analise');
    });
  });

  describe('excelExporter singleton', () => {
    it('deve exportar instancia singleton', async () => {
      const { excelExporter } = await import('../ExcelExporter.js');

      expect(excelExporter).toBeDefined();
      expect(typeof excelExporter.exportar).toBe('function');
    });
  });
});
