import { logger } from '../utils/logger.js';

export interface HttpResponse {
  status: number;
  url: string;
  html: string;
}

/** Extrai [nome,valor] de um header Set-Cookie (ignora atributos). null se invalido. */
export function parseSetCookiePair(setCookie: string): [string, string] | null {
  const first = setCookie.split(';')[0];
  const eq = first.indexOf('=');
  if (eq <= 0) return null;
  return [first.slice(0, eq).trim(), first.slice(eq + 1).trim()];
}

/** Monta o header Cookie a partir do jar. */
export function buildCookieHeader(cookies: Map<string, string>): string {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

/**
 * Cliente HTTP puro para o portal Leve Saude (Solus, PHP).
 * - Cookie jar proprio (sessao = PHPSESSID + idSessao na URL).
 * - Segue redirects MANUALMENTE p/ capturar Set-Cookie em cada hop.
 * - Retry com backoff em 5xx / erro de conexao.
 * - Decodifica respostas em latin1 (portal legado).
 */
export class HttpClient {
  private cookies = new Map<string, string>();
  private readonly userAgent =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

  constructor(private readonly baseUrl = 'https://portalplano.klinisaude.com.br') {}

  /** Semeia cookies (ex.: vindos do fallback browser). */
  setCookiesFromPairs(pairs: Record<string, string>): void {
    for (const [k, v] of Object.entries(pairs)) this.cookies.set(k, v);
  }

  hasCookie(name: string): boolean {
    return this.cookies.has(name);
  }

  private captureSetCookie(res: Response): void {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of list) {
      const pair = parseSetCookiePair(c);
      if (pair) this.cookies.set(pair[0], pair[1]);
    }
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const h: Record<string, string> = {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      'User-Agent': this.userAgent,
      ...extra,
    };
    const ck = buildCookieHeader(this.cookies);
    if (ck) h.Cookie = ck;
    return h;
  }

  private abs(url: string): string {
    return url.startsWith('http') ? url : `${this.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
  }

  private async doRequest(
    url: string,
    method: 'GET' | 'POST',
    body: string | undefined,
    extraHeaders: Record<string, string>,
    maxRedirects = 6
  ): Promise<{ status: number; url: string; body: Uint8Array }> {
    let currentUrl = this.abs(url);
    let curMethod = method;
    let curBody = body;
    let curHeaders = extraHeaders;

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const res = await fetch(currentUrl, {
        method: curMethod,
        body: curMethod === 'POST' ? curBody : undefined,
        headers: this.headers(curHeaders),
        redirect: 'manual',
      });
      this.captureSetCookie(res);

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return { status: res.status, url: currentUrl, body: new Uint8Array(await res.arrayBuffer()) };
        currentUrl = new URL(loc, currentUrl).toString();
        curMethod = 'GET';
        curBody = undefined;
        curHeaders = {};
        continue;
      }
      return { status: res.status, url: currentUrl, body: new Uint8Array(await res.arrayBuffer()) };
    }
    throw new Error(`Muitos redirects para ${url}`);
  }

  private async withRetry<T>(label: string, fn: () => Promise<{ status: number } & T>, max = 4, delay = 2000): Promise<{ status: number } & T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= max; attempt++) {
      try {
        const res = await fn();
        if (res.status >= 500 && attempt < max) {
          logger.warn(`${label}: HTTP ${res.status}, tentativa ${attempt}/${max}. Aguardando ${delay}ms...`);
          await new Promise((r) => setTimeout(r, delay));
          delay = Math.min(delay * 2, 20000);
          continue;
        }
        return res;
      } catch (error) {
        lastError = error;
        if (attempt < max) {
          logger.warn(`${label}: erro de conexao (${error instanceof Error ? error.message : error}), tentativa ${attempt}/${max}.`);
          await new Promise((r) => setTimeout(r, delay));
          delay = Math.min(delay * 2, 20000);
          continue;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`${label} falhou`);
  }

  async get(url: string): Promise<HttpResponse> {
    const res = await this.withRetry(`GET ${url}`, () => this.doRequest(url, 'GET', undefined, {}));
    return { status: res.status, url: res.url, html: new TextDecoder('latin1').decode(res.body) };
  }

  async postForm(url: string, fields: Record<string, string>, rawBody?: string): Promise<HttpResponse> {
    const body = rawBody ?? new URLSearchParams(fields).toString();
    const res = await this.withRetry(`POST ${url}`, () =>
      this.doRequest(url, 'POST', body, {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: this.baseUrl,
        Referer: `${this.baseUrl}/index.jsp`,
      })
    );
    return { status: res.status, url: res.url, html: new TextDecoder('latin1').decode(res.body) };
  }

  /**
   * POST de uma `.action` do Klini: headers MINIMOS (so Content-Type + Cookie + UA) e **NAO segue
   * redirect**. Confirmado ao vivo: com Origin/Referer/Accept e/ou seguindo o redirect, o portal
   * devolve a tela VAZIA (0 linhas); com o POST minimo sem redirect ele devolve os dados (200).
   * Retorna o corpo (latin1) do 200.
   */
  async postAction(url: string, fields: Record<string, string>): Promise<HttpResponse> {
    const body = new URLSearchParams(fields).toString();
    const ck = buildCookieHeader(this.cookies);
    const res = await this.withRetry(`POST(action) ${url}`, async () => {
      const r = await fetch(this.abs(url), {
        method: 'POST',
        body,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: ck,
        },
        redirect: 'manual',
      });
      // NAO persistir Set-Cookie: a sessao vem do browser (selecionar); deixar o portal
      // sobrescrever os cookies aqui INVALIDA a sessao p/ a requisicao seguinte (vira tela de login).
      return { status: r.status, url: this.abs(url), body: new Uint8Array(await r.arrayBuffer()) };
    });
    return { status: res.status, url: res.url, html: new TextDecoder('latin1').decode(res.body) };
  }

  /** GET binario de uma `.action` (ex.: PDF): headers minimos + NAO segue redirect. */
  async getActionBuffer(url: string): Promise<{ status: number; buffer: Buffer }> {
    const ck = buildCookieHeader(this.cookies);
    const res = await this.withRetry(`GET(actionbin) ${url}`, async () => {
      const r = await fetch(this.abs(url), { method: 'GET', headers: { Cookie: ck }, redirect: 'manual' });
      return { status: r.status, url: this.abs(url), body: new Uint8Array(await r.arrayBuffer()) };
    });
    return { status: res.status, buffer: Buffer.from(res.body) };
  }

  async getBuffer(url: string): Promise<{ status: number; buffer: Buffer }> {
    const res = await this.withRetry(`GET(bin) ${url}`, () => this.doRequest(url, 'GET', undefined, {}));
    return { status: res.status, buffer: Buffer.from(res.body) };
  }

  /** POST que devolve bytes (download de arquivo). */
  async postFormBuffer(url: string, fields: Record<string, string>): Promise<{ status: number; buffer: Buffer }> {
    const body = new URLSearchParams(fields).toString();
    const res = await this.withRetry(`POST(bin) ${url}`, () =>
      this.doRequest(url, 'POST', body, {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: this.baseUrl,
        Referer: `${this.baseUrl}/index.jsp`,
      })
    );
    return { status: res.status, buffer: Buffer.from(res.body) };
  }
}
