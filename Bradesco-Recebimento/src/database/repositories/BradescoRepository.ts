import { Repository } from 'typeorm';
import type { GuiaData } from '../../types';
import { AppDataSource } from '../config';
import { Bradesco, Glosa } from '../entities';
import { logger } from '@utils/logger.js';
import { retry } from '@utils/retry.js';

/**
 * Resultado da operacao de insercao em lote
 */
export interface ResultadoInsercao {
  total: number;
  inseridos: number;
  erros: number;
}

/**
 * Repository para acesso a tabela bradesco
 * Segue o principio SRP (Single Responsibility) e padrao Repository
 */
export class BradescoRepository {
  private repository: Repository<Bradesco>;
  private glosaRepository: Repository<Glosa>;
  private glosaCache: Map<number, string> = new Map();

  constructor() {
    this.repository = AppDataSource.getRepository(Bradesco);
    this.glosaRepository = AppDataSource.getRepository(Glosa);
  }

  /**
   * Carrega todas as glosas da tabela glosas para cache
   * Mapeia disallowance_code -> disallowance_description
   */
  private async carregarGlosas(): Promise<void> {
    if (this.glosaCache.size > 0) return;

    const glosas = await this.glosaRepository.find();
    for (const glosa of glosas) {
      this.glosaCache.set(glosa.disallowance_code, glosa.disallowance_description);
    }
  }

  /**
   * Busca descricao da glosa pelo codigo
   */
  private getDescricaoGlosa(codigoGlosa: number | null): string | null {
    if (codigoGlosa === null) return null;
    return this.glosaCache.get(codigoGlosa) || null;
  }

  /**
   * Converte data para YYYY-MM-DD (formato PostgreSQL)
   * Aceita: DD/MM/YYYY, DD/MM/YY, DD.MM.YYYY, DD.MM.YY, YYYY-MM-DD, YY-MM-DD
   */
  private parseDate(dateStr: string | null | undefined): string | null {
    if (!dateStr || dateStr.trim() === '') return null;

    // Formato DD/MM/YYYY ou DD/MM/YY
    if (dateStr.includes('/')) {
      const parts = dateStr.split('/');
      if (parts.length !== 3) return null;
      const [day, month, year] = parts;
      const fullYear = year.length === 2 ? `20${year}` : year;
      return `${fullYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }

    // Formato DD.MM.YYYY ou DD.MM.YY
    if (dateStr.includes('.')) {
      const parts = dateStr.split('.');
      if (parts.length !== 3) return null;
      const [day, month, year] = parts;
      const fullYear = year.length === 2 ? `20${year}` : year;
      return `${fullYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }

    // Formato YY-MM-DD ou YYYY-MM-DD
    if (dateStr.includes('-')) {
      const parts = dateStr.split('-');
      if (parts.length !== 3) return null;
      const [first, month, day] = parts;
      const fullYear = first.length === 2 ? `20${first}` : first;
      return `${fullYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }

    return null;
  }

  /**
   * Remove formatacao de CNPJ (pontos, barras, tracos)
   */
  private cleanCnpj(value: string | null | undefined): string | undefined {
    if (!value || value.trim() === '') return undefined;
    return value.replace(/[.\-\/]/g, '');
  }

  /**
   * Converte valor monetario string para numero (null se vazio)
   */
  private parseDecimal(value: string | null | undefined): number | null {
    if (!value || value.trim() === '') return null;
    const cleaned = value.replace(/[R$\s.]/g, '').replace(',', '.');
    const num = parseFloat(cleaned);
    return isNaN(num) ? null : num;
  }

  /**
   * Converte string para inteiro (null se vazio)
   */
  private parseInt(value: string | null | undefined): number | null {
    if (!value || value.trim() === '') return null;
    const num = parseInt(value, 10);
    return isNaN(num) ? null : num;
  }

  /**
   * Retorna null se valor for vazio
   */
  private str(value: string | null | undefined): string | null {
    if (!value || value.trim() === '') return null;
    return value;
  }

  /**
   * Converte GuiaData para entidade Bradesco-Recebimento
   * Campos vazios ficam como null
   */
  private toEntity(guia: GuiaData): Partial<Bradesco> {
    return {
      // Dados da Operadora
      registro_ans: this.str(guia.registroANS),
      numero_demonstrativo: this.str(guia.numeroDoDemorstrativo),
      nome_operadora: this.str(guia.nomeDaOperadora),
      cnpj_operadora: this.cleanCnpj(guia.cnpjOperadora) || null,
      data_emissao: this.parseDate(guia.dataEmissao),

      // Dados do Clinic
      codigo_prestador: this.str(guia.codigoNaOperadora),
      cnpj_clinic: null,
      nome_clinic: null,
      cnes: this.str(guia.codigoCNES),

      // Dados do Protocolo (NOT NULL)
      numero_protocolo: this.str(guia.numeroDoProtocolo) || '',
      data_protocolo: this.parseDate(guia.dataDoProtocolo) || '',
      situacao_protocolo: this.str(guia.codigoDaSituacaoDoProtocolo) || '',
      valor_informado_protocolo: this.parseDecimal(guia.valorInformadoProtocolo) || 0.00,
      valor_processado_protocolo: this.parseDecimal(guia.valorProcessadoProtocolo) || 0.00,
      valor_liberado_protocolo: this.parseDecimal(guia.valorLiberadoProtocolo) || 0.00,
      valor_glosa_protocolo: this.parseDecimal(guia.valorGlosaProtocolo) || 0.00,
      data_pagamento: this.parseDate(guia.dataPagamento),

      // Dados da Guia
      numero_guia_prestador: this.str(guia.numeroDaGuiaNoPrestador),
      numero_guia_operadora: this.str(guia.numeroDaGuiaAtribuidaPelaOperadora),
      senha: this.str(guia.senha),
      numero_carteira: this.str(guia.numeroDaCarteira),
      situacao_guia: this.str(guia.codigoDaSituacaoDaGuia),
      valor_informado_guia: this.parseDecimal(guia.valorInformadoGuia),
      valor_processado_guia: this.parseDecimal(guia.valorProcessadoGuia),
      valor_liberado_guia: this.parseDecimal(guia.valorLiberadoGuia),
      valor_glosa_guia: this.parseDecimal(guia.valorGlosaGuia),

      // Dados do Item
      sequencial_item: this.parseInt(guia.sequencialItem),
      data_realizacao: this.parseDate(guia.dataRealizacao),
      codigo_tabela: this.parseInt(guia.codigoTabela),
      codigo_procedimento: this.parseInt(guia.codigoServico),
      descricao_procedimento: this.str(guia.descricaoServico),
      qtd_executada: this.parseInt(guia.quantidadeExecutada),
      grau_participacao: this.parseInt(guia.grauParticipacao),
      tipo_glosa: this.parseInt(guia.codigoGlosaItem),
      glosas: this.getDescricaoGlosa(this.parseInt(guia.codigoGlosaItem)),
      valor_informado_item: this.parseDecimal(guia.valorInformadoItem),
      valor_processado_item: this.parseDecimal(guia.valorProcessadoItem),
      valor_liberado_item: this.parseDecimal(guia.valorLiberadoItem),
      valor_glosa_item: this.parseDecimal(guia.valorGlosaItem),
    };
  }

  /**
   * Erros de conexao/timeout que justificam retry
   */
  private static readonly RETRYABLE_ERRORS = [
    'ETIMEDOUT',
    'ECONNRESET',
    'ECONNREFUSED',
    'timeout',
    'Connection terminated',
    'closed the connection',
  ];

  /**
   * Verifica se o erro e um erro de conexao/timeout passivel de retry
   */
  private isRetryableError(error: unknown): boolean {
    const msg = error instanceof Error ? error.message : String(error);
    return BradescoRepository.RETRYABLE_ERRORS.some((token) => msg.includes(token));
  }

  /**
   * Insere todos os registros em lote
   */
  async inserirEmLote(guias: GuiaData[]): Promise<ResultadoInsercao> {
    const resultado: ResultadoInsercao = {
      total: guias.length,
      inseridos: 0,
      erros: 0,
    };

    if (guias.length === 0) {
      return resultado;
    }

    // Carrega as glosas para o cache antes de processar
    await this.carregarGlosas();

    for (const guia of guias) {
      let entity: Partial<Bradesco> | null = null;
      try {
        entity = this.toEntity(guia);

        const entityToInsert = entity;
        await retry(
          () => this.repository.insert(entityToInsert),
          {
            maxAttempts: 5,
            delayMs: 1000,
            backoffMultiplier: 2,
            context: `Insert protocolo=${entityToInsert.numero_protocolo || 'N/A'}`,
            shouldRetry: (err) => this.isRetryableError(err),
          }
        );

        resultado.inseridos++;
      } catch (error) {
        // Se o erro nao e de conexao/timeout, contar como erro imediatamente
        // Se e de conexao/timeout, o retry ja esgotou as tentativas — contar como erro
        resultado.erros++;
        const errorMsg = error instanceof Error ? error.message : String(error);
        const protocolo = entity?.numero_protocolo || guia.numeroDoProtocolo || 'N/A';
        const guiaOp = entity?.numero_guia_operadora || guia.numeroDaGuiaAtribuidaPelaOperadora || 'N/A';
        const seq = entity?.sequencial_item ?? guia.sequencialItem ?? 'N/A';
        const retryInfo = this.isRetryableError(error) ? ' (apos retries)' : '';
        const logMsg = `Erro ao inserir registro${retryInfo}: protocolo=${protocolo}, guia=${guiaOp}, sequencial=${seq} - ${errorMsg}`;
        console.error(logMsg);
        logger.error(logMsg);
      }
    }

    // Validacao final
    const processados = resultado.inseridos + resultado.erros;
    if (processados !== resultado.total) {
      const perdidos = resultado.total - processados;
      const alertMsg = `ALERTA: ${perdidos} registro(s) perdido(s)! Total=${resultado.total}, Processados=${processados}`;
      console.error(alertMsg);
      logger.error(alertMsg);
    }

    return resultado;
  }
}