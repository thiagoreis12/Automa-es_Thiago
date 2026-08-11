import { parseStringPromise } from 'xml2js';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';

/**
 * Parser do XML de Demonstrativo de Analise de Conta da ASSIM.
 *
 * O portal ASSIM (Cache CSP) entrega o demonstrativo como ZIP -> 1 XML TISS
 * `DEMONSTRATIVO_ANALISE_CONTA` padrao 4.01.00, namespace `ans:`, encoding
 * iso-8859-1. A estrutura e IDENTICA a do Porto/Sulamerica, entao este parser
 * e um port do XmlExtractor do Porto — com normalizacao extra para o caso de
 * multiplos `demonstrativoAnaliseConta` / `dadosProtocolo` no mesmo arquivo.
 */
export interface DadosProcedimento {
  // Cabecalho
  nomeOperadora: string;
  cnpjOperadora: string;
  registroANS: string;
  numeroDemonstrativo: string;
  dataEmissao: string;
  codigoPrestador: string;
  cnes: string;

  // Protocolo
  numeroProtocolo: string;
  numeroLote: string;
  dataProtocolo: string;
  situacaoProtocolo: string;

  // Guia
  numeroGuiaPrestador: string;
  numeroGuiaOperadora: string;
  senha: string;
  numeroCarteira: string;
  situacaoGuia: string;
  valorInformadoGuia: number;
  valorProcessadoGuia: number;
  valorLiberadoGuia: number;
  valorGlosaGuia: number;

  // Procedimento
  sequencialItem: number;
  dataRealizacao: string;
  codigoTabela: string;
  codigoProcedimento: string;
  descricaoProcedimento: string;
  grauParticipacao: string;
  valorInformado: number;
  qtdExecutada: number;
  valorProcessado: number;
  valorLiberado: number;
  valorGlosa: number;
  tipoGlosa: string;
}

// Helper para extrair valor de elemento XML (com ou sem prefixo ans:)
function getValue(obj: any, ...paths: string[]): string {
  for (const p of paths) {
    const keys = p.split('.');
    let current = obj;

    for (const key of keys) {
      if (!current) return '';
      current = current[key] ?? current[`ans:${key}`];
    }

    if (current !== undefined && current !== null) {
      if (Array.isArray(current)) {
        return String(current[0] ?? '');
      }
      return String(current);
    }
  }
  return '';
}

function getNumber(obj: any, ...paths: string[]): number {
  const val = getValue(obj, ...paths);
  const num = parseFloat(val.replace(',', '.'));
  return isNaN(num) ? 0 : num;
}

// Normaliza campo que pode vir como objeto unico ou array
function toArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

export class XmlExtractor {
  // Extrai dados de um unico arquivo XML
  async extractFromFile(filePath: string): Promise<DadosProcedimento[]> {
    const dados: DadosProcedimento[] = [];

    try {
      const xmlContent = readFileSync(filePath, 'latin1');
      const result = (await parseStringPromise(xmlContent, { explicitArray: false })) as any;

      const mensagem = result['ans:mensagemTISS'];
      if (!mensagem) {
        logger.warn(`Estrutura XML invalida: ${filePath}`);
        return dados;
      }

      const operadora = mensagem['ans:operadoraParaPrestador'];
      if (!operadora) return dados;

      const demonstrativos = operadora['ans:demonstrativosRetorno'];
      if (!demonstrativos) return dados;

      // Pode haver 1 ou N demonstrativoAnaliseConta
      const listaDemonstrativos = toArray(demonstrativos['ans:demonstrativoAnaliseConta']);

      for (const demonstrativo of listaDemonstrativos) {
        // Cabecalho
        const cabecalho = demonstrativo['ans:cabecalhoDemonstrativo'] || {};
        const dadosPrestador = demonstrativo['ans:dadosPrestador'] || {};
        const dadosContratado = dadosPrestador['ans:dadosContratado'] || {};

        const nomeOperadora = getValue(cabecalho, 'ans:nomeOperadora');
        const cnpjOperadora = getValue(cabecalho, 'ans:numeroCNPJ');
        const registroANS = getValue(cabecalho, 'ans:registroANS');
        const numeroDemonstrativo = getValue(cabecalho, 'ans:numeroDemonstrativo');
        const dataEmissao = getValue(cabecalho, 'ans:dataEmissao');
        const codigoPrestador = getValue(dadosContratado, 'ans:codigoPrestadorNaOperadora');
        const cnes = getValue(dadosPrestador, 'ans:CNES');

        // Dados da conta -> pode haver 1 ou N dadosProtocolo
        const dadosConta = demonstrativo['ans:dadosConta'];
        if (!dadosConta) continue;

        const listaProtocolos = toArray(dadosConta['ans:dadosProtocolo']);

        for (const dadosProtocolo of listaProtocolos) {
          const numeroProtocolo = getValue(dadosProtocolo, 'ans:numeroProtocolo');
          const numeroLote = getValue(dadosProtocolo, 'ans:numeroLotePrestador');
          const dataProtocolo = getValue(dadosProtocolo, 'ans:dataProtocolo');
          const situacaoProtocolo = getValue(dadosProtocolo, 'ans:situacaoProtocolo');

          const guias = toArray(dadosProtocolo['ans:relacaoGuias']);

          for (const guia of guias) {
            const numeroGuiaPrestador = getValue(guia, 'ans:numeroGuiaPrestador');
            const numeroGuiaOperadora = getValue(guia, 'ans:numeroGuiaOperadora');
            const senha = getValue(guia, 'ans:senha');
            const numeroCarteira = getValue(guia, 'ans:numeroCarteira');
            const situacaoGuia = getValue(guia, 'ans:situacaoGuia');
            const valorInformadoGuia = getNumber(guia, 'ans:valorInformadoGuia');
            const valorProcessadoGuia = getNumber(guia, 'ans:valorProcessadoGuia');
            const valorLiberadoGuia = getNumber(guia, 'ans:valorLiberadoGuia');
            const valorGlosaGuia = getNumber(guia, 'ans:valorGlosaGuia');

            const detalhes = toArray(guia['ans:detalhesGuia']);

            for (const detalhe of detalhes) {
              const procedimento = detalhe['ans:procedimento'] || {};

              // Glosas do procedimento (soma valores, junta tipos)
              const glosas = toArray(detalhe['ans:relacaoGlosa']);
              let valorGlosa = 0;
              const tiposGlosaArray: string[] = [];
              for (const glosa of glosas) {
                valorGlosa += getNumber(glosa, 'ans:valorGlosa');
                const tipo = getValue(glosa, 'ans:tipoGlosa');
                if (tipo && !tiposGlosaArray.includes(tipo)) {
                  tiposGlosaArray.push(tipo);
                }
              }

              dados.push({
                nomeOperadora,
                cnpjOperadora,
                registroANS,
                numeroDemonstrativo,
                dataEmissao,
                codigoPrestador,
                cnes,
                numeroProtocolo,
                numeroLote,
                dataProtocolo,
                situacaoProtocolo,
                numeroGuiaPrestador,
                numeroGuiaOperadora,
                senha,
                numeroCarteira,
                situacaoGuia,
                valorInformadoGuia,
                valorProcessadoGuia,
                valorLiberadoGuia,
                valorGlosaGuia,
                sequencialItem: parseInt(getValue(detalhe, 'ans:sequencialItem')) || 0,
                dataRealizacao: getValue(detalhe, 'ans:dataRealizacao'),
                codigoTabela: getValue(procedimento, 'ans:codigoTabela'),
                codigoProcedimento: getValue(procedimento, 'ans:codigoProcedimento'),
                descricaoProcedimento: getValue(procedimento, 'ans:descricaoProcedimento'),
                grauParticipacao: getValue(detalhe, 'ans:grauParticipacao'),
                valorInformado: getNumber(detalhe, 'ans:valorInformado'),
                qtdExecutada: parseInt(getValue(detalhe, 'ans:qtdExecutada')) || 0,
                valorProcessado: getNumber(detalhe, 'ans:valorProcessado'),
                valorLiberado: getNumber(detalhe, 'ans:valorLiberado'),
                valorGlosa,
                tipoGlosa: tiposGlosaArray.join(', '),
              });
            }
          }
        }
      }

      logger.debug(`Extraidos ${dados.length} procedimentos de ${path.basename(filePath)}`);
    } catch (error) {
      logger.error(`Erro ao extrair dados de ${filePath}: ${(error as Error).message}`);
    }

    return dados;
  }

  // Extrai dados de todos os XMLs em um diretorio
  async extractFromDirectory(dirPath: string): Promise<DadosProcedimento[]> {
    const allDados: DadosProcedimento[] = [];

    const files = readdirSync(dirPath).filter((f) => f.toLowerCase().endsWith('.xml'));
    logger.info(`Encontrados ${files.length} arquivos XML em ${dirPath}`);

    for (const file of files) {
      const filePath = path.join(dirPath, file);
      const dados = await this.extractFromFile(filePath);
      allDados.push(...dados);
    }

    logger.info(`Total de procedimentos extraidos: ${allDados.length}`);
    return allDados;
  }
}
