import * as XLSX from 'xlsx';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync } from 'fs';
import logger from '../utils/logger.js';
import type { LinhaPagamento } from './PagamentoExtractor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXPORTS_DIR = path.resolve(__dirname, '../../downloads');

/**
 * Exporta o Demonstrativo de PAGAMENTO (TISS demonstrativoPagamento) para XLSX.
 * E uma planilha SEPARADA da de Analise de Conta — o XML de pagamento tem outra
 * estrutura (nivel de guia + dados bancarios, sem detalhe de procedimento).
 */
export class PagamentoXlsxExporter {
  exportToXlsx(
    dados: LinhaPagamento[],
    clinic?: { nome?: string; cnpj?: string },
    filename?: string,
    outputDir?: string
  ): string {
    const targetDir = outputDir || EXPORTS_DIR;

    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true });
    }

    const wb = XLSX.utils.book_new();

    const nomeClinic = clinic?.nome || '';
    const cnpjClinic = clinic?.cnpj || '';

    const rows = dados.map((d) => ({
      'Nome Clinic': nomeClinic,
      'CNPJ Clinic': cnpjClinic,
      'Operadora': d.nomeOperadora,
      'CNPJ Operadora': d.cnpjOperadora,
      'Registro ANS': d.registroANS,
      'Nº Demonstrativo': d.numeroDemonstrativo,
      'Data Emissão': d.dataEmissao,
      'Código Prestador': d.codigoPrestador,
      'CNES': d.cnes,
      'Data Pagamento': d.dataPagamento,
      'Forma Pagamento': d.formaPagamento,
      'Banco': d.banco,
      'Agência': d.agencia,
      'Conta': d.conta,
      'Data Protocolo': d.dataProtocolo,
      'Nº Protocolo': d.numeroProtocolo,
      'Nº Lote': d.numeroLote,
      'Valor Informado Protocolo': d.valorInformadoProtocolo,
      'Valor Processado Protocolo': d.valorProcessadoProtocolo,
      'Valor Liberado Protocolo': d.valorLiberadoProtocolo,
      'Valor Glosa Protocolo': d.valorGlosaProtocolo,
      'Nº Guia Prestador': d.numeroGuiaPrestador,
      'Nº Guia Operadora': d.numeroGuiaOperadora,
      'Senha': d.senha,
      'Tipo Pagamento': d.tipoPagamento,
      'Valor Processado Guia': d.valorProcessadoGuia,
      'Valor Liberado Guia': d.valorLiberadoGuia,
      'Valor Glosa Guia': d.valorGlosaGuia,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);

    ws['!cols'] = [
      { wch: 35 }, // Nome Clinic
      { wch: 18 }, // CNPJ Clinic
      { wch: 30 }, // Operadora
      { wch: 18 }, // CNPJ Operadora
      { wch: 12 }, // ANS
      { wch: 15 }, // Demonstrativo
      { wch: 12 }, // Data Emissão
      { wch: 15 }, // Código Prestador
      { wch: 10 }, // CNES
      { wch: 14 }, // Data Pagamento
      { wch: 16 }, // Forma Pagamento
      { wch: 22 }, // Banco
      { wch: 10 }, // Agência
      { wch: 14 }, // Conta
      { wch: 14 }, // Data Protocolo
      { wch: 14 }, // Protocolo
      { wch: 12 }, // Lote
      { wch: 16 }, // Valor Inf Protocolo
      { wch: 16 }, // Valor Proc Protocolo
      { wch: 16 }, // Valor Lib Protocolo
      { wch: 16 }, // Valor Glosa Protocolo
      { wch: 15 }, // Guia Prestador
      { wch: 15 }, // Guia Operadora
      { wch: 12 }, // Senha
      { wch: 14 }, // Tipo Pagamento
      { wch: 16 }, // Valor Proc Guia
      { wch: 16 }, // Valor Lib Guia
      { wch: 16 }, // Valor Glosa Guia
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'Demonstrativo Pagamento');

    const now = new Date();
    const timestamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const outputFilename = filename || `pagamento_${timestamp}.xlsx`;
    const outputPath = path.join(targetDir, outputFilename);

    XLSX.writeFile(wb, outputPath);

    logger.info(`XLSX de pagamento exportado: ${outputPath}`);
    logger.info(`Total de linhas: ${rows.length}`);

    return outputPath;
  }
}
