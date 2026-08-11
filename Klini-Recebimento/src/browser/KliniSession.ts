import { chromium, type Browser, type BrowserContext, type Page, type Frame } from 'playwright';
import { logger } from '../utils/logger.js';
import { parseSelecaoPrestadores, type PrestadorConta } from '../services/HtmlParser.js';
import type { Acesso } from '../config/companies.js';
import type { Competencia } from '../config/periodos.js';

const BASE = 'https://portalplano.klinisaude.com.br';
const LOGIN_URL = `${BASE}/montaTelaLogin.action`;

/**
 * Login no Klini via BROWSER (fluxo confirmado ao vivo 2026-07-20):
 *  1) montaTelaLogin.action — **tipoUsuario='P' (Prestador)** + nmUsuario + dsSenha -> Entrar.
 *     (tipoUsuario='E'=Estipulante dava "usuario/senha invalido"; o <select prestador> do login e
 *      uma lista geral IRRELEVANTE — nao mexer.)
 *  2) POS-login o app ja carrega COM O MENU e uma tela de selecao de prestador (in-app), cada
 *     prestador com onclick `atualizaPrestador(<id>)`. **NAO navegar p/ a .action de selecao avulsa**
 *     (isso destroi o contexto do app e some o menu). Clicar in-app fixa o prestador na sessao.
 *  3) A ANALISE sai por HTTP puro (mesmos cookies). O PAGAMENTO so carrega pelo MENU (Contas medicas
 *     -> Demonstrativo de retorno), e o PDF do lote e gerado por DWR (window.open ...action?relat=<token>).
 */
export class KliniSession {
  private browser?: Browser;
  private context?: BrowserContext;
  private page?: Page;
  private dataFrame?: Frame; // frame da tela atual (pagamento/analise) — cacheado p/ nao re-escanear a cada PDF

  constructor(private readonly acesso: Acesso) {}

  /** Faz login e retorna os prestadores da conta (selecao in-app). Mantem o browser aberto. */
  async login(): Promise<PrestadorConta[]> {
    const headless = process.env.HEADLESS === 'true';
    // headed (necessario p/ recaptcha condicional) mas fora da area visivel, p/ nao
    // abrir janela na frente do usuario.
    const args = headless
      ? ['--disable-blink-features=AutomationControlled']
      : ['--disable-blink-features=AutomationControlled', '--window-position=-32000,-32000'];
    this.browser = await chromium.launch({ headless, args });
    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 },
    });
    this.page = await this.context.newPage();
    const page = this.page;
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
    await page.selectOption('select[name="tipoUsuario"]', 'P').catch(() => {});
    await page.fill('#nmUsuario', this.acesso.usuario);
    await page.fill('#dsSenha', this.acesso.senha);
    await page.locator('button[name="btn_entrar"], button:has-text("Entrar")').first().click();

    // Pos-login: OU a tela de selecao de prestador (conta multi-prestador, tem atualizaPrestador),
    // OU direto o app com menu (conta de 1 prestador so), OU "invalido".
    await this.esperar(/atualizaPrestador|Contas m[eé]dicas|inv[aá]lid/i, 45000);
    const selFrame = await this.frameWith(/atualizaPrestador/);
    if (selFrame) {
      const prestadores = parseSelecaoPrestadores(await selFrame.content());
      if (prestadores.length > 0) {
        logger.info(`Login OK: ${this.acesso.id} — ${prestadores.length} prestador(es)`);
        return prestadores;
      }
    }
    // 1 prestador: o app ja carregou (menu presente), sem tela de selecao.
    if (await this.frameWith(/Contas m[eé]dicas/i)) {
      const nome = (await this.nomePrestadorAtual()) || this.acesso.name;
      logger.info(`Login OK: ${this.acesso.id} — 1 prestador (${nome})`);
      return [{ id: '', nome }]; // id vazio = ja no app, nao precisa de atualizaPrestador
    }
    throw new Error(`Acesso ${this.acesso.id}: login falhou (sem selecao nem menu — credenciais/tipoUsuario?).`);
  }

  /**
   * Entra no prestador (atualizaPrestador in-app, SEM goto) — fixa o contexto na sessao — e retorna
   * os cookies. A raspagem HTTP (analise) seguinte ja vem nesse contexto, e o menu do app fica disponivel.
   */
  async selecionar(id: string): Promise<Record<string, string>> {
    const page = this.page;
    if (!page || !this.context) throw new Error('Sessao nao iniciada — chame login() primeiro.');
    // id vazio = conta de 1 prestador (ja no app); nao ha atualizaPrestador p/ clicar.
    if (id) {
      const sf = (await this.frameWith(new RegExp(`atualizaPrestador\\(\\s*${id}\\s*\\)`))) ?? page.mainFrame();
      await sf.locator(`[onclick*="atualizaPrestador(${id})"]`).first().click().catch(() => {});
      await page.waitForTimeout(4000); // settle do AJAX que fixa o prestador
    }
    const cookies: Record<string, string> = {};
    for (const c of await this.context.cookies()) cookies[c.name] = c.value;
    return cookies;
  }

  /** Le "Prestador: <nome>" do cabecalho do app (mais confiavel que o parse da tela de selecao). */
  async nomePrestadorAtual(): Promise<string | null> {
    if (!this.page) return null;
    for (const f of this.page.frames()) {
      try {
        const t = (await f.content()).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ');
        const m = t.match(/Prestador:\s*([^|\n]+?)\s*(?:Usu[aá]rio:|Respons[aá]vel|\||$)/i);
        if (m && m[1].trim().length > 3) return m[1].trim();
      } catch { /* frame detached */ }
    }
    return null;
  }

  /**
   * Navega pelo MENU ate o Demonstrativo de pagamento, filtra a competencia e devolve o HTML da
   * tabela de lotes. Retorna '' se nao conseguir carregar. (Contexto = prestador ja selecionado.)
   */
  async rasparPagamento(c: Competencia): Promise<string> {
    const page = this.page;
    if (!page) throw new Error('Sessao nao iniciada.');
    const mf = await this.frameWith(/montarTelaDemonstrativoPagamento/i);
    if (!mf) { logger.warn('  pagamento: menu nao encontrado'); return ''; }
    // expande "Contas medicas" (moverMenu) e clica "Demonstrativo de retorno"
    await mf.locator('[onclick^="moverMenu(4)"]').first().click({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await mf.locator('[onclick*="montarTelaDemonstrativoPagamento"]').first().click({ timeout: 8000 }).catch(() => {});
    const pf = await this.frameWith(/Demonstrativo de pagamento/i);
    if (!pf) { logger.warn('  pagamento: tela nao carregou'); return ''; }
    await this.filtrarPeriodo(pf, c);
    const alvo = (await this.frameWith(/montarRelatorioDemoPag/i)) ?? pf;
    this.dataFrame = alvo;
    return await alvo.content();
  }

  /**
   * Abre a tela de ANALISE por goto na .action (nao e app-gated como o pagamento) + filtra a
   * competencia + Consultar, e devolve o HTML (com as chamadas montarRelatorioAnaliseConta por guia).
   * OBS: o goto destroi o menu do app — chamar DEPOIS do pagamento.
   */
  async abrirAnalise(c: Competencia): Promise<string> {
    const page = this.page;
    if (!page) return '';
    await page.goto(`${BASE}/pls_montarTelaDemonstrativoAnalise.action?ieGeraLogAcesso=S`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(2000);
    const af = (await this.frameWith(/IE_ITENS_MANUAIS/i)) ?? page.mainFrame();
    await this.filtrarPeriodo(af, c);
    const alvo = (await this.frameWith(/montarRelatorioAnaliseConta\(\s*\d/i)) ?? af;
    this.dataFrame = alvo;
    return await alvo.content();
  }

  /** Preenche os 2 campos de data (De/Ate — inputs com valor dd/mm/aaaa) e clica Consultar. */
  private async filtrarPeriodo(frame: Frame, c: Competencia): Promise<void> {
    const inputs = await frame.locator('input').all();
    const dates: import('playwright').Locator[] = [];
    for (const el of inputs) { const v = await el.inputValue().catch(() => ''); if (/^\d{2}\/\d{2}\/\d{4}$/.test(v)) dates.push(el); }
    if (dates[0]) await dates[0].fill(c.deData).catch(() => {});
    if (dates[1]) await dates[1].fill(c.ateData).catch(() => {});
    await frame.locator('[onclick*="atualizarConsulta"]').first().click({ timeout: 6000 })
      .catch(async () => { await frame.locator(':text("Consultar")').first().click({ timeout: 4000 }).catch(() => {}); });
    await this.page!.waitForTimeout(3500);
  }

  private _lastPdfErr = '';
  ultimoErroPdf(): string { return this._lastPdfErr; }

  /** URL do PDF de um LOTE (pagamento): eval montarRelatorioDemoPag(lote,'2'). */
  async gerarUrlPdfLote(nrSeqLote: string): Promise<string | null> {
    return this.capturarPdfUrl((f) =>
      f.evaluate(`try{ montarRelatorioDemoPag(${nrSeqLote}, '2'); }catch(e){ window.__err=(e&&e.message)||String(e); }`));
  }

  /**
   * URL do PDF de uma GUIA (analise): o onclick usa DOM vivo (document.getElementById(...).value),
   * entao nao da p/ reconstruir a chamada — CLICAMOS o elemento (com window.open ja substituido).
   */
  async gerarUrlPdfAnalise(protocolo: string): Promise<string | null> {
    // seletor ancorado com virgula ('(<proto>,') p/ nao casar por prefixo (20341 vs 203412).
    const url = await this.capturarPdfUrl(async (f) => {
      await f.locator(`[onclick*="montarRelatorioAnaliseConta(${protocolo},"]`).first().click({ timeout: 6000 }).catch(() => {});
    });
    // guarda extra: confirma que o token gerado e DESTE protocolo (senao pegou o PDF errado).
    if (url) {
      const p = KliniSession.protocoloDoToken(url);
      if (p && p !== protocolo) { this._lastPdfErr = `token de outro protocolo (${p} != ${protocolo})`; return null; }
    }
    return url;
  }

  /**
   * BATCH: gera as URLs de PDF de varios protocolos de analise em paralelo. Clica os elementos em
   * lotes (os DWR/window.open ficam concorrentes), coleta TODAS as URLs e casa cada uma ao seu
   * protocolo DECODIFICANDO o token (`relat` base64 -> ...nrSeqProtocolo=<n>...). Retorna Map proto->url.
   * Protocolos que nao aparecerem ficam de fora (o chamador pode cair no sequencial p/ eles).
   */
  async gerarUrlsPdfAnaliseBatch(protocolos: string[], conc = 5): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const page = this.page, f = this.dataFrame;
    if (!page || !f || protocolos.length === 0) return out;
    await f.evaluate("window.__pdfUrls=[]; if(!window.__openHooked){window.__openHooked=1; var oo=window.open; window.open=function(u){try{window.__pdfUrls.push(String(u));}catch(e){} return null;};}");
    for (let i = 0; i < protocolos.length; i += conc) {
      const alvo = i + Math.min(conc, protocolos.length - i);
      for (const proto of protocolos.slice(i, alvo)) {
        await f.locator(`[onclick*="montarRelatorioAnaliseConta(${proto},"]`).first().click({ timeout: 5000 }).catch(() => {});
      }
      // aguarda os window.open desse lote (ate ~8s)
      for (let t = 0; t < 32; t++) {
        const cnt = Number(await f.evaluate("(window.__pdfUrls||[]).length"));
        if (cnt >= alvo) break;
        await page.waitForTimeout(250);
      }
    }
    const urls = (await f.evaluate("window.__pdfUrls || []")) as string[];
    for (const u of urls) {
      const proto = KliniSession.protocoloDoToken(u);
      if (proto && !out.has(proto)) out.set(proto, u.startsWith('http') ? u : `${BASE}${u.startsWith('/') ? '' : '/'}${u}`);
    }
    return out;
  }

  /** Decodifica o token `relat` (base64) da URL e extrai o nrSeqProtocolo. null se nao achar. */
  static protocoloDoToken(url: string): string | null {
    const m = url.match(/relat=([^&#]+)/);
    if (!m) return null;
    try {
      const dec = Buffer.from(decodeURIComponent(m[1]), 'base64').toString('latin1');
      const pm = dec.match(/nrSeqProtocolo=(\d+)/i);
      return pm ? pm[1] : null;
    } catch { return null; }
  }

  /**
   * Substitui window.open por um capturador (string-eval p/ nao ser envolvido pelo __name do
   * esbuild), dispara o `trigger` (eval ou click) e devolve a URL `...relat=<token>` gerada.
   * Usa o frame de dados CACHEADO (this.dataFrame) — nao re-escaneia os frames a cada PDF.
   */
  private async capturarPdfUrl(trigger: (f: Frame) => Promise<unknown>): Promise<string | null> {
    const page = this.page;
    const f = this.dataFrame;
    if (!page || !f) { this._lastPdfErr = 'sem frame de dados (abrir a tela primeiro)'; return null; }
    try {
      await f.evaluate("window.__pdfUrls=[]; window.__err=''; if(!window.__openHooked){window.__openHooked=1; var oo=window.open; window.open=function(u){try{window.__pdfUrls.push(String(u));}catch(e){} return null;};}");
      await trigger(f);
      for (let i = 0; i < 40; i++) { // poll curto (250ms) — o token costuma sair em 1-2s
        const u = await f.evaluate("(window.__pdfUrls && window.__pdfUrls[window.__pdfUrls.length-1]) || ''");
        if (typeof u === 'string' && /relat=/.test(u)) return u.startsWith('http') ? u : `${BASE}${u.startsWith('/') ? '' : '/'}${u}`;
        await page.waitForTimeout(250);
      }
      this._lastPdfErr = String(await f.evaluate("window.__err || 'sem window.open (timeout)'")).slice(0, 80);
    } catch (e) { this._lastPdfErr = e instanceof Error ? e.message.slice(0, 80) : String(e); }
    return null;
  }

  private async esperar(re: RegExp, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.frameWith(re)) return;
      await this.page!.waitForTimeout(1000);
    }
    throw new Error(`Acesso ${this.acesso.id}: timeout aguardando "${re}".`);
  }

  private async frameWith(re: RegExp, tries = 6): Promise<Frame | null> {
    for (let i = 0; i < tries; i++) {
      for (const f of this.page!.frames()) {
        try { if (re.test(await f.content())) return f; } catch { /* navegando/detached */ }
      }
      if (i < tries - 1) await this.page!.waitForTimeout(1000);
    }
    return null;
  }

  async fechar(): Promise<void> {
    await this.context?.close().catch(() => {});
    await this.browser?.close().catch(() => {});
    this.context = undefined; this.browser = undefined; this.page = undefined;
  }
}
