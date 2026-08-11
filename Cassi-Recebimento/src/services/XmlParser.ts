import { logger } from '@utils/logger.js';

/**
 * Mapeamento de código de situação para descrição
 */
const SITUACAO_MAP: Record<string, string> = {
  '1': 'Recebido',
  '2': 'Em análise',
  '3': 'Liberado para pagamento',
  '4': 'Encerrado sem pagamento',
  '5': 'Analisado e aguardando liberação para o pagamento',
  '6': 'Pagamento efetuado',
  '7': 'Não localizado',
  '8': 'Aguardando informação complementar',
  '9': 'Cancelado',
};

/**
 * Interface para linha do Excel (um item/procedimento por linha)
 */
export interface ExcelRow {
  // Dados da Operadora
  registroANS: string;
  numeroDemonstrativo: string;
  nomeOperadora: string;
  cnpjOperadora: string;
  dataEmissao: string;

  // Dados do Prestador
  cnpjPrestador: string;
  cnes: string;

  // Dados do Protocolo
  numeroProtocolo: string;
  dataProtocolo: string;
  situacaoProtocolo: string;
  valorInformadoProtocolo: string;
  valorProcessadoProtocolo: string;
  valorLiberadoProtocolo: string;
  valorGlosaProtocolo: string;

  // Data de Pagamento (do HTML, não do XML)
  dataPagamento: string;

  // Dados da Guia
  numeroGuiaPrestador: string;
  numeroGuiaOperadora: string;
  senha: string;
  numeroCarteira: string;
  dataInicioFat: string;
  situacaoGuia: string;
  valorInformadoGuia: string;
  valorProcessadoGuia: string;
  valorLiberadoGuia: string;
  valorGlosaGuia: string;

  // Dados do Item/Procedimento
  sequencialItem: string;
  dataRealizacao: string;
  codigoTabela: string;
  codigoProcedimento: string;
  descricaoProcedimento: string;
  grauParticipacao: string;
  valorInformado: string;
  qtdExecutada: string;
  valorProcessado: string;
  valorLiberado: string;
  valorGlosa: string;
  tipoGlosa: string;
}

/**
 * Parser para XML TISS de Demonstrativo de Análise de Conta
 */
export class XmlParser {
  /**
   * Extrai valor de uma tag XML
   */
  private getTagValue(xml: string, tagName: string): string {
    const regex = new RegExp(`<ans:${tagName}>([^<]*)</ans:${tagName}>`, 'i');
    const match = xml.match(regex);
    return match ? match[1].trim() : '';
  }

  /**
   * Extrai todas as ocorrências de uma tag
   */
  private getAllTags(xml: string, tagName: string): string[] {
    const regex = new RegExp(`<ans:${tagName}>[\\s\\S]*?</ans:${tagName}>`, 'gi');
    return xml.match(regex) || [];
  }

  /**
   * Formata data de YYYY-MM-DD para DD/MM/YYYY
   */
  private formatDate(dateStr: string): string {
    if (!dateStr || !dateStr.includes('-')) return dateStr;
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }

  /**
   * Formata valor para 2 casas decimais (ex: 242.9 -> 242.90)
   */
  private formatValue(value: string): string {
    if (!value) return '';
    const num = parseFloat(value);
    if (isNaN(num)) return value;
    return num.toFixed(2);
  }

  /**
   * Formata valor de glosa (retorna 0.00 se vazio)
   */
  private formatGlosa(value: string): string {
    if (!value) return '0.00';
    const num = parseFloat(value);
    if (isNaN(num)) return '0.00';
    return num.toFixed(2);
  }

  /**
   * Mapeia código de situação para descrição
   */
  private mapSituacao(codigo: string): string {
    return SITUACAO_MAP[codigo] || codigo;
  }

  /**
   * Parse do XML para linhas do Excel
   */
  parse(xmlContent: string, dataPagamento: string): ExcelRow[] {
    const rows: ExcelRow[] = [];

    try {
      // Dados do Cabeçalho
      const registroANS = this.getTagValue(xmlContent, 'registroANS');
      const numeroDemonstrativo = this.getTagValue(xmlContent, 'numeroDemonstrativo');
      const nomeOperadora = this.getTagValue(xmlContent, 'nomeOperadora');
      const cnpjOperadora = this.getTagValue(xmlContent, 'numeroCNPJ');
      const dataEmissao = this.formatDate(this.getTagValue(xmlContent, 'dataEmissao'));

      // Dados do Prestador
      const cnpjPrestador = this.getTagValue(xmlContent, 'cnpjContratado');
      const cnes = this.getTagValue(xmlContent, 'CNES');

      // Dados do Protocolo
      const dadosProtocolo = this.getAllTags(xmlContent, 'dadosProtocolo')[0] || '';
      const numeroProtocolo = this.getTagValue(dadosProtocolo, 'numeroProtocolo');
      const dataProtocolo = this.formatDate(this.getTagValue(dadosProtocolo, 'dataProtocolo'));
      const situacaoProtocolo = this.mapSituacao(this.getTagValue(dadosProtocolo, 'situacaoProtocolo'));
      const valorInformadoProtocolo = this.formatValue(this.getTagValue(xmlContent, 'valorInformadoGeral'));
      const valorProcessadoProtocolo = this.formatValue(this.getTagValue(xmlContent, 'valorProcessadoGeral'));
      const valorLiberadoProtocolo = this.formatValue(this.getTagValue(xmlContent, 'valorLiberadoGeral'));
      const valorGlosaProtocolo = this.formatValue(this.getTagValue(xmlContent, 'valorGlosaGeral'));

      // Formata dataPagamento (remove hora se tiver)
      const dataPagamentoFormatada = dataPagamento.split(' ')[0];

      // Processa cada Guia
      const guias = this.getAllTags(dadosProtocolo, 'relacaoGuias');

      for (const guia of guias) {
        const numeroGuiaPrestador = this.getTagValue(guia, 'numeroGuiaPrestador');
        const numeroGuiaOperadora = this.getTagValue(guia, 'numeroGuiaOperadora');
        const senha = this.getTagValue(guia, 'senha');
        const numeroCarteira = this.getTagValue(guia, 'numeroCarteira');
        const dataInicioFat = this.formatDate(this.getTagValue(guia, 'dataInicioFat'));
        const situacaoGuia = this.mapSituacao(this.getTagValue(guia, 'situacaoGuia'));
        const valorInformadoGuia = this.formatValue(this.getTagValue(guia, 'valorInformadoGuia'));
        const valorProcessadoGuia = this.formatValue(this.getTagValue(guia, 'valorProcessadoGuia'));
        const valorLiberadoGuia = this.formatValue(this.getTagValue(guia, 'valorLiberadoGuia'));
        const valorGlosaGuia = this.formatGlosa(this.getTagValue(guia, 'valorGlosaGuia'));

        // Processa cada Item/Detalhe da Guia
        const detalhes = this.getAllTags(guia, 'detalhesGuia');

        for (const detalhe of detalhes) {
          const row: ExcelRow = {
            // Operadora
            registroANS,
            numeroDemonstrativo,
            nomeOperadora,
            cnpjOperadora,
            dataEmissao,

            // Prestador
            cnpjPrestador,
            cnes,

            // Protocolo
            numeroProtocolo,
            dataProtocolo,
            situacaoProtocolo,
            valorInformadoProtocolo,
            valorProcessadoProtocolo,
            valorLiberadoProtocolo,
            valorGlosaProtocolo,

            // Data Pagamento
            dataPagamento: dataPagamentoFormatada,

            // Guia
            numeroGuiaPrestador,
            numeroGuiaOperadora,
            senha,
            numeroCarteira,
            dataInicioFat,
            situacaoGuia,
            valorInformadoGuia,
            valorProcessadoGuia,
            valorLiberadoGuia,
            valorGlosaGuia,

            // Item/Procedimento
            sequencialItem: this.getTagValue(detalhe, 'sequencialItem'),
            dataRealizacao: this.formatDate(this.getTagValue(detalhe, 'dataRealizacao')),
            codigoTabela: this.getTagValue(detalhe, 'codigoTabela'),
            codigoProcedimento: this.getTagValue(detalhe, 'codigoProcedimento'),
            descricaoProcedimento: this.getTagValue(detalhe, 'descricaoProcedimento'),
            grauParticipacao: this.getTagValue(detalhe, 'grauParticipacao'),
            valorInformado: this.formatValue(this.getTagValue(detalhe, 'valorInformado')),
            qtdExecutada: this.getTagValue(detalhe, 'qtdExecutada'),
            valorProcessado: this.formatValue(this.getTagValue(detalhe, 'valorProcessado')),
            valorLiberado: this.formatValue(this.getTagValue(detalhe, 'valorLiberado')),
            valorGlosa: this.formatValue(this.getTagValue(detalhe, 'valorGlosa')),
            tipoGlosa: this.getTagValue(detalhe, 'tipoGlosa'),
          };

          rows.push(row);
        }
      }

      logger.debug(`XML parseado: ${rows.length} linhas extraidas`);
    } catch (error) {
      logger.error(`Erro ao parsear XML: ${error}`);
    }

    return rows;
  }
}

export const xmlParser = new XmlParser();
