/**
 * Servico de download do XML TISS dos protocolos do portal Bradesco.
 *
 * Substitui a raspagem de HTML: para cada protocolo listado, monta a URL do
 * endpoint `obterCMXML.do`, baixa o .zip retornado (Content-Type application/zip),
 * extrai o(s) XML de dentro e salva em `downloads/XML/{empresa}/`, onde
 * {empresa} e o NOME legivel da empresa (sanitizado), isolando os XMLs de
 * cada CNPJ.
 *
 * Endpoint mapeado ao vivo (2026-07-14):
 *   GET /PCBS-DemonstrativosTiss/obterCMXML.do
 *       ?cdReferencia=&codProtocolo=&seqProtocolo=&versao=&dataProtocolo=
 *       &cdOperadora=&numeroControle=&site=Referenciado&tipoXML=<versao>
 *   -> application/zip (attachment; filename=demonstrativoEmpresas.zip)
 */

import { join } from 'path';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import AdmZip from 'adm-zip';
import { ApiClient } from './ApiClient.js';
import type { ProtocoloApiItem } from './ProtocoloApiService.js';
import { config } from '../config';
import { logger, logSection, logSuccess } from '@utils/logger';

const XML_ENDPOINT = '/PCBS-DemonstrativosTiss/obterCMXML.do';
const SITE = 'Referenciado';

export interface XmlDownloadResult {
  protocolo: string;
  arquivos: string[];
  erro?: string;
}

/**
 * Remove caracteres invalidos para nome de arquivo/pasta.
 */
export function sanitizeSegment(value: string): string {
  return value.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'sem_nome';
}

/**
 * Verifica se o buffer e um arquivo ZIP (assinatura "PK").
 */
function isZip(buffer: Buffer): boolean {
  return buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
}

export class XmlDownloadService {
  private readonly apiClient: ApiClient;
  private readonly numeroControle: string;
  private readonly outputBaseDir: string;

  private readonly flatOutput: boolean;

  constructor(
    apiClient: ApiClient,
    numeroControle: string,
    outputBaseDir: string = config.outputDirs.conta,
    flatOutput: boolean = config.outputDirs.flat
  ) {
    this.apiClient = apiClient;
    this.numeroControle = numeroControle;
    this.outputBaseDir = outputBaseDir;
    this.flatOutput = flatOutput;
  }

  /**
   * Monta a URL de download do XML para um protocolo.
   * Funcao determinista — testavel isoladamente.
   */
  buildXmlUrl(protocolo: ProtocoloApiItem): string {
    const params = new URLSearchParams({
      cdReferencia: protocolo.cdReferencia.replace(/^0+/, ''),
      codProtocolo: protocolo.codProtocolo,
      seqProtocolo: protocolo.seqProtocolo,
      versao: protocolo.versao,
      // O portal usa data com pontos (09.06.2026); a listagem guarda com barras.
      dataProtocolo: protocolo.dataProtocolo.replace(/\//g, '.'),
      cdOperadora: protocolo.cdOperadora,
      numeroControle: this.numeroControle,
      site: SITE,
      tipoXML: protocolo.versao,
    });
    return `${XML_ENDPOINT}?${params.toString()}`;
  }

  /**
   * Baixa e extrai o XML de um unico protocolo.
   * @returns caminhos dos arquivos XML gravados
   */
  async baixarProtocolo(protocolo: ProtocoloApiItem, empresa: string): Promise<XmlDownloadResult> {
    const url = this.buildXmlUrl(protocolo);

    let resp;
    try {
      resp = await this.apiClient.downloadBuffer(url);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.warn(`Falha ao baixar XML do protocolo ${protocolo.protocolo}: ${msg}`);
      return { protocolo: protocolo.codProtocolo, arquivos: [], erro: msg };
    }

    if (resp.status !== 200) {
      logger.warn(`XML do protocolo ${protocolo.protocolo}: HTTP ${resp.status}`);
      return { protocolo: protocolo.codProtocolo, arquivos: [], erro: `HTTP ${resp.status}` };
    }

    if (!isZip(resp.buffer)) {
      // Sessao expirada ou resposta inesperada (HTML de erro em vez de zip)
      logger.warn(
        `Protocolo ${protocolo.protocolo}: resposta nao e um ZIP (content-type: ${resp.contentType}). Pulando.`
      );
      return { protocolo: protocolo.codProtocolo, arquivos: [], erro: 'resposta nao e ZIP' };
    }

    const destDir = this.flatOutput
      ? this.outputBaseDir
      : join(this.outputBaseDir, sanitizeSegment(empresa));
    if (!existsSync(destDir)) {
      mkdirSync(destDir, { recursive: true });
    }

    const arquivos = this.extrairXml(resp.buffer, protocolo.codProtocolo, destDir);
    logger.info(`Protocolo ${protocolo.protocolo}: ${arquivos.length} XML extraido(s)`);
    return { protocolo: protocolo.codProtocolo, arquivos };
  }

  /**
   * Extrai os arquivos .xml de um buffer ZIP para o diretorio destino.
   * Nome do arquivo carrega o numero do protocolo (evita colisao entre protocolos).
   */
  private extrairXml(zipBuffer: Buffer, codProtocolo: string, destDir: string): string[] {
    const zip = new AdmZip(zipBuffer);
    const entries = zip.getEntries().filter((e) => !e.isDirectory);
    const xmlEntries = entries.filter((e) => e.entryName.toLowerCase().endsWith('.xml'));

    // Se nao houver .xml explicito, grava todas as entradas (fallback defensivo)
    const alvo = xmlEntries.length > 0 ? xmlEntries : entries;
    const salvos: string[] = [];
    const prefixo = sanitizeSegment(codProtocolo);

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
   * Baixa e extrai o XML de uma lista de protocolos.
   */
  async baixarLista(protocolos: ProtocoloApiItem[], empresa: string): Promise<XmlDownloadResult[]> {
    logSection(`Download de XML — ${protocolos.length} protocolo(s)`);
    const resultados: XmlDownloadResult[] = [];

    for (let i = 0; i < protocolos.length; i++) {
      const p = protocolos[i];
      logger.info(`[${i + 1}/${protocolos.length}] Protocolo ${p.protocolo}...`);
      resultados.push(await this.baixarProtocolo(p, empresa));
      await this.sleep(1000);
    }

    const totalArquivos = resultados.reduce((acc, r) => acc + r.arquivos.length, 0);
    const comErro = resultados.filter((r) => r.erro).length;
    logSuccess(`Download concluido: ${totalArquivos} XML de ${protocolos.length} protocolos (${comErro} com erro)`);
    return resultados;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
