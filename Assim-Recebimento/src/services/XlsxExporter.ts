import * as XLSX from 'xlsx';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync } from 'fs';
import { logger } from '../utils/logger.js';
import type { DadosProcedimento } from './XmlExtractor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXPORTS_DIR = path.resolve(__dirname, '../../downloads');

/**
 * Exporta os procedimentos do Demonstrativo de Analise de Conta (ASSIM) para XLSX.
 * Port do XlsxExporter do Porto (mesma estrutura de XML/colunas).
 */
export class XlsxExporter {
  /**
   * @param dataPagamentoMap  data de pagamento por numero de protocolo. Na ASSIM,
   *   o XML de analise NAO traz data de pagamento (o demonstrativo de pagamento e
   *   separado e, hoje, server-gated p/ o credenciado); fica reservado p/ quando
   *   conseguirmos casar o pagamento -> coluna "Data Pagamento".
   * @param clinic  nome/cnpj da clinic (do companies.local.json; o XML so traz o
   *   codigo do prestador) -> colunas "Nome Clinic" / "CNPJ Clinic".
   * @param outputDir  pasta de saida; por padrao downloads/, mas o bot passa a
   *   subpasta da empresa (downloads/{nome}/) para nao misturar empresas.
   */
  exportToXlsx(
    dados: DadosProcedimento[],
    dataPagamentoMap?: Map<string, string>,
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
      Operadora: d.nomeOperadora,
      'CNPJ Operadora': d.cnpjOperadora,
      'Registro ANS': d.registroANS,
      'Nº Demonstrativo': d.numeroDemonstrativo,
      'Data Emissão': d.dataEmissao,
      'Código Prestador': d.codigoPrestador,
      CNES: d.cnes,
      'Nº Protocolo': d.numeroProtocolo,
      'Nº Lote': d.numeroLote,
      'Data Protocolo': d.dataProtocolo,
      'Situação Protocolo': this.getSituacaoDescricao(d.situacaoProtocolo),
      'Data Pagamento': dataPagamentoMap?.get(d.numeroProtocolo) || '',
      'Nº Guia Prestador': d.numeroGuiaPrestador,
      'Nº Guia Operadora': d.numeroGuiaOperadora,
      Senha: d.senha,
      'Nº Carteira': d.numeroCarteira,
      'Situação Guia': this.getSituacaoGuiaReal(d.situacaoGuia, d.valorLiberadoGuia, d.valorGlosaGuia),
      'Valor Informado Guia': d.valorInformadoGuia,
      'Valor Processado Guia': d.valorProcessadoGuia,
      'Valor Liberado Guia': d.valorLiberadoGuia,
      'Valor Glosa Guia': d.valorGlosaGuia,
      'Seq. Item': d.sequencialItem,
      'Data Realização': d.dataRealizacao,
      'Cód. Tabela': d.codigoTabela,
      'Cód. Procedimento': d.codigoProcedimento,
      'Descrição Procedimento': d.descricaoProcedimento,
      'Grau Participação': d.grauParticipacao,
      'Valor Informado': d.valorInformado,
      'Qtd Executada': d.qtdExecutada,
      'Valor Processado': d.valorProcessado,
      'Valor Liberado': d.valorLiberado,
      'Valor Glosa': d.valorGlosa,
      'Tipo Glosa': d.tipoGlosa,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);

    ws['!cols'] = [
      { wch: 35 }, { wch: 18 }, { wch: 30 }, { wch: 18 }, { wch: 12 }, { wch: 15 },
      { wch: 12 }, { wch: 15 }, { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 12 },
      { wch: 20 }, { wch: 14 }, { wch: 15 }, { wch: 15 }, { wch: 12 }, { wch: 20 },
      { wch: 22 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 8 },
      { wch: 12 }, { wch: 10 }, { wch: 15 }, { wch: 50 }, { wch: 15 }, { wch: 15 },
      { wch: 12 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 },
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'Análise de Conta');

    // Nome DETERMINISTICO por padrao (sem timestamp) — regra do projeto: re-rodar
    // sobrescreve, sem duplicata. O bot passa um nome por empresa.
    const outputFilename = filename || 'analise_conta.xlsx';
    const outputPath = path.join(targetDir, outputFilename);

    XLSX.writeFile(wb, outputPath);

    logger.info(`XLSX exportado: ${outputPath}`);
    logger.info(`Total de linhas: ${rows.length}`);

    return outputPath;
  }

  // Converte codigo de situacao para descricao
  private getSituacaoDescricao(codigo: string): string {
    const situacoes: Record<string, string> = {
      '1': 'Em análise',
      '2': 'Negado',
      '3': 'Parcialmente pago',
      '4': 'Pago',
      '5': 'Pendente',
      '6': 'Pagamento efetuado',
      '7': 'Glosado',
    };
    return situacoes[codigo] || codigo;
  }

  // Situacao da guia considerando glosa
  private getSituacaoGuiaReal(codigo: string, valorLiberado: number, valorGlosa: number): string {
    if (valorLiberado === 0 && valorGlosa > 0) {
      return 'Encerrado sem Pagamento';
    }
    if (valorGlosa > 0 && valorLiberado > 0) {
      return 'Parcialmente pago';
    }
    return this.getSituacaoDescricao(codigo);
  }
}
