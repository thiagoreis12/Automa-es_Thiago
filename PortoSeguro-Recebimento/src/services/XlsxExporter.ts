import * as XLSX from 'xlsx';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync } from 'fs';
import logger from '../utils/logger.js';
import type { DadosProcedimento } from './XmlExtractor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXPORTS_DIR = path.resolve(__dirname, '../../downloads');

export class XlsxExporter {
  /**
   * Exporta os dados para XLSX.
   * @param dataPagamentoMap  data de pagamento por numero de protocolo (vem da
   *   lista de protocolos do portal, nao do XML) -> vira a coluna "Data Pagamento".
   * @param clinic  nome/cnpj da clinic (vem do companies.local.json, pois o XML
   *   de analise so traz o codigo do prestador, nao o nome/cnpj) -> colunas
   *   "Nome Clinic" / "CNPJ Clinic".
   * @param outputDir  pasta de saida do XLSX; por padrao downloads/, mas o bot
   *   passa a subpasta da empresa (downloads/{nome}/) para nao sobrescrever a
   *   planilha entre empresas.
   */
  exportToXlsx(
    dados: DadosProcedimento[],
    dataPagamentoMap?: Map<string, string>,
    clinic?: { nome?: string; cnpj?: string },
    filename?: string,
    outputDir?: string
  ): string {
    const targetDir = outputDir || EXPORTS_DIR;

    // Garante que o diretório existe
    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true });
    }

    // Cria workbook
    const wb = XLSX.utils.book_new();

    // Dados da clinic (do companies.local.json)
    const nomeClinic = clinic?.nome || '';
    const cnpjClinic = clinic?.cnpj || '';

    // Prepara dados para a planilha
    const rows = dados.map(d => ({
      'Nome Clinic': nomeClinic,
      'CNPJ Clinic': cnpjClinic,
      'Operadora': d.nomeOperadora,
      'CNPJ Operadora': d.cnpjOperadora,
      'Registro ANS': d.registroANS,
      'Nº Demonstrativo': d.numeroDemonstrativo,
      'Data Emissão': d.dataEmissao,
      'Código Prestador': d.codigoPrestador,
      'CNES': d.cnes,
      'Nº Protocolo': d.numeroProtocolo,
      'Nº Lote': d.numeroLote,
      'Data Protocolo': d.dataProtocolo,
      'Situação Protocolo': this.getSituacaoDescricao(d.situacaoProtocolo),
      'Data Pagamento': dataPagamentoMap?.get(d.numeroProtocolo) || '',
      'Nº Guia Prestador': d.numeroGuiaPrestador,
      'Nº Guia Operadora': d.numeroGuiaOperadora,
      'Senha': d.senha,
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
      'Glosas': '',
    }));

    // Cria worksheet
    const ws = XLSX.utils.json_to_sheet(rows);

    // Ajusta largura das colunas
    const colWidths = [
      { wch: 35 },  // Nome Clinic
      { wch: 18 },  // CNPJ Clinic
      { wch: 30 },  // Operadora
      { wch: 18 },  // CNPJ
      { wch: 12 },  // ANS
      { wch: 15 },  // Demonstrativo
      { wch: 12 },  // Data Emissão
      { wch: 15 },  // Código Prestador
      { wch: 10 },  // CNES
      { wch: 12 },  // Protocolo
      { wch: 10 },  // Lote
      { wch: 12 },  // Data Protocolo
      { wch: 20 },  // Situação Protocolo
      { wch: 14 },  // Data Pagamento
      { wch: 15 },  // Guia Prestador
      { wch: 15 },  // Guia Operadora
      { wch: 12 },  // Senha
      { wch: 20 },  // Carteira
      { wch: 20 },  // Situação Guia
      { wch: 15 },  // Valor Inf Guia
      { wch: 15 },  // Valor Proc Guia
      { wch: 15 },  // Valor Lib Guia
      { wch: 15 },  // Valor Glosa Guia
      { wch: 8 },   // Seq
      { wch: 12 },  // Data Realização
      { wch: 10 },  // Tabela
      { wch: 15 },  // Código Proc
      { wch: 50 },  // Descrição
      { wch: 15 },  // Grau
      { wch: 15 },  // Valor Informado
      { wch: 12 },  // Qtd
      { wch: 15 },  // Valor Processado
      { wch: 15 },  // Valor Liberado
      { wch: 15 },  // Valor Glosa
      { wch: 15 },  // Tipo Glosa
      { wch: 8 },   // Glosas
    ];
    ws['!cols'] = colWidths;

    // Adiciona ao workbook
    XLSX.utils.book_append_sheet(wb, ws, 'Análise de Conta');

    // Gera nome do arquivo
    const now = new Date();
    const timestamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const outputFilename = filename || `analise_conta_${timestamp}.xlsx`;
    const outputPath = path.join(targetDir, outputFilename);

    // Salva arquivo
    XLSX.writeFile(wb, outputPath);

    logger.info(`XLSX exportado: ${outputPath}`);
    logger.info(`Total de linhas: ${rows.length}`);

    return outputPath;
  }

  // Converte código de situação para descrição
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

  // Verifica situação da guia considerando glosa
  private getSituacaoGuiaReal(codigo: string, valorLiberado: number, valorGlosa: number): string {
    // Se teve glosa total (liberado = 0 e glosa > 0), é "Encerrado sem Pagamento"
    if (valorLiberado === 0 && valorGlosa > 0) {
      return 'Encerrado sem Pagamento';
    }
    // Se teve glosa parcial
    if (valorGlosa > 0 && valorLiberado > 0) {
      return 'Parcialmente pago';
    }
    return this.getSituacaoDescricao(codigo);
  }
}
