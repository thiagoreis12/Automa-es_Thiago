import { HttpClient } from './HttpClient.js';
import { parseAnalise, type LinhaAnalise } from './HtmlParser.js';
import { logger } from '../utils/logger.js';
import type { Acesso } from '../config/companies.js';
import type { Competencia } from '../config/periodos.js';

const ACAO_ANALISE = '/pls_montarTelaDemonstrativoAnalise.action?ieGeraLogAcesso=S';

export class KliniClient {
  constructor(private readonly acesso: Acesso, private readonly http: HttpClient = new HttpClient()) {}

  semear(cookies: Record<string, string>): void { this.http.setCookiesFromPairs(cookies); }

  async listarAnalise(c: Competencia, ieStatus = ''): Promise<LinhaAnalise[]> {
    const fields: Record<string, string> = { dtInicio: c.deData, dtFinal: c.ateData, IE_ITENS_MANUAIS: 'T' };
    if (ieStatus) fields.ieStatus = ieStatus; // omite quando vazio (o portal devolve a tela default se vier ieStatus=)
    const resp = await this.http.postAction(ACAO_ANALISE, fields);
    const linhas = parseAnalise(resp.html);
    logger.info(`  Analise: ${linhas.length} linha(s) em ${c.deData}..${c.ateData}`);
    return linhas;
  }

  /** Baixa o ZIP de `url` (GET minimo). Retorna o buffer se for ZIP (assinatura PK), senao null. */
  async baixarZip(url: string): Promise<Buffer | null> {
    const r = await this.http.getActionBuffer(url);
    if (r.status === 200 && r.buffer.length > 4 && r.buffer.slice(0, 2).toString('latin1') === 'PK') return r.buffer;
    return null;
  }

  /** Baixa o PDF de `url` (GET minimo). Retorna o buffer se for PDF (%PDF), senao null. */
  async baixarPdf(url: string): Promise<Buffer | null> {
    const r = await this.http.getActionBuffer(url);
    if (r.status === 200 && r.buffer.length > 4 && r.buffer.slice(0, 4).toString('latin1') === '%PDF') return r.buffer;
    return null;
  }
}
