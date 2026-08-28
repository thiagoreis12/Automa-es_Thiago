import { parseStringPromise } from 'xml2js';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import logger from '../utils/logger.js';

/**
 * Uma linha do Demonstrativo de PAGAMENTO (TISS demonstrativoPagamento) — nivel
 * de guia dentro de um protocolo dentro de uma data de pagamento.
 *
 * OBS: e um XML DIFERENTE do de Analise de Conta (esse aqui nao tem detalhe de
 * procedimento; traz valores no nivel da guia + os dados bancarios do pagamento).
 * Estrutura:
 *   mensagemTISS > operadoraParaPrestador > demonstrativosRetorno >
 *   demonstrativoPagamento > { cabecalhoDemonstrativo, dadosContratado,
 *   pagamentos > pagamentosPorData > { dadosPagamento, dadosResumo >
 *   relacaoProtocolos > guiasDoLote } }
 */
export interface LinhaPagamento {
  // Cabecalho do demonstrativo
  nomeOperadora: string;
  cnpjOperadora: string;
  registroANS: string;
  numeroDemonstrativo: string;
  dataEmissao: string;
  codigoPrestador: string;
  cnes: string;

  // Dados do pagamento (por data)
  dataPagamento: string;
  formaPagamento: string;
  banco: string;
  agencia: string;
  conta: string;

  // Protocolo
  dataProtocolo: string;
  numeroProtocolo: string;
  numeroLote: string;
  valorInformadoProtocolo: number;
  valorProcessadoProtocolo: number;
  valorLiberadoProtocolo: number;
  valorGlosaProtocolo: number;

  // Guia
  numeroGuiaPrestador: string;
  numeroGuiaOperadora: string;
  senha: string;
  tipoPagamento: string;
  valorProcessadoGuia: number;
  valorLiberadoGuia: number;
  valorGlosaGuia: number;
}

// Extrai valor de elemento XML (aceita chave com ou sem prefixo ans:)
function getValue(obj: any, ...paths: string[]): string {
  for (const p of paths) {
    const keys = p.split('.');
    let current = obj;
    for (const key of keys) {
      if (!current) break;
      current = current[key] ?? current[`ans:${key}`];
    }
    if (current !== undefined && current !== null) {
      if (Array.isArray(current)) return String(current[0] ?? '');
      return String(current);
    }
  }
  return '';
}

function parseLocaleNumber(val: string): number {
  const trimmed = val.trim();
  if (!trimmed) return NaN;
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(trimmed)) {
    return parseFloat(trimmed.replace(/\./g, '').replace(',', '.'));
  }
  if (/^\d+,\d+$/.test(trimmed)) {
    return parseFloat(trimmed.replace(',', '.'));
  }
  return parseFloat(trimmed);
}

function getNumber(obj: any, ...paths: string[]): number {
  const val = getValue(obj, ...paths);
  const num = parseLocaleNumber(val);
  return isNaN(num) ? 0 : num;
}

function toArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

export class PagamentoExtractor {
  // Extrai as linhas de um unico XML de demonstrativo de pagamento
  async extractFromFile(filePath: string): Promise<LinhaPagamento[]> {
    const linhas: LinhaPagamento[] = [];

    try {
      // XML vem em iso-8859-1 (latin1)
      const xmlContent = readFileSync(filePath, 'latin1');
      const result = (await parseStringPromise(xmlContent, { explicitArray: false })) as any;

      const mensagem = result['ans:mensagemTISS'] ?? result['mensagemTISS'];
      const operadora = mensagem?.['ans:operadoraParaPrestador'] ?? mensagem?.['operadoraParaPrestador'];
      const demonstrativos = operadora?.['ans:demonstrativosRetorno'] ?? operadora?.['demonstrativosRetorno'];
      if (!demonstrativos) {
        logger.warn(`XML de pagamento sem demonstrativosRetorno: ${path.basename(filePath)}`);
        return linhas;
      }

      // Pode haver 1 ou N demonstrativoPagamento
      const demos = toArray(demonstrativos['ans:demonstrativoPagamento'] ?? demonstrativos['demonstrativoPagamento']);

      for (const demo of demos) {
        const cabecalho = demo['ans:cabecalhoDemonstrativo'] ?? demo['cabecalhoDemonstrativo'] ?? {};
        const dadosContratado = demo['ans:dadosContratado'] ?? demo['dadosContratado'] ?? {};
        const dadosPrestador = dadosContratado['ans:dadosPrestador'] ?? dadosContratado['dadosPrestador'] ?? {};

        const cab = {
          nomeOperadora: getValue(cabecalho, 'nomeOperadora'),
          cnpjOperadora: getValue(cabecalho, 'numeroCNPJ'),
          registroANS: getValue(cabecalho, 'registroANS'),
          numeroDemonstrativo: getValue(cabecalho, 'numeroDemonstrativo'),
          dataEmissao: getValue(cabecalho, 'dataEmissao'),
          codigoPrestador: getValue(dadosPrestador, 'codigoPrestadorNaOperadora'),
          cnes: getValue(dadosContratado, 'CNES'),
        };

        const pagamentos = demo['ans:pagamentos'] ?? demo['pagamentos'] ?? {};
        const porData = toArray(pagamentos['ans:pagamentosPorData'] ?? pagamentos['pagamentosPorData']);

        for (const pd of porData) {
          const dp = pd['ans:dadosPagamento'] ?? pd['dadosPagamento'] ?? {};
          const pag = {
            dataPagamento: getValue(dp, 'dataPagamento'),
            formaPagamento: getValue(dp, 'formaPagamento'),
            banco: getValue(dp, 'banco'),
            agencia: getValue(dp, 'agencia'),
            conta: getValue(dp, 'nrContaCheque', 'conta'),
          };

          const resumo = pd['ans:dadosResumo'] ?? pd['dadosResumo'] ?? {};
          const protocolos = toArray(resumo['ans:relacaoProtocolos'] ?? resumo['relacaoProtocolos']);

          for (const prot of protocolos) {
            const protInfo = {
              dataProtocolo: getValue(prot, 'dataProtocolo'),
              numeroProtocolo: getValue(prot, 'numeroProtocolo'),
              numeroLote: getValue(prot, 'numeroLote'),
              valorInformadoProtocolo: getNumber(prot, 'valorInformado'),
              valorProcessadoProtocolo: getNumber(prot, 'valorProcessado'),
              valorLiberadoProtocolo: getNumber(prot, 'valorLiberado'),
              valorGlosaProtocolo: getNumber(prot, 'valorGlosa'),
            };

            const guias = toArray(prot['ans:guiasDoLote'] ?? prot['guiasDoLote']);
            for (const guia of guias) {
              linhas.push({
                ...cab,
                ...pag,
                ...protInfo,
                numeroGuiaPrestador: getValue(guia, 'numeroGuiaPrestador'),
                numeroGuiaOperadora: getValue(guia, 'numeroGuiaOperadora'),
                senha: getValue(guia, 'senha'),
                tipoPagamento: getValue(guia, 'tipoPagamento'),
                valorProcessadoGuia: getNumber(guia, 'valorProcessadoGuia'),
                valorLiberadoGuia: getNumber(guia, 'valorLiberadoGuia'),
                valorGlosaGuia: getNumber(guia, 'valorGlosaGuia'),
              });
            }
          }
        }
      }

      logger.debug(`Pagamento: extraidas ${linhas.length} linha(s) de ${path.basename(filePath)}`);
    } catch (error) {
      logger.error(`Erro ao extrair pagamento de ${filePath}: ${(error as Error).message}`);
    }

    return linhas;
  }

  // Extrai de todos os XMLs de pagamento em um diretorio
  async extractFromDirectory(dirPath: string): Promise<LinhaPagamento[]> {
    const todas: LinhaPagamento[] = [];
    let files: string[];
    try {
      files = readdirSync(dirPath).filter((f) => f.endsWith('.xml'));
    } catch {
      return todas;
    }
    logger.info(`Pagamento: encontrados ${files.length} XML(s) em ${dirPath}`);
    for (const file of files) {
      const linhas = await this.extractFromFile(path.join(dirPath, file));
      todas.push(...linhas);
    }
    logger.info(`Pagamento: total de ${todas.length} linha(s) extraida(s)`);
    return todas;
  }
}
