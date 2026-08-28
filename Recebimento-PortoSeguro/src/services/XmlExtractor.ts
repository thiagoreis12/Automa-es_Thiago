import { parseStringPromise } from 'xml2js';
import { readFileSync, readdirSync, existsSync } from 'fs';
import path from 'path';
import logger from '../utils/logger.js';

export interface DadosProcedimento {
  // Cabeçalho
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

// Helper para extrair valor de elemento XML
function getValue(obj: any, ...paths: string[]): string {
  for (const p of paths) {
    const keys = p.split('.');
    let current = obj;

    for (const key of keys) {
      if (!current) return '';
      current = current[key] || current[`ans:${key}`];
    }

    if (current !== undefined && current !== null) {
      if (Array.isArray(current)) {
        return String(current[0] || '');
      }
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

export class XmlExtractor {
  // Extrai dados de um único arquivo XML
  async extractFromFile(filePath: string): Promise<DadosProcedimento[]> {
    const dados: DadosProcedimento[] = [];

    try {
      const xmlContent = readFileSync(filePath, 'latin1');
      const result = await parseStringPromise(xmlContent, { explicitArray: false }) as any;

      const mensagem = result['ans:mensagemTISS'];
      if (!mensagem) {
        logger.warn(`Estrutura XML invalida: ${filePath}`);
        return dados;
      }

      const operadora = mensagem['ans:operadoraParaPrestador'];
      if (!operadora) return dados;

      const demonstrativos = operadora['ans:demonstrativosRetorno'];
      if (!demonstrativos) return dados;

      const demonstrativo = demonstrativos['ans:demonstrativoAnaliseConta'];
      if (!demonstrativo) return dados;

      // Cabeçalho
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

      // Dados da conta
      const dadosConta = demonstrativo['ans:dadosConta'];
      if (!dadosConta) return dados;

      const dadosProtocolo = dadosConta['ans:dadosProtocolo'];
      if (!dadosProtocolo) return dados;

      const numeroProtocolo = getValue(dadosProtocolo, 'ans:numeroProtocolo');
      const numeroLote = getValue(dadosProtocolo, 'ans:numeroLotePrestador');
      const dataProtocolo = getValue(dadosProtocolo, 'ans:dataProtocolo');
      const situacaoProtocolo = getValue(dadosProtocolo, 'ans:situacaoProtocolo');

      // Guias
      let guias = dadosProtocolo['ans:relacaoGuias'];
      if (!guias) return dados;

      // Normaliza para array
      if (!Array.isArray(guias)) {
        guias = [guias];
      }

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

        // Detalhes (procedimentos)
        let detalhes = guia['ans:detalhesGuia'];
        if (!detalhes) continue;

        // Normaliza para array
        if (!Array.isArray(detalhes)) {
          detalhes = [detalhes];
        }

        for (const detalhe of detalhes) {
          const procedimento = detalhe['ans:procedimento'] || {};

          // Extrai glosas do procedimento
          let glosas = detalhe['ans:relacaoGlosa'];
          let valorGlosa = 0;
          const tiposGlosaArray: string[] = [];

          if (glosas) {
            if (!Array.isArray(glosas)) {
              glosas = [glosas];
            }
            for (const glosa of glosas) {
              valorGlosa += getNumber(glosa, 'ans:valorGlosa');
              const tipo = getValue(glosa, 'ans:tipoGlosa');
              if (tipo && !tiposGlosaArray.includes(tipo)) {
                tiposGlosaArray.push(tipo);
              }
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

      logger.debug(`Extraidos ${dados.length} procedimentos de ${path.basename(filePath)}`);
    } catch (error) {
      logger.error(`Erro ao extrair dados de ${filePath}: ${(error as Error).message}`);
    }

    return dados;
  }

  // Extrai dados de todos os XMLs em um diretório
  async extractFromDirectory(dirPath: string): Promise<DadosProcedimento[]> {
    const allDados: DadosProcedimento[] = [];

    if (!existsSync(dirPath)) {
      logger.warn(`Diretorio de XMLs nao encontrado: ${dirPath}`);
      return allDados;
    }

    const files = readdirSync(dirPath).filter(f => f.endsWith('.xml'));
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
