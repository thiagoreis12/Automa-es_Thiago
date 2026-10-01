/**
 * Servico de download do XML do Demonstrativo de Pagamento (DP).
 *
 * Estrutura do portal (mapeada ao vivo 2026-07-14):
 *   - O periodo e dividido por COMPETENCIA (MM/YYYY) e QUINZENA (1 e 2).
 *   - Para cada competencia+quinzena ha 1+ OPERADORAS (ex.: 005711, 421715).
 *   - Cada operadora tem um DEMONSTRATIVO; o numero (numDemonstrativo) e gerado
 *     na hora ao "Gerar" e so vale na mesma sessao.
 *
 * Fluxo:
 *   1. listarOperadoras.do (busca por competencia+quinzena) -> operadoras
 *   2. obterDP.do (seleciona 1 operadora) -> HTML com <form obterDPXML> por demonstrativo
 *   3. obterDPXML.do (POST com os campos do form) -> .zip -> extrai o .xml
 */

import { join } from 'path';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import AdmZip from 'adm-zip';
import { ApiClient } from './ApiClient.js';
import { sanitizeSegment } from './XmlDownloadService.js';
import { config } from '../config';
import { logger, logSection, logSuccess } from '@utils/logger';
import { getCompetenciasRange, getQuinzenas, formatCompetenciaDisplay } from '@config/competencias';
import type { Competencia, Quinzena } from '@config/competencias';

const EP_LISTAR = '/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/listarOperadoras.do';
const EP_OBTER = '/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/obterDP.do';
const EP_XML = '/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/obterDPXML.do';
const TIPO_XML = '40200'; // TISS 4.02.00 sem pontos (formato do DP)

export interface DemonstrativoXmlResult {
  competencia: string;
  quinzena: string;
  operadora: string;
  numDemonstrativo: string;
  arquivos: string[];
  erro?: string;
}

/**
 * Extrai os campos (name=value) de cada <form ... obterDPXML.do ...> do HTML do obterDP.do.
 * Funcao pura — testavel isoladamente.
 */
export function parseFormsObterDPXML(html: string): Array<Record<string, string>> {
  const forms: Array<Record<string, string>> = [];
  const formRegex = /<form[^>]*action="[^"]*obterDPXML\.do[^"]*"[^>]*>([\s\S]*?)<\/form>/gi;
  let fm: RegExpExecArray | null;
  while ((fm = formRegex.exec(html)) !== null) {
    const body = fm[1];
    const campos: Record<string, string> = {};
    const inputRegex = /<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"[^>]*>/gi;
    let im: RegExpExecArray | null;
    while ((im = inputRegex.exec(body)) !== null) {
      campos[im[1]] = im[2];
    }
    if (campos.numDemonstrativo) {
      forms.push(campos);
    }
  }
  return forms;
}

/**
 * Verifica se o buffer e um arquivo ZIP (assinatura "PK").
 */
function isZip(buffer: Buffer): boolean {
  return buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
}

export class DemonstrativoXmlService {
  private readonly apiClient: ApiClient;
  private readonly outputBaseDir: string;

  private readonly flatOutput: boolean;

  constructor(
    apiClient: ApiClient,
    outputBaseDir: string = config.outputDirs.pagamento,
    flatOutput: boolean = config.outputDirs.flat
  ) {
    this.apiClient = apiClient;
    this.outputBaseDir = outputBaseDir;
    this.flatOutput = flatOutput;
  }

  /**
   * Busca as operadoras disponiveis para uma competencia+quinzena.
   */
  async buscarOperadoras(
    cdReferencia: string,
    cnpjCpf: string,
    competencia: string,
    quinzena: Quinzena
  ): Promise<string[]> {
    const r = await this.apiClient.post(EP_LISTAR, {
      cdReferencia,
      dataPagamento: '',
      radio: '0',
      dataCompetenciaPagamento: competencia,
      cdQuinzena: quinzena,
      cnpjCpf,
      sadt: '',
      tipoDemo: 'DP',
    });
    if (r.status !== 200) {
      logger.warn(`listarOperadoras ${competencia} Q${quinzena}: HTTP ${r.status}`);
      return [];
    }
    return [...new Set([...r.html.matchAll(/name="resumoCiaVosSelecionadas"\s+value="(\d+)"/g)].map((m) => m[1]))];
  }

  /**
   * Gera o demonstrativo (obterDP.do) selecionando UMA operadora e retorna os
   * formularios de download (obterDPXML) encontrados.
   */
  async gerarDemonstrativo(
    cdReferencia: string,
    cnpjCpf: string,
    competencia: string,
    quinzena: Quinzena,
    operadora: string,
    todasOperadoras: string[]
  ): Promise<Array<Record<string, string>>> {
    const r = await this.apiClient.post(EP_OBTER, {
      resumoCiaVosSelecionadas: operadora,
      __checkbox_resumoCiaVosSelecionadas: todasOperadoras,
      cdReferencia,
      cdQuinzena: quinzena,
      cnpjCpf,
      tipoDemo: 'DP',
      dataPagamento: '',
      dataCompetenciaPagamento: competencia,
    });
    if (r.status !== 200) {
      logger.warn(`obterDP ${competencia} Q${quinzena} op${operadora}: HTTP ${r.status}`);
      return [];
    }
    return parseFormsObterDPXML(r.html);
  }

  /**
   * Baixa o XML de um demonstrativo a partir dos campos do form obterDPXML.
   */
  async baixarXml(campos: Record<string, string>, competencia: string): Promise<Buffer | null> {
    const resp = await this.apiClient.downloadBufferPost(EP_XML, {
      justificativa: '',
      tipoXML: TIPO_XML,
      dataCompetenciaPagamento: competencia,
      dataPagamento: '',
      tipoDemo: campos.tipoDemo || 'DP',
      cdReferencia: campos.cdReferencia,
      codProtocolo: campos.codProtocolo || '0',
      seqProtocolo: campos.seqProtocolo || '0',
      numDemonstrativo: campos.numDemonstrativo,
      cdQuinzena: campos.cdQuinzena,
    });

    if (resp.status !== 200 || !isZip(resp.buffer)) {
      logger.warn(
        `obterDPXML numDemonstrativo ${campos.numDemonstrativo}: HTTP ${resp.status}, ` +
          `content-type ${resp.contentType} (nao e ZIP)`
      );
      return null;
    }
    return resp.buffer;
  }

  /**
   * Extrai os .xml de um zip para o diretorio destino.
   */
  private extrairXml(zipBuffer: Buffer, prefixo: string, destDir: string): string[] {
    const zip = new AdmZip(zipBuffer);
    const entries = zip.getEntries().filter((e) => !e.isDirectory);
    const xmlEntries = entries.filter((e) => e.entryName.toLowerCase().endsWith('.xml'));
    const alvo = xmlEntries.length > 0 ? xmlEntries : entries;
    const salvos: string[] = [];

    alvo.forEach((entry, idx) => {
      const base = sanitizeSegment(entry.entryName.split('/').pop() || `arquivo_${idx}.xml`);
      const nome = alvo.length === 1 ? `${prefixo}.xml` : `${prefixo}_${base}`;
      const filepath = join(destDir, nome);
      writeFileSync(filepath, entry.getData());
      salvos.push(filepath);
    });

    return salvos;
  }

  /**
   * Baixa TODOS os demonstrativos do range de competencias configurado
   * (getCompetenciasRange), iterando quinzenas (1 e 2) e operadoras.
   */
  async baixarTudo(cdReferencia: string, cnpjCpf: string, empresa: string): Promise<DemonstrativoXmlResult[]> {
    const competencias = getCompetenciasRange();
    const quinzenas = getQuinzenas();
    logSection(`Download XML Demonstrativo — cdRef ${cdReferencia} (${competencias.length} competencia(s) x ${quinzenas.length} quinzenas)`);

    // Subpasta por empresa: downloads/XML-Demonstrativo/{empresa}/, onde
    // {empresa} e o NOME legivel da empresa (sanitizado), isolando os XMLs de
    // cada CNPJ.
    const destDir = this.flatOutput
      ? this.outputBaseDir
      : join(this.outputBaseDir, sanitizeSegment(empresa));
    if (!existsSync(destDir)) {
      mkdirSync(destDir, { recursive: true });
    }

    const resultados: DemonstrativoXmlResult[] = [];
    // Fail-fast: se esse cdReferencia vier vazio nas primeiras N consultas
    // seguidas, muito provavelmente o codigo inteiro nao tem demonstrativo de
    // pagamento (mesmo padrao ja visto: alguns cdReferencia de uma empresa sao
    // so de analise de conta) — corta o resto do range pra nao gastar minutos
    // varrendo vazio mes a mes.
    const LIMITE_VAZIOS_SEGUIDOS = 6; // 3 meses x 2 quinzenas
    let vaziosSeguidos = 0;

    competenciasLoop:
    for (const competencia of competencias) {
      for (const quinzena of quinzenas) {
        const operadoras = await this.buscarOperadoras(cdReferencia, cnpjCpf, competencia.formatted, quinzena);
        if (operadoras.length === 0) {
          logger.debug(`${formatCompetenciaDisplay(competencia)} Q${quinzena}: sem operadoras (cdRef ${cdReferencia})`);
          vaziosSeguidos++;
          if (vaziosSeguidos >= LIMITE_VAZIOS_SEGUIDOS) {
            logger.warn(
              `cdReferencia ${cdReferencia}: ${LIMITE_VAZIOS_SEGUIDOS} consultas seguidas vazias — ` +
                `pulando o restante do periodo (provavel codigo sem demonstrativo de pagamento).`
            );
            break competenciasLoop;
          }
          continue;
        }
        vaziosSeguidos = 0;
        logger.info(`${formatCompetenciaDisplay(competencia)} Q${quinzena}: operadoras ${operadoras.join(', ')}`);

        for (const op of operadoras) {
          const forms = await this.gerarDemonstrativo(cdReferencia, cnpjCpf, competencia.formatted, quinzena, op, operadoras);

          for (let i = 0; i < forms.length; i++) {
            const campos = forms[i];
            const buffer = await this.baixarXml(campos, competencia.formatted);
            const prefixo = `ref${cdReferencia}_${sanitizeSegment(competencia.formatted)}_q${quinzena}_op${op}${forms.length > 1 ? `_${i + 1}` : ''}`;

            if (!buffer) {
              resultados.push({
                competencia: competencia.formatted,
                quinzena,
                operadora: op,
                numDemonstrativo: campos.numDemonstrativo,
                arquivos: [],
                erro: 'download falhou',
              });
              continue;
            }

            const arquivos = this.extrairXml(buffer, prefixo, destDir);
            logger.info(`  ${competencia.formatted} Q${quinzena} op${op} (demo ${campos.numDemonstrativo}): ${arquivos.length} XML`);
            resultados.push({
              competencia: competencia.formatted,
              quinzena,
              operadora: op,
              numDemonstrativo: campos.numDemonstrativo,
              arquivos,
            });
          }
          await this.sleep(parseInt(process.env.DP_REQUEST_DELAY_MS || '1500', 10));
        }
      }
    }

    const totalXml = resultados.reduce((acc, r) => acc + r.arquivos.length, 0);
    const comErro = resultados.filter((r) => r.erro).length;
    logSuccess(`Demonstrativos: ${totalXml} XML de ${resultados.length} demonstrativo(s) (${comErro} com erro)`);
    return resultados;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
