/**
 * Servico para busca de Protocolos via API
 *
 * Single Responsibility: Gerencia busca de protocolos via HTTP
 * Evita problemas de overlay/loading do browser
 */

import { ApiClient } from './ApiClient.js';
import { logger, logHeader, logSection } from '@utils/logger';

/**
 * Endpoints da API de Protocolos (Analise de Conta Medica)
 */
const ENDPOINTS = {
  iniciar: '/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/iniciarListarProtocolos.do',
  listar: '/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/iniciarListarProtocolos.do'
} as const;

/**
 * Dados de um protocolo extraido da lista
 */
export interface ProtocoloApiItem {
  operadora: string;
  protocolo: string;
  dataEnvio: string;
  versao: string;
  // Parametros para obterCM.do
  cdReferencia: string;
  seqProtocolo: string;
  codProtocolo: string;
  dataProtocolo: string;
  cdOperadora: string;
}

/**
 * Parametros de busca
 */
export interface ProtocoloSearchParams {
  cdReferencia: string;
  cnpjCpf: string;
  dataIni: string;
  dataFim: string;
  cdOperadora?: string;
}

/**
 * Servico para buscar protocolos via API
 */
export class ProtocoloApiService {
  private readonly apiClient: ApiClient;

  constructor(apiClient: ApiClient) {
    this.apiClient = apiClient;
  }

  /**
   * Captura todos os cdReferencia disponiveis no portal via API
   * Faz GET na pagina de listagem e parseia o select de cdReferencia
   */
  async capturarCdReferencias(): Promise<string[]> {
    logger.info('Capturando codigos referenciados do portal via API...');

    const response = await this.apiClient.get(ENDPOINTS.iniciar);

    if (response.status !== 200) {
      logger.warn(`Falha ao acessar pagina de protocolos: HTTP ${response.status}`);
      return [];
    }

    // Extrair bloco do select via indexOf (mais robusto que regex para HTML irregular)
    const selectStart = response.html.indexOf('<select name="cdReferencia"');
    if (selectStart === -1) {
      logger.warn('Select de cdReferencia nao encontrado no HTML');
      return [];
    }

    const selectEnd = response.html.indexOf('</select', selectStart);
    if (selectEnd === -1) {
      logger.warn('Fechamento do select nao encontrado');
      return [];
    }

    const selectBlock = response.html.substring(selectStart, selectEnd);

    // Parsear options — suporta aspas simples e duplas
    const optionRegex = /<option\s+value=['"]([\d]+)['"]/g;
    const valores: string[] = [];
    let match;

    while ((match = optionRegex.exec(selectBlock)) !== null) {
      valores.push(match[1]);
    }

    if (valores.length > 0) {
      logger.info(`Codigos referenciados encontrados: ${valores.join(', ')}`);
    } else {
      logger.warn('Nenhum cdReferencia com valor numerico encontrado no select');
    }

    return valores;
  }

  /**
   * Repete capturarCdReferencias quando o portal demora a montar o select
   * (comum em horario de pico ou contas com menu lento).
   */
  async capturarCdReferenciasComRetry(): Promise<string[]> {
    const maxAttempts = parseInt(process.env.CDREF_RETRY_ATTEMPTS || '6', 10);
    const delayMs = parseInt(process.env.CDREF_RETRY_DELAY_MS || '5000', 10);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const refs = await this.capturarCdReferencias();
      if (refs.length > 0) {
        return refs;
      }
      if (attempt < maxAttempts) {
        logger.info(
          `cdReferencia ainda vazio — aguardando ${delayMs}ms antes da tentativa ${attempt + 1}/${maxAttempts}...`
        );
        await this.sleep(delayMs);
      }
    }

    return [];
  }

  /**
   * Busca protocolos por periodo (com paginacao)
   */
  async buscarPorPeriodo(params: ProtocoloSearchParams): Promise<ProtocoloApiItem[]> {
    logSection(`Buscando protocolos: ${params.dataIni} a ${params.dataFim}`);

    // Remover zeros a esquerda do cdReferencia
    const cdRefSemZeros = params.cdReferencia.replace(/^0+/, '');

    const formData = {
      cdReferencia: cdRefSemZeros,
      cnpjCpf: params.cnpjCpf,
      dataIni: params.dataIni,
      dataFim: params.dataFim,
      cdOperadora: params.cdOperadora || '999999', // AMBAS
      tipoDemo: 'CM',
      radio: '0', // Periodo de envio
      numProtocolo: '',
      dataPagamento: '',
      sadt: ''
    };

    const response = await this.postWithRetry(ENDPOINTS.listar, formData);

    if (response.status !== 200) {
      throw new Error(`Erro na busca de protocolos: HTTP ${response.status}`);
    }

    // Parsear primeira pagina
    let allProtocolos = this.parseProtocolosHtml(response.html, params.cdReferencia);

    // Verificar se tem mais paginas
    const totalMatch = response.html.match(/(\d+)\s*itens?\s*encontrados?/i);
    const total = totalMatch ? parseInt(totalMatch[1], 10) : allProtocolos.length;

    if (total > 10) {
      logger.info(`Total: ${total} protocolos (${Math.ceil(total / 10)} paginas)`);

      // Buscar paginas adicionais
      const nextPageLinks = this.extractNextPageLinks(response.html);

      for (const pageUrl of nextPageLinks) {
        await this.sleep(1000);

        const pageResponse = await this.getPage(pageUrl);
        if (pageResponse.status === 200) {
          const pageProtocolos = this.parseProtocolosHtml(pageResponse.html, params.cdReferencia);
          allProtocolos = allProtocolos.concat(pageProtocolos);
        }
      }
    }

    logger.info(`Encontrados ${allProtocolos.length} protocolos`);
    return allProtocolos;
  }

  /**
   * Extrai links de paginacao do HTML
   */
  private extractNextPageLinks(html: string): string[] {
    const links: string[] = [];

    // Encontrar total de itens e calcular paginas
    const totalMatch = html.match(/(\d+)\s*itens?\s*encontrados?/i);
    if (!totalMatch) return links;

    const total = parseInt(totalMatch[1], 10);
    const totalPages = Math.ceil(total / 10);

    // Encontrar padrao do link de paginacao (d-XXXXXX-p=N)
    const linkMatch = html.match(/d-(\d+)-p=(\d+)/);
    if (!linkMatch) return links;

    const displayTagId = linkMatch[1];

    // Encontrar URL base do link de paginacao
    const urlMatch = html.match(/href="([^"]*d-\d+-p=\d+[^"]*)"/);
    if (!urlMatch) return links;

    // Construir URL base
    let baseUrl = urlMatch[1].replace(/&amp;/g, '&');
    baseUrl = baseUrl.replace(/d-\d+-p=\d+/, `d-${displayTagId}-p=PAGENUM`);

    // Gerar links para todas as paginas (exceto a primeira)
    for (let page = 2; page <= totalPages; page++) {
      const pageUrl = baseUrl.replace('PAGENUM', String(page));
      links.push(pageUrl);
    }

    return links;
  }

  /**
   * Faz requisicao GET para uma pagina
   */
  private async getPage(url: string): Promise<{ status: number; html: string }> {
    const response = await this.apiClient.get(url);
    return {
      status: response.status,
      html: response.html
    };
  }

  /**
   * Busca todos os protocolos do periodo (com paginacao automatica)
   * Suporta multiplos cdReferencia — busca para cada um e unifica resultados
   */
  async buscarTodosPeriodo(
    cdReferencias: string[],
    cnpjCpf: string,
    dataIni: string,
    dataFim: string
  ): Promise<ProtocoloApiItem[]> {
    logHeader('Busca de Protocolos via API');
    logger.info(`Periodo: ${dataIni} a ${dataFim}`);
    logger.info(`Codigos Referenciados: ${cdReferencias.join(', ')}`);

    const protocolosMap = new Map<string, ProtocoloApiItem>();

    for (const cdRef of cdReferencias) {
      logger.info(`Buscando protocolos para cdReferencia: ${cdRef}`);

      const protocolos = await this.buscarPorPeriodo({
        cdReferencia: cdRef,
        cnpjCpf,
        dataIni,
        dataFim
      });

      // Remover duplicatas por codProtocolo
      for (const p of protocolos) {
        if (!protocolosMap.has(p.codProtocolo)) {
          protocolosMap.set(p.codProtocolo, p);
        }
      }

      // Delay entre buscas de cdReferencia diferentes
      if (cdReferencias.length > 1) {
        await this.sleep(2000);
      }
    }

    logger.info(`Total unificado: ${protocolosMap.size} protocolos unicos`);
    return Array.from(protocolosMap.values());
  }

  /**
   * Executa POST com retry para erros 503 e 504
   */
  private async postWithRetry(
    endpoint: string,
    formData: Record<string, string | string[]>,
    maxRetries = 3,
    delayMs = 2000
  ) {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const response = await this.apiClient.post(endpoint, formData);

      // Retry para erros de servidor (503 Service Unavailable, 504 Gateway Timeout)
      if (response.status === 503 || response.status === 504) {
        const errorMsg = response.status === 503 ? 'Servico indisponivel' : 'Gateway Timeout';
        lastError = new Error(`HTTP ${response.status} - ${errorMsg}`);
        if (attempt < maxRetries) {
          logger.warn(`Tentativa ${attempt}/${maxRetries} falhou (${response.status}). Aguardando ${delayMs}ms...`);
          await this.sleep(delayMs);
          delayMs = Math.min(delayMs * 2, 30000); // Backoff exponencial, max 30s
          continue;
        }
      }

      return response;
    }

    throw lastError || new Error('Falha apos multiplas tentativas');
  }

  /**
   * Delay helper
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Parseia HTML da lista de protocolos
   */
  private parseProtocolosHtml(html: string, defaultCdReferencia: string): ProtocoloApiItem[] {
    const protocolos: ProtocoloApiItem[] = [];

    // Formato: submeterXML('acao','cdReferencia','seqProtocolo','codProtocolo','versao','dataProtocolo','cdOperadora')
    // Exemplo: submeterXML('/PCBS-.../obterCM.do','892998','45045973','341218066188','4.01.00','05.05.2025','421715')
    const linkRegex = /submeterXML\s*\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g;

    let match;
    while ((match = linkRegex.exec(html)) !== null) {
      const [, , cdReferencia, seqProtocolo, codProtocolo, versao, dataProtocolo, cdOperadora] = match;

      // Buscar contexto ao redor do match para extrair dados adicionais
      const startIdx = Math.max(0, match.index - 500);
      const endIdx = Math.min(html.length, match.index + 500);
      const context = html.substring(startIdx, endIdx);

      // Extrair numero do protocolo (texto do link - 12 digitos)
      const protocoloMatch = context.match(/>(\d{12})</);
      const protocoloNum = protocoloMatch ? protocoloMatch[1] : codProtocolo;

      // Extrair operadora
      const operadoraMatch = context.match(/<td[^>]*>\s*<span[^>]*>([^<]+)<\/span>\s*<\/td>/);
      const operadora = operadoraMatch ? operadoraMatch[1].trim() : '';

      // Extrair data de envio (formato dd/mm/yyyy ou dd.mm.yyyy)
      const dataEnvioMatch = context.match(/(\d{2}[.\/]\d{2}[.\/]\d{4})/);
      const dataEnvio = dataEnvioMatch ? dataEnvioMatch[1].replace(/\./g, '/') : '';

      protocolos.push({
        operadora,
        protocolo: protocoloNum,
        dataEnvio,
        versao,
        cdReferencia: cdReferencia || defaultCdReferencia,
        seqProtocolo,
        codProtocolo,
        dataProtocolo: dataProtocolo.replace(/\./g, '/'),
        cdOperadora
      });
    }

    // Remover duplicatas por codProtocolo
    const uniqueMap = new Map<string, ProtocoloApiItem>();
    for (const p of protocolos) {
      if (!uniqueMap.has(p.codProtocolo)) {
        uniqueMap.set(p.codProtocolo, p);
      }
    }

    return Array.from(uniqueMap.values());
  }
}
