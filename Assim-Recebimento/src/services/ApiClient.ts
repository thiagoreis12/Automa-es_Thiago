import { logger } from '../utils/logger.js';

export interface HttpResponse {
  status: number;
  url: string;
  html: string;
}

/**
 * Cliente HTTP puro (sem browser) para o portal ASSIM (Cache CSP).
 *
 * - Mantem um cookie jar proprio (a sessao do Cache vem por cookie CSPSESSIONID).
 * - Segue redirects MANUALMENTE para capturar Set-Cookie em cada hop (o fetch com
 *   redirect:'follow' esconde os headers intermediarios).
 * - Retry com backoff em erro de conexao / 5xx.
 */
export class ApiClient {
  private cookies = new Map<string, string>();
  private readonly userAgent =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

  constructor(private readonly baseUrl = 'https://sirius.assim.com.br') {}

  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  private captureSetCookie(res: Response): void {
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of setCookies) {
      const first = c.split(';')[0];
      const eq = first.indexOf('=');
      if (eq > 0) {
        this.cookies.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
      }
    }
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const h: Record<string, string> = {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      'User-Agent': this.userAgent,
      ...extra,
    };
    const ck = this.cookieHeader();
    if (ck) h.Cookie = ck;
    return h;
  }

  private abs(url: string): string {
    return url.startsWith('http') ? url : `${this.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
  }

  /** Executa a request seguindo redirects manualmente (captura cookies em cada hop). */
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
        if (!loc) {
          const buf = new Uint8Array(await res.arrayBuffer());
          return { status: res.status, url: currentUrl, body: buf };
        }
        currentUrl = new URL(loc, currentUrl).toString();
        // Redirects viram GET (comportamento padrao de navegador p/ 302)
        curMethod = 'GET';
        curBody = undefined;
        curHeaders = {};
        continue;
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      return { status: res.status, url: currentUrl, body: buf };
    }
    throw new Error(`Muitos redirects para ${url}`);
  }

  private async withRetry<T>(
    label: string,
    fn: () => Promise<{ status: number } & T>,
    maxRetries = 3,
    delayMs = 2000
  ): Promise<{ status: number } & T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const res = await fn();
        if (res.status >= 500 && attempt < maxRetries) {
          logger.warn(`${label}: HTTP ${res.status}, tentativa ${attempt}/${maxRetries}. Aguardando ${delayMs}ms...`);
          await this.sleep(delayMs);
          delayMs = Math.min(delayMs * 2, 20000);
          continue;
        }
        return res;
      } catch (error) {
        lastError = error;
        if (attempt < maxRetries) {
          logger.warn(
            `${label}: erro de conexao (${error instanceof Error ? error.message : error}), tentativa ${attempt}/${maxRetries}. Aguardando ${delayMs}ms...`
          );
          await this.sleep(delayMs);
          delayMs = Math.min(delayMs * 2, 20000);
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

  /** POST form-urlencoded. `rawBody` permite mandar o corpo EXATO (ex.: broker WEVENT sem encodar). */
  async postForm(url: string, fields: Record<string, string>, rawBody?: string): Promise<HttpResponse> {
    const body = rawBody ?? new URLSearchParams(fields).toString();
    const res = await this.withRetry(`POST ${url}`, () =>
      this.doRequest(url, 'POST', body, {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: this.baseUrl,
        Referer: `${this.baseUrl}/assimcsp/tei/faturamento.csp`,
      })
    );
    return { status: res.status, url: res.url, html: new TextDecoder('latin1').decode(res.body) };
  }

  /** GET binario (para baixar o ZIP do demonstrativo). */
  async getBuffer(url: string): Promise<{ status: number; buffer: Buffer }> {
    const res = await this.withRetry(`GET(bin) ${url}`, () => this.doRequest(url, 'GET', undefined, {}));
    return { status: res.status, buffer: Buffer.from(res.body) };
  }

  hasCookie(name: string): boolean {
    return this.cookies.has(name);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
