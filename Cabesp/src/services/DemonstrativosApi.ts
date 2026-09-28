import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { config, pastaDemonstrativo, PASTAS } from '../config/index.js';
import type { TipoDemonstrativo } from '../pages/DemonstrativosPage.js';
import {
  extrairLinksDownloadXml,
  extrairProtocoloDoHref,
  extrairTokenAntiForgery,
} from '../utils/parseDemonstrativosHtml.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';
import { isForceRedownload } from '../config/index.js';

const TIPO_PASTA: Record<TipoDemonstrativo, keyof typeof PASTAS> = {
  DAnContaMedica: 'analiseConta',
  DPagamento: 'pagamento',
};

const TIPO_PREFIXO: Record<TipoDemonstrativo, string> = {
  DAnContaMedica: 'analise_conta',
  DPagamento: 'pagamento',
};

function looksLikeXml(buffer: Buffer): boolean {
  const head = buffer.slice(0, 200).toString('utf-8').trim();
  return head.startsWith('<?xml') || head.includes('<ans:mensagemTISS') || head.includes('<mensagemTISS');
}

/**
 * Pesquisa e download via POST /RecursoDeGlosa/Demonstrativos + GET nos hrefs de XML.
 * Os links ja vem no HTML da resposta (dropdown "Download Xml") — sem datepicker, expandir linhas ou popup.
 */
export class DemonstrativosApi {
  private readonly endpoint: string;

  constructor(private readonly page: Page) {
    this.endpoint = `${config.prestadoresUrl}/RecursoDeGlosa/Demonstrativos`;
  }

  private async obterToken(): Promise<string> {
    const resp = await this.page.context().request.get(this.endpoint, {
      headers: { referer: `${config.prestadoresUrl}/RecursoDeGlosa` },
    });
    const html = await resp.text();
    const token = extrairTokenAntiForgery(html);
    if (!token) {
      throw new Error('Token __RequestVerificationToken nao encontrado na pagina de Demonstrativos');
    }
    return token;
  }

  /** POST de pesquisa — retorna HTML com tabela e hrefs de Download Xml. */
  async pesquisarHtml(tipo: TipoDemonstrativo, inicio: string, fim: string): Promise<string> {
    const token = await this.obterToken();
    logger.info(`POST Demonstrativos (${tipo}) ${inicio} -> ${fim}`);

    const resp = await this.page.context().request.post(this.endpoint, {
      form: {
        DataInicial: inicio,
        DataFinal: fim,
        Tipo: tipo,
        NumeroProtocolo: '',
        NumeroGuiaPrestador: '',
        __RequestVerificationToken: token,
      },
      headers: { referer: this.endpoint },
    });

    if (!resp.ok()) {
      throw new Error(`POST Demonstrativos falhou: HTTP ${resp.status()}`);
    }

    return resp.text();
  }

  private async baixarHref(href: string, tipo: TipoDemonstrativo): Promise<string | null> {
    const pasta = pastaDemonstrativo(PASTAS[TIPO_PASTA[tipo]]);
    fs.mkdirSync(pasta, { recursive: true });
    const prefixo = TIPO_PREFIXO[tipo];
    const protocolo = extrairProtocoloDoHref(href);
    const filePath = path.join(pasta, `${prefixo}_${protocolo}.xml`);

    if (!isForceRedownload() && fs.existsSync(filePath) && fs.statSync(filePath).size > 50) {
      logger.info(`Ja existe, pulando: ${filePath}`);
      return filePath;
    }

    const absUrl = new URL(href, this.endpoint).href;
    const resp = await this.page.context().request.get(absUrl, { timeout: 120000 });
    if (!resp.ok()) {
      logger.warn(`Download falhou (HTTP ${resp.status()}): ${absUrl}`);
      return null;
    }

    const body = Buffer.from(await resp.body());
    if (body.length < 20 || !looksLikeXml(body)) {
      logger.warn(`Conteudo invalido para protocolo ${protocolo} (${body.length} bytes)`);
      return null;
    }

    fs.writeFileSync(filePath, body);
    logger.info(`XML salvo (via href da resposta): ${filePath} (${body.length} bytes)`);
    return filePath;
  }

  /** Parseia hrefs do HTML e baixa cada XML via request.get (mesma sessao/cookies). */
  async baixarXmlsDoHtml(html: string, tipo: TipoDemonstrativo): Promise<string[]> {
    const hrefs = extrairLinksDownloadXml(html);
    logger.info(`Links Download Xml na resposta: ${hrefs.length}`);

    const salvos: string[] = [];
    for (const href of hrefs) {
      logger.info(`Href: ${href}`);
      const saved = await this.baixarHref(href, tipo);
      if (saved) salvos.push(saved);
      await sleep(200);
    }
    return salvos;
  }

  async processJanela(tipo: TipoDemonstrativo, inicio: string, fim: string): Promise<string[]> {
    const html = await this.pesquisarHtml(tipo, inicio, fim);
    return this.baixarXmlsDoHtml(html, tipo);
  }
}
