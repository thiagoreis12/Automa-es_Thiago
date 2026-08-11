import ExcelJS from 'exceljs';
import * as path from 'path';
import * as fs from 'fs';
import { config } from '@config/index.js';
import { logger } from '@utils/logger.js';
import { sanitizeForFilename } from '@utils/sanitize.js';
import type { ExcelRow } from './XmlParser.js';

/**
 * Headers do Excel mapeados para ExcelRow
 */
const EXCEL_HEADERS: Record<keyof ExcelRow, string> = {
  // Operadora
  registroANS: 'Registro ANS',
  numeroDemonstrativo: 'Nº Demonstrativo',
  nomeOperadora: 'Nome Operadora',
  cnpjOperadora: 'CNPJ Operadora',
  dataEmissao: 'Data Emissão',

  // Prestador
  cnpjPrestador: 'CNPJ Prestador',
  cnes: 'CNES',

  // Protocolo
  numeroProtocolo: 'Nº Protocolo',
  dataProtocolo: 'Data Protocolo',
  situacaoProtocolo: 'Situação Protocolo',
  valorInformadoProtocolo: 'Valor Informado Protocolo',
  valorProcessadoProtocolo: 'Valor Processado Protocolo',
  valorLiberadoProtocolo: 'Valor Liberado Protocolo',
  valorGlosaProtocolo: 'Valor Glosa Protocolo',

  // Data Pagamento
  dataPagamento: 'Data Pagamento',

  // Guia
  numeroGuiaPrestador: 'Nº Guia Prestador',
  numeroGuiaOperadora: 'Nº Guia Operadora',
  senha: 'Senha',
  numeroCarteira: 'Nº Carteira',
  dataInicioFat: 'Data Início Fat.',
  situacaoGuia: 'Situação Guia',
  valorInformadoGuia: 'Valor Informado Guia',
  valorProcessadoGuia: 'Valor Processado Guia',
  valorLiberadoGuia: 'Valor Liberado Guia',
  valorGlosaGuia: 'Valor Glosa Guia',

  // Item/Procedimento
  sequencialItem: 'Seq. Item',
  dataRealizacao: 'Data Realização',
  codigoTabela: 'Cód. Tabela',
  codigoProcedimento: 'Cód. Procedimento',
  descricaoProcedimento: 'Descrição Procedimento',
  grauParticipacao: 'Grau Participação',
  valorInformado: 'Valor Informado Item',
  qtdExecutada: 'Qtd. Executada',
  valorProcessado: 'Valor Processado Item',
  valorLiberado: 'Valor Liberado Item',
  valorGlosa: 'Glosas',
  tipoGlosa: 'Codigo Glosas',
};

export class ExcelExporter {
  private readonly outputDir: string;

  constructor() {
    this.outputDir = path.join(config.paths.downloads, 'Arquivo');

    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  /**
   * Exporta linhas para Excel
   */
  async exportar(rows: ExcelRow[], companyName: string): Promise<string> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Cassi-Recebimento Bot';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Demonstrativos');

    // Headers
    const headers = Object.values(EXCEL_HEADERS);
    const headerRow = sheet.addRow(headers);

    // Estilo do header
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF2E7D32' }, // Verde escuro
    };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' };

    // Dados
    const keys = Object.keys(EXCEL_HEADERS) as (keyof ExcelRow)[];
    for (const row of rows) {
      const values = keys.map((key) => row[key] || '');
      sheet.addRow(values);
    }

    // Ajusta largura das colunas
    for (let i = 0; i < headers.length; i++) {
      const column = sheet.getColumn(i + 1);
      const header = headers[i];
      if (header.includes('Descrição')) {
        column.width = 45;
      } else if (header.includes('Nome')) {
        column.width = 40;
      } else if (header.includes('CNPJ')) {
        column.width = 18;
      } else if (header.includes('Valor')) {
        column.width = 15;
      } else {
        column.width = 14;
      }
    }

    // Congela primeira linha (header)
    sheet.views = [{ state: 'frozen', ySplit: 1 }];

    // Filtro automático
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: headers.length },
    };

    // Salva arquivo numa subpasta por empresa: downloads/Arquivo/{empresa}/
    // — isola o Excel de cada CNPJ (nome saneado p/ nao quebrar o path quando
    // a empresa tem "/" no nome). Antes tudo caia em downloads/Arquivo/ com o
    // nome no filename; a subpasta agrupa por empresa.
    const nomeEmpresa = sanitizeForFilename(companyName);
    const companyDir = path.join(this.outputDir, nomeEmpresa);
    if (!fs.existsSync(companyDir)) {
      fs.mkdirSync(companyDir, { recursive: true });
    }

    // Nome DETERMINISTICO (sem timestamp): re-rodar sobrescreve o mesmo XLSX,
    // sem acumular arquivos (regra igual Bradesco/Sulamerica).
    const filename = `${nomeEmpresa}_Analise.xlsx`;
    const filePath = path.join(companyDir, filename);

    await workbook.xlsx.writeFile(filePath);
    logger.info(`Excel exportado: ${filePath}`);

    return filePath;
  }
}

export const excelExporter = new ExcelExporter();
