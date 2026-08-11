import { writeFileSync, mkdirSync, existsSync } from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { HttpClient } from './HttpClient.js';
import { parseForm, parseCsrfToken, parseCongeneres, parsePagamentos } from './HtmlParser.js';
import type { CongenereOpt, Pagamento } from './HtmlParser.js';
import { LeveSession } from '../browser/LeveSession.js';
import { logger } from '../utils/logger.js';
import { sanitizeForFilename } from '../utils/sanitize.js';
import type { Acesso } from '../config/companies.js';

const DEMONSTRATIVOS = '/prestador/demonstrativos.php';
const TIPO_PESQUISA_PAGAMENTO = 'V'; // Data do pagamento

// Endpoints de download (confirmados ao vivo 2026-07-18 — ver docs/PORTAL-LEVE.md).
const PGTO_XML = '/prestador/demonstrativoPgtoXmlTiss.php';
const ANALISE_XML = '/prestador/demonstrativoXmlTiss.php';

// Campos do form2 (ordem/nomes confirmados ao vivo). O download de pagamento
// submete o form2 inteiro; so `ppre` e `SubForm` variam, o resto vai vazio.
const FORM2_VAZIOS = [
  'matmed', 'ordenacao', 'cc', 'ca', 'pres2', 'venc', 'lo', 'lp', 'px', 'nf',
  'te', 'idLote', 'idLote2', 'enviar', 'idPagamento', 'opcaoImpressao', 'listar-auto',
];

/** Status do processamento assincrono da Analise de Contas (poll). */
const ANALISE_FINALIZADO = 'F';
const ANALISE_ERRO = 'E';
// 'I' = em processamento, 'A' = enfileirado -> continuar o poll.

export interface AnalisePollOpts {
  intervaloMs?: number;
  maxTentativas?: number;
}

export class LeveClient {
  private _idSessao = '';
  private _csrf = '';

  constructor(
    private readonly acesso: Acesso,
    private readonly http: HttpClient = new HttpClient()
  ) {}

  get idSessao(): string {
    if (!this._idSessao) throw new Error('Sessao ausente — chame login() primeiro');
    return this._idSessao;
  }
  get csrf(): string {
    return this._csrf;
  }

  /** Extrai o idSessao (hex) de uma URL do portal. null se ausente. */
  static extrairIdSessao(url: string): string | null {
    const m = url.match(/[?&]idSessao=([a-f0-9]+)/i);
    return m ? m[1] : null;
  }

  /**
   * Login via BROWSER (obrigatorio): o portal usa AES (crypto.subtle) + base64 +
   * reCAPTCHA no login (nao replicavel em HTTP puro). O Playwright preenche as
   * credenciais do acesso, a propria pagina gera o token, e capturamos
   * idSessao + cookies. Dai em diante os dados sao HTTP puro. Ver docs/PORTAL-LEVE.md.
   */
  async login(): Promise<void> {
    const sess = new LeveSession(this.acesso);
    try {
      const { idSessao, cookies, csrf } = await sess.obterSessao();
      this.semear(idSessao, cookies, csrf);
      logger.info(`Login OK (browser): ${this.acesso.name} (${this.acesso.id})`);
    } finally {
      await sess.fechar();
    }
  }

  /** Semeia a sessao (idSessao + cookies + csrf) — usado pelo login browser e por testes. */
  semear(idSessao: string, cookies: Record<string, string>, csrf?: string): void {
    this._idSessao = idSessao;
    this.http.setCookiesFromPairs(cookies);
    if (csrf) this._csrf = csrf;
  }

  /** Abre demonstrativos.php e le as congeneres do <select>. */
  async listarCongeneres(): Promise<CongenereOpt[]> {
    const url = `${DEMONSTRATIVOS}?idSessao=${this.idSessao}`;
    const resp = await this.http.get(url);
    if (!this._csrf) this._csrf = parseCsrfToken(resp.html) || '';
    return parseCongeneres(resp.html);
  }

  /** POST demonstrativos.php (form1) com tipoPesquisa=V (data do pagamento) + periodo + congenere. */
  async listarPagamentos(congenereValue: string, dtInicial: string, dtFinal: string): Promise<Pagamento[]> {
    const url = `${DEMONSTRATIVOS}?idSessao=${this.idSessao}`;

    // GET p/ obter o csrf/estado atual do form1
    const pagina = await this.http.get(url);
    const form = parseForm(pagina.html, 'form1');
    const csrf = parseCsrfToken(pagina.html) || this._csrf || (form?.fields.csrf_token ?? '');

    const fields: Record<string, string> = {
      ...(form?.fields ?? {}),
      csrf_token: csrf,
      SubForm: 'S',
      tipoPesquisa: TIPO_PESQUISA_PAGAMENTO,
      data_ini: dtInicial,
      data_fim: dtFinal,
      congenere: congenereValue,
      enviar: 'Listar', // valor do botao submit (name=enviar value=Listar); 'enviar=1' retorna vazio
    };
    const resp = await this.http.postForm(url, fields);
    const pags = parsePagamentos(resp.html);
    logger.info(`  Congenere ${congenereValue}: ${pags.length} pagamento(s) em ${dtInicial}..${dtFinal}`);
    return pags;
  }

  // ---------------------------------------------------------------------------
  // Downloads (ambos entregam ZIP; extraimos o XML TISS de dentro)
  // ---------------------------------------------------------------------------

  /**
   * Extrai TODOS os .xml de um buffer que pode ser ZIP ou XML cru. A analise vem com
   * VARIOS XML (1 por lote/conta) — nao pegar so o primeiro. Preserva os nomes originais
   * das entradas do ZIP.
   */
  static extrairTodosXml(buffer: Buffer): { nome: string; data: Buffer }[] {
    if (!buffer || buffer.length === 0) return [];
    try {
      const zip = new AdmZip(buffer);
      const entries = zip
        .getEntries()
        .filter((e) => !e.isDirectory && e.entryName.toLowerCase().endsWith('.xml'));
      if (entries.length > 0) {
        return entries
          .map((e) => ({ nome: path.basename(e.entryName), data: e.getData() }))
          .filter((x) => x.data && x.data.length > 0);
      }
    } catch {
      /* nao e zip — tenta XML cru abaixo */
    }
    const head = buffer.slice(0, 64).toString('latin1').trimStart().toLowerCase();
    if (head.startsWith('<?xml') || head.startsWith('<ans:') || head.startsWith('<mensagem')) {
      return [{ nome: '', data: buffer }]; // XML cru; o chamador fornece o nome
    }
    return [];
  }

  /**
   * Grava os XML DIRETO em destDir/subdir/ (pasta unica por tipo, sem subpasta por
   * pagamento — pedido do usuario pra ficar tudo junto e facil de copiar).
   *
   * A analise pode repetir nome de arquivo entre pagamentos diferentes (nomes vem do
   * ZIP original do portal, que nao garante unicidade global) — por isso, quando
   * `prefixarComPpre` e true, TODO nome de analise leva o `ppre` como prefixo, sempre
   * (deterministico, sem precisar checar o que ja existe no disco). O pagamento nao
   * precisa disso: o fallbackNome ja embute o `ppre` e o portal so devolve XML cru
   * (sem nome proprio) nesse caso, entao o nome final ja e unico por natureza.
   */
  private gravarXmls(
    destDir: string,
    subdir: string,
    ppre: string,
    fallbackNome: string,
    xmls: { nome: string; data: Buffer }[],
    prefixarComPpre: boolean
  ): number {
    if (xmls.length === 0) return 0;
    const dir = path.join(destDir, subdir);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    let n = 0;
    for (const x of xmls) {
      let nome = sanitizeForFilename(x.nome || fallbackNome);
      if (!/\.xml$/i.test(nome)) nome += '.xml';
      if (prefixarComPpre) nome = `${sanitizeForFilename(ppre)}_${nome}`;
      writeFileSync(path.join(dir, nome), x.data);
      n++;
    }
    return n;
  }

  /**
   * Demonstrativo de PAGAMENTO — sincrono, 3 passos:
   *  1) POST demonstrativoPgtoXmlTiss.php (form2: ppre=<id>, SubForm=S, csrf) ->
   *     resposta HTML com <script>window.location='/temp/....zip?...'</script>.
   *  2) GET dessa URL -> ZIP.
   *  3) extrai TODOS os XML -> destDir/Demonstrativo de Pagamento/ (nomes originais). Retorna a quantidade.
   */
  async baixarPagamentoXml(idPagamento: string, destDir: string): Promise<number> {
    const fields: Record<string, string> = { csrf_token: this.csrf, SubForm: 'S', ppre: idPagamento };
    for (const k of FORM2_VAZIOS) fields[k] = '';

    const resp = await this.http.postForm(`${PGTO_XML}?idSessao=${this.idSessao}`, fields);
    const loc = resp.html.match(/location(?:\.href)?\s*=\s*["']([^"']+)["']/i);
    if (!loc) {
      logger.warn(`  pagamento/${idPagamento}: resposta sem redirect p/ o ZIP (HTTP ${resp.status})`);
      return 0;
    }
    const zip = await this.http.getBuffer(loc[1]);
    if (zip.status !== 200 || zip.buffer.length === 0) {
      logger.warn(`  pagamento/${idPagamento}: download do ZIP falhou (HTTP ${zip.status})`);
      return 0;
    }
    const xmls = LeveClient.extrairTodosXml(zip.buffer);
    if (xmls.length === 0) {
      logger.warn(`  pagamento/${idPagamento}: ZIP sem XML dentro`);
      return 0;
    }
    return this.gravarXmls(
      destDir,
      'Demonstrativo de Pagamento',
      idPagamento,
      `demonstrativoPgtoXml_${idPagamento}.xml`,
      xmls,
      false
    );
  }

  /**
   * Demonstrativo de ANALISE DE CONTAS — assincrono (fila). Fluxo confirmado no JS do
   * portal (demonstrativoXML + iniciarPollingXml):
   *  1) POST demonstrativoXmlTiss.php (selected_ppre=<ppre>) -> enfileira ({erro} se recusar).
   *  2) Poll GET demonstrativoXmlTiss.php?check_ppre=<ppre> -> {status,id}: 'I'=processando,
   *     'E'=erro, 'F'=finalizado (id = download_id).
   *  3) GET demonstrativoXmlTiss.php?download_id=<id>&ppre=<ppre> -> ZIP/XML.
   *  4) extrai TODOS os XML -> destDir/Demonstrativo de Analise/ (1 por lote, nome prefixado
   *     com o ppre pra nunca colidir com o de outro pagamento). Retorna a quantidade.
   */
  async baixarAnaliseXml(idPagamento: string, destDir: string, opts: AnalisePollOpts = {}): Promise<number> {
    const intervaloMs = opts.intervaloMs ?? 5000;
    const maxTentativas = opts.maxTentativas ?? 60; // ~5 min (poll real e a cada 10s)

    // 1) Enfileira
    const enq = await this.http.postForm(`${ANALISE_XML}?idSessao=${this.idSessao}`, {
      selected_ppre: idPagamento,
    });
    const jEnq = LeveClient.parseJson(enq.html);
    if (enq.status !== 200 || !jEnq) {
      logger.warn(`  analise/${idPagamento}: enfileiramento falhou (HTTP ${enq.status}, resposta nao-JSON)`);
      return 0;
    }
    if (jEnq.erro) {
      logger.warn(`  analise/${idPagamento}: enfileiramento recusado (${jEnq.erro})`);
      return 0;
    }

    // 2) Poll ?check_ppre=<ppre> ate 'F' (captura o download_id) / 'E' / timeout
    let downloadId = '';
    for (let i = 0; i < maxTentativas; i++) {
      await LeveClient.sleep(intervaloMs);
      const poll = await this.http.get(
        `${ANALISE_XML}?idSessao=${this.idSessao}&check_ppre=${encodeURIComponent(idPagamento)}`
      );
      const j = LeveClient.parseJson(poll.html);
      const status = String(j?.status ?? '');
      if (status === ANALISE_FINALIZADO) {
        downloadId = String(j?.id ?? '');
        break;
      }
      if (status === ANALISE_ERRO) {
        logger.warn(`  analise/${idPagamento}: processamento retornou erro (${j?.erro ?? 'sem detalhe'})`);
        return 0;
      }
      // 'I' ou outro -> continua
    }
    if (!downloadId) {
      logger.warn(`  analise/${idPagamento}: nao finalizou apos ${maxTentativas} tentativas`);
      return 0;
    }

    // 3) Download do arquivo finalizado (download_id + ppre)
    const dl = await this.http.getBuffer(
      `${ANALISE_XML}?idSessao=${this.idSessao}&download_id=${encodeURIComponent(downloadId)}&ppre=${encodeURIComponent(idPagamento)}`
    );
    if (dl.status !== 200 || dl.buffer.length === 0) {
      logger.warn(`  analise/${idPagamento}: download falhou (HTTP ${dl.status})`);
      return 0;
    }
    const xmls = LeveClient.extrairTodosXml(dl.buffer);
    if (xmls.length === 0) {
      logger.warn(`  analise/${idPagamento}: download sem XML (nem ZIP nem XML cru)`);
      return 0;
    }
    return this.gravarXmls(
      destDir,
      'Demonstrativo de Analise',
      idPagamento,
      `demonstrativo_${idPagamento}.xml`,
      xmls,
      true
    );
  }

  /** Parse defensivo de resposta JSON (as respostas de controle do Solus). null se nao for JSON. */
  static parseJson(text: string): { status?: string; id?: string | number; erro?: string; [k: string]: unknown } | null {
    try {
      const t = text.trim();
      if (!t.startsWith('{') && !t.startsWith('[')) return null;
      return JSON.parse(t);
    } catch {
      return null;
    }
  }

  private static sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }
}
