import * as fs from 'fs';
import { XMLParser } from 'fast-xml-parser';
import ExcelJS from 'exceljs';
import { logger } from '@utils/logger';

/**
 * Linha de dados extraida de um XML TISS de demonstrativo (uma por item de guia).
 * (antes vinha do repositorio do banco; agora e local, o bot nao usa mais banco.)
 */
export interface DemonstrativoRow {
  registro_ans: string;
  numero_demonstrativo: string;
  nome_operadora: string;
  cnpj_operadora: string;
  data_emissao: string;
  nome_clinic: string;
  cnpj_clinic: string;
  codigo_prestador: string;
  cnes: string;
  numero_protocolo: string;
  data_protocolo: string;
  situacao_protocolo: string;
  data_pagamento: string;
  numero_guia_prestador: string;
  numero_guia_operadora: string;
  senha: string;
  numero_carteira: string;
  data_inicio_faturamento: string;
  situacao_guia: string;
  valor_informado_guia: string;
  valor_processado_guia: string;
  valor_liberado_guia: string;
  valor_glosa_guia: string;
  sequencial_item: string;
  data_realizacao: string;
  codigo_tabela: string;
  codigo_procedimento: string;
  descricao_procedimento: string;
  qtd_executada: string;
  grau_participacao: string;
  tipo_glosa: string;
  glosas: string;
  valor_informado_item: string;
  valor_processado_item: string;
  valor_liberado_item: string;
  valor_glosa_item: string;
  valor_informado_protocolo: string;
  valor_processado_protocolo: string;
  valor_liberado_protocolo: string;
  valor_glosa_protocolo: string;
}

// Mapa de pagamento: numero_protocolo -> data_pagamento
interface PagamentoInfo {
  numeroProtocolo: string;
  dataPagamento: string;
  valorPago?: string;
}

// Mapeamento de situações
const SITUACAO_MAP: Record<string, string> = {
  '1': 'Recebido',
  '2': 'Em Análise',
  '3': 'Liberado Para Pagamento',
  '4': 'Encerrado Sem Pagamento',
  '5': 'Analisado e Aguardando Liberação Para o Pagamento',
  '6': 'Pagamento Efetuado',
  '7': 'Não Localizado',
  '8': 'Aguardando Informação Complementar',
  '9': 'Cancelado'
};

function getSituacaoDescricao(codigo: string): string {
  return SITUACAO_MAP[codigo] || codigo;
}

export class XmlToExcelService {
  private parser: XMLParser;
  private pagamentoMap: Map<string, PagamentoInfo> = new Map();

  constructor() {
    this.parser = new XMLParser({
      ignoreAttributes: false,
      removeNSPrefix: true // Remove o prefixo ans: dos elementos
    });
  }

  /**
   * Retorna descrição da glosa pelo código.
   * O de-para de glosas vinha do banco (agora removido); sem ele, retorna vazio
   * (mesmo comportamento de antes, ja que o mapa nunca era carregado no fluxo ativo).
   */
  getGlosaDescricao(_codigo: string): string {
    return '';
  }

  /**
   * Parseia XML de Demonstrativo de Pagamento e extrai datas de pagamento
   * Preenche o pagamentoMap com numero_protocolo -> data_pagamento
   * Estrutura: pagamentos.pagamentosPorData.dadosPagamento.dataPagamento
   *            pagamentos.pagamentosPorData.dadosResumo.relacaoProtocolos.numeroProtocolo
   */
  parsePagamentoXml(xmlPath: string): void {
    try {
      const xmlContent = fs.readFileSync(xmlPath, 'utf-8');
      const parsed = this.parser.parse(xmlContent);

      const mensagem = parsed.mensagemTISS;
      if (!mensagem) {
        logger.warn('Estrutura XML de pagamento inválida: mensagemTISS não encontrada');
        return;
      }

      const operadoraParaPrestador = mensagem.operadoraParaPrestador;
      if (!operadoraParaPrestador) {
        logger.warn('operadoraParaPrestador não encontrada no XML de pagamento');
        return;
      }

      // Demonstrativo de pagamento
      const demonstrativos = operadoraParaPrestador.demonstrativosRetorno?.demonstrativoPagamento;
      if (!demonstrativos) {
        logger.warn('Nenhum demonstrativo de pagamento encontrado');
        return;
      }

      const demoArray = Array.isArray(demonstrativos) ? demonstrativos : [demonstrativos];

      for (const demo of demoArray) {
        // Navega para pagamentos.pagamentosPorData
        const pagamentos = demo.pagamentos;
        if (!pagamentos) continue;

        const pagamentosPorData = pagamentos.pagamentosPorData;
        if (!pagamentosPorData) continue;

        const pagamentosPorDataArray = Array.isArray(pagamentosPorData) ? pagamentosPorData : [pagamentosPorData];

        for (const pagamentoPorData of pagamentosPorDataArray) {
          // Extrai dataPagamento de dadosPagamento
          const dadosPagamento = pagamentoPorData.dadosPagamento || {};
          const dataPagamento = String(dadosPagamento.dataPagamento || '').trim();

          // Extrai protocolos de dadosResumo.relacaoProtocolos
          const dadosResumo = pagamentoPorData.dadosResumo || {};
          const relacaoProtocolos = dadosResumo.relacaoProtocolos;
          if (!relacaoProtocolos) continue;

          const protocolosArray = Array.isArray(relacaoProtocolos) ? relacaoProtocolos : [relacaoProtocolos];

          for (const protocolo of protocolosArray) {
            const numeroProtocolo = String(protocolo.numeroProtocolo || '').trim();
            if (numeroProtocolo && dataPagamento) {
              this.pagamentoMap.set(numeroProtocolo, {
                numeroProtocolo,
                dataPagamento,
                valorPago: String(protocolo.valorLiberado || '')
              });
            }

            // Também mapeia por guia (numeroGuiaOperadora)
            const guiasDoLote = protocolo.guiasDoLote;
            if (guiasDoLote) {
              const guiasArray = Array.isArray(guiasDoLote) ? guiasDoLote : [guiasDoLote];
              for (const guia of guiasArray) {
                const numeroGuia = String(guia.numeroGuiaOperadora || '').trim();
                if (numeroGuia && dataPagamento) {
                  this.pagamentoMap.set(`guia_${numeroGuia}`, {
                    numeroProtocolo,
                    dataPagamento,
                    valorPago: String(guia.valorLiberadoGuia || '')
                  });
                }
              }
            }
          }
        }
      }

      logger.info(`Carregadas ${this.pagamentoMap.size} datas de pagamento do XML`);

    } catch (error) {
      logger.error(`Erro ao parsear XML de pagamento: ${error}`);
    }
  }

  /**
   * Retorna data de pagamento pelo número do protocolo ou guia
   */
  getDataPagamento(numeroProtocolo: string, numeroGuiaOperadora?: string): string {
    // Tenta pelo protocolo primeiro
    const pagamento = this.pagamentoMap.get(numeroProtocolo);
    if (pagamento) {
      return pagamento.dataPagamento;
    }

    // Tenta pela guia
    if (numeroGuiaOperadora) {
      const pagamentoGuia = this.pagamentoMap.get(`guia_${numeroGuiaOperadora}`);
      if (pagamentoGuia) {
        return pagamentoGuia.dataPagamento;
      }
    }

    // Fallback: data de pagamento global (extraída do HTML quando não há protocolo/guia específicos)
    const global = this.pagamentoMap.get('global');
    if (global) {
      return global.dataPagamento;
    }

    return '';
  }

  /**
   * Adiciona entradas ao mapa de pagamentos (usado pelo fallback HTML)
   */
  addPagamentoEntries(entries: { numeroProtocolo: string; dataPagamento: string; numeroGuia?: string }[]): void {
    for (const entry of entries) {
      if (entry.numeroProtocolo && entry.dataPagamento) {
        this.pagamentoMap.set(entry.numeroProtocolo, {
          numeroProtocolo: entry.numeroProtocolo,
          dataPagamento: entry.dataPagamento,
        });
      }
      if (entry.numeroGuia && entry.dataPagamento) {
        this.pagamentoMap.set(`guia_${entry.numeroGuia}`, {
          numeroProtocolo: entry.numeroProtocolo,
          dataPagamento: entry.dataPagamento,
        });
      }
    }
    logger.info(`Adicionadas ${entries.length} entradas de pagamento ao mapa (total: ${this.pagamentoMap.size})`);
  }

  /**
   * Limpa o mapa de pagamentos para nova execução
   */
  clearPagamentoMap(): void {
    this.pagamentoMap.clear();
  }

  /**
   * Parseia um arquivo XML TISS e retorna as linhas de dados
   */
  parseXmlFile(xmlPath: string): DemonstrativoRow[] {
    const rows: DemonstrativoRow[] = [];

    try {
      const xmlContent = fs.readFileSync(xmlPath, 'utf-8');
      const parsed = this.parser.parse(xmlContent);

      // Navega até os demonstrativos
      const mensagem = parsed.mensagemTISS;
      if (!mensagem) {
        logger.warn('Estrutura XML inválida: mensagemTISS não encontrada');
        return rows;
      }

      const operadoraParaPrestador = mensagem.operadoraParaPrestador;
      if (!operadoraParaPrestador) {
        logger.warn('operadoraParaPrestador não encontrada');
        return rows;
      }

      const demonstrativos = operadoraParaPrestador.demonstrativosRetorno?.demonstrativoAnaliseConta;
      if (!demonstrativos) {
        logger.warn('Nenhum demonstrativo encontrado');
        return rows;
      }

      // Garante que seja array
      const demoArray = Array.isArray(demonstrativos) ? demonstrativos : [demonstrativos];

      for (const demo of demoArray) {
        const cabecalho = demo.cabecalhoDemonstrativo || {};
        const dadosPrestador = demo.dadosPrestador || {};
        const dadosContratado = dadosPrestador.dadosContratado || {};
        const dadosConta = demo.dadosConta || {};
        const dadosProtocolo = dadosConta.dadosProtocolo || {};

        // Processa guias primeiro para calcular totais do protocolo
        const guias = dadosProtocolo.relacaoGuias;
        if (!guias) continue;

        const guiasArray = Array.isArray(guias) ? guias : [guias];

        // Calcula totais do protocolo somando valores das guias
        let totalInformadoProtocolo = 0;
        let totalProcessadoProtocolo = 0;
        let totalLiberadoProtocolo = 0;
        let totalGlosaProtocolo = 0;

        for (const guia of guiasArray) {
          totalInformadoProtocolo += parseFloat(String(guia.valorInformadoGuia || '0').replace(',', '.')) || 0;
          totalProcessadoProtocolo += parseFloat(String(guia.valorProcessadoGuia || '0').replace(',', '.')) || 0;
          totalLiberadoProtocolo += parseFloat(String(guia.valorLiberadoGuia || '0').replace(',', '.')) || 0;
          totalGlosaProtocolo += parseFloat(String(guia.valorGlosaGuia || '0').replace(',', '.')) || 0;
        }

        // Obtém data de pagamento do mapa (se disponível)
        const numeroProtocolo = String(dadosProtocolo.numeroProtocolo || '');
        const dataPagamento = this.getDataPagamento(numeroProtocolo);

        // Dados base do demonstrativo com totais calculados
        const baseData = {
          registro_ans: String(cabecalho.registroANS || ''),
          nome_operadora: String(cabecalho.nomeOperadora || ''),
          cnpj_operadora: String(cabecalho.numeroCNPJ || ''),
          nome_clinic: String(dadosContratado.nomeContratado || ''),
          cnpj_clinic: String(dadosContratado.cnpjContratado || ''),
          codigo_prestador: String(dadosContratado.codigoPrestadorNaOperadora || ''),
          cnes: dadosPrestador.CNES !== undefined ? String(dadosPrestador.CNES) : '',
          numero_demonstrativo: String(cabecalho.numeroDemonstrativo || ''),
          numero_protocolo: numeroProtocolo,
          data_protocolo: String(dadosProtocolo.dataProtocolo || ''),
          situacao_protocolo: getSituacaoDescricao(String(dadosProtocolo.situacaoProtrocolo || '')),
          data_pagamento: dataPagamento,
          data_emissao: String(cabecalho.dataEmissao || ''),
          // Totais calculados a partir das guias
          valor_informado_protocolo: totalInformadoProtocolo.toFixed(2),
          valor_processado_protocolo: totalProcessadoProtocolo.toFixed(2),
          valor_liberado_protocolo: totalLiberadoProtocolo.toFixed(2),
          valor_glosa_protocolo: totalGlosaProtocolo.toFixed(2)
        };

        for (const guia of guiasArray) {
          const guiaData = {
            numero_guia_prestador: String(guia.numeroGuiaPrestador || ''),
            numero_guia_operadora: String(guia.numeroGuiaOperadora || ''),
            senha: String(guia.senha || ''),
            numero_carteira: String(guia.numeroCarteira || ''),
            data_inicio_faturamento: String(guia.dataInicioFat || ''),
            situacao_guia: getSituacaoDescricao(String(guia.situacaoGuia || '')),
            valor_informado_guia: String(guia.valorInformadoGuia || ''),
            valor_processado_guia: String(guia.valorProcessadoGuia || ''),
            valor_liberado_guia: String(guia.valorLiberadoGuia || ''),
            valor_glosa_guia: String(guia.valorGlosaGuia || '')
          };

          // Processa detalhes (procedimentos)
          const detalhes = guia.detalhesGuia;
          if (!detalhes) continue;

          const detalhesArray = Array.isArray(detalhes) ? detalhes : [detalhes];

          for (const detalhe of detalhesArray) {
            const procedimento = detalhe.procedimento || {};
            const glosaData = detalhe.relacaoGlosa || {};
            const tipoGlosa = String(glosaData.tipoGlosa || '');

            const row: DemonstrativoRow = {
              ...baseData,
              ...guiaData,
              data_realizacao: String(detalhe.dataRealizacao || ''),
              sequencial_item: String(detalhe.sequencialItem || ''),
              codigo_tabela: String(procedimento.codigoTabela || ''),
              codigo_procedimento: String(procedimento.codigoProcedimento || ''),
              descricao_procedimento: String(procedimento.descricaoProcedimento || ''),
              grau_participacao: String(detalhe.grauParticipacao || ''),
              qtd_executada: String(detalhe.qtdExecutada || ''),
              valor_informado_item: String(detalhe.valorInformado || ''),
              valor_processado_item: String(detalhe.valorProcessado || ''),
              valor_liberado_item: String(detalhe.valorLiberado || ''),
              valor_glosa_item: String(glosaData.valorGlosa || ''),
              tipo_glosa: tipoGlosa,
              glosas: this.getGlosaDescricao(tipoGlosa)
            };

            rows.push(row);
          }
        }
      }

      logger.info(`Extraídas ${rows.length} linhas do XML`);

    } catch (error) {
      logger.error(`Erro ao parsear XML: ${error}`);
    }

    return rows;
  }

  /**
   * Exporta os dados para Excel
   */
  async exportToExcel(rows: DemonstrativoRow[], outputPath: string): Promise<string> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Mediservice-Recebimento Bot';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Demonstrativos');

    // Define colunas (compatíveis com tabela mediservice)
    sheet.columns = [
      { header: 'registro_ans', key: 'registro_ans', width: 12 },
      { header: 'nome_operadora', key: 'nome_operadora', width: 40 },
      { header: 'cnpj_operadora', key: 'cnpj_operadora', width: 18 },
      { header: 'nome_clinic', key: 'nome_clinic', width: 30 },
      { header: 'cnpj_clinic', key: 'cnpj_clinic', width: 18 },
      { header: 'cnes', key: 'cnes', width: 10 },
      { header: 'numero_demonstrativo', key: 'numero_demonstrativo', width: 15 },
      { header: 'numero_protocolo', key: 'numero_protocolo', width: 15 },
      { header: 'data_protocolo', key: 'data_protocolo', width: 12 },
      { header: 'situacao_protocolo', key: 'situacao_protocolo', width: 35 },
      { header: 'data_pagamento', key: 'data_pagamento', width: 12 },
      { header: 'numero_guia_prestador', key: 'numero_guia_prestador', width: 15 },
      { header: 'numero_guia_operadora', key: 'numero_guia_operadora', width: 15 },
      { header: 'situacao_guia', key: 'situacao_guia', width: 35 },
      { header: 'senha', key: 'senha', width: 15 },
      { header: 'numero_carteira', key: 'numero_carteira', width: 20 },
      { header: 'data_emissao', key: 'data_emissao', width: 12 },
      { header: 'data_inicio_faturamento', key: 'data_inicio_faturamento', width: 15 },
      { header: 'data_realizacao', key: 'data_realizacao', width: 12 },
      { header: 'sequencia_item', key: 'sequencia_item', width: 10 },
      { header: 'codigo_tabela', key: 'codigo_tabela', width: 12 },
      { header: 'codigo_procedimento', key: 'codigo_procedimento', width: 15 },
      { header: 'descricao_procedimento', key: 'descricao_procedimento', width: 50 },
      { header: 'grau_participacao', key: 'grau_participacao', width: 12 },
      { header: 'quantidade_executada', key: 'quantidade_executada', width: 15 },
      { header: 'valor_informado_item', key: 'valor_informado_item', width: 15 },
      { header: 'valor_processado_item', key: 'valor_processado_item', width: 15 },
      { header: 'valor_liberado_item', key: 'valor_liberado_item', width: 15 },
      { header: 'valor_glosa_item', key: 'valor_glosa_item', width: 15 },
      { header: 'tipo_glosa', key: 'tipo_glosa', width: 10 },
      { header: 'glosas', key: 'glosas', width: 50 },
      { header: 'valor_informado_guia', key: 'valor_informado_guia', width: 15 },
      { header: 'valor_processado_guia', key: 'valor_processado_guia', width: 15 },
      { header: 'valor_liberado_guia', key: 'valor_liberado_guia', width: 15 },
      { header: 'valor_glosa_guia', key: 'valor_glosa_guia', width: 15 },
      { header: 'valor_informado_protocolo', key: 'valor_informado_protocolo', width: 18 },
      { header: 'valor_processado_protocolo', key: 'valor_processado_protocolo', width: 18 },
      { header: 'valor_liberado_protocolo', key: 'valor_liberado_protocolo', width: 18 },
      { header: 'valor_glosa_protocolo', key: 'valor_glosa_protocolo', width: 18 }
    ];

    // Estiliza cabeçalho
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF4472C4' }
    };
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

    // Adiciona dados
    for (const row of rows) {
      sheet.addRow(row);
    }

    // Formata colunas de valor como número
    const valorColumns = [
      'valor_informado_item', 'valor_processado_item', 'valor_liberado_item', 'valor_glosa_item',
      'valor_informado_guia', 'valor_processado_guia', 'valor_liberado_guia', 'valor_glosa_guia',
      'valor_informado_protocolo', 'valor_processado_protocolo', 'valor_liberado_protocolo', 'valor_glosa_protocolo'
    ];

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) {
        valorColumns.forEach(colKey => {
          const col = sheet.columns.find(c => c.key === colKey);
          if (col && col.number) {
            const cell = row.getCell(col.number);
            const value = parseFloat(String(cell.value || '0').replace(',', '.'));
            if (!isNaN(value)) {
              cell.value = value;
              cell.numFmt = '#,##0.00';
            }
          }
        });
      }
    });

    // Salva arquivo
    await workbook.xlsx.writeFile(outputPath);
    logger.info(`Excel salvo: ${outputPath}`);

    return outputPath;
  }
}

export const xmlToExcelService = new XmlToExcelService();
