/**
 * Cliente HTTP para requisicoes a API do Bradesco-Recebimento
 *
 * Single Responsibility: Gerencia requisicoes HTTP com cookies de sessao
 * Open/Closed: Extensivel para novos tipos de requisicao
 */

import { BrowserContext, Cookie } from 'playwright';
import { logger } from '@utils/logger';

const BASE_URL = 'https://wwws.bradescosaude.com.br';
const REQUEST_TIMEOUT_MS = parseInt(process.env.API_TIMEOUT_MS || '60000', 10);

/** AbortSignal com timeout — sem isso, um fetch que trava fica pendurado pra sempre. */
function timeoutSignal(): AbortSignal {
  return AbortSignal.timeout(REQUEST_TIMEOUT_MS);
}

export interface ApiResponse {
  status: number;
  html: string;
  headers: Record<string, string>;
}

export interface DownloadResponse {
  status: number;
  buffer: Buffer;
  contentType: string;
  contentDisposition: string;
  /** Nome de arquivo sugerido pelo header Content-Disposition, se houver */
  suggestedFilename: string | null;
}

/**
 * Cliente HTTP que utiliza cookies de sessao do Playwright
 */
export class ApiClient {
  private cookies: Cookie[] = [];
  private context: BrowserContext | null = null;
  private readonly baseUrl: string;

  constructor(baseUrl: string = BASE_URL) {
    this.baseUrl = baseUrl;
  }

  /**
   * Atualiza cookies a partir do contexto do Playwright
   */
  async updateCookiesFromContext(context: BrowserContext): Promise<void> {
    this.context = context;
    this.cookies = await context.cookies();
    logger.debug(`ApiClient: ${this.cookies.length} cookies capturados`);
  }

  /**
   * Retorna header Cookie formatado
   */
  private getCookieHeader(): string {
    return this.cookies
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
  }

  /**
   * Headers padroes para requisicoes
   */
  private getDefaultHeaders(): Record<string, string> {
    return {
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Cookie': this.getCookieHeader(),
      'Pragma': 'no-cache',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
      'Sec-Fetch-User': '?1',
      'Upgrade-Insecure-Requests': '1',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };
  }

  /** Headers para Playwright (cookies ja vao no contexto; nao duplicar Cookie). */
  private getPlaywrightHeaders(): Record<string, string> {
    const { Cookie: _cookie, ...rest } = this.getDefaultHeaders();
    return rest;
  }

  /**
   * Realiza requisicao GET
   */
  async get(endpoint: string): Promise<ApiResponse> {
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    logger.debug(`GET: ${url}`);

    if (this.context) {
      const response = await this.context.request.get(url, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: this.getPlaywrightHeaders(),
        maxRedirects: 10,
      });
      const html = await response.text();
      return { status: response.status(), html, headers: response.headers() };
    }

    const response = await fetch(url, {
      method: 'GET',
      headers: this.getDefaultHeaders(),
      redirect: 'follow',
      signal: timeoutSignal()
    });

    const html = await response.text();

    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });

    return {
      status: response.status,
      html,
      headers
    };
  }

  /**
   * Realiza requisicao POST com form data
   */
  async post(endpoint: string, formData: Record<string, string | string[]>): Promise<ApiResponse> {
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    logger.debug(`POST: ${url}`);

    // Construir URLSearchParams para form data
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(formData)) {
      if (Array.isArray(value)) {
        // Suporta multiplos valores para o mesmo campo (ex: checkboxes)
        value.forEach((v) => params.append(key, v));
      } else {
        params.append(key, value);
      }
    }

    if (this.context) {
      const response = await this.context.request.post(url, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          ...this.getPlaywrightHeaders(),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        // Corpo ja serializado: `form` recebe um objeto e perderia os campos
        // repetidos (ex: __checkbox_resumoCiaVosSelecionadas), que o portal
        // espera uma vez por operadora.
        data: params.toString(),
        maxRedirects: 10,
      });
      const html = await response.text();
      return { status: response.status(), html, headers: response.headers() };
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        ...this.getDefaultHeaders(),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString(),
      redirect: 'follow',
      signal: timeoutSignal()
    });

    const html = await response.text();

    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });

    return {
      status: response.status,
      html,
      headers
    };
  }

  /**
   * Baixa um arquivo binario (ex: zip do XML TISS) usando os cookies da sessao.
   * Retorna o conteudo como Buffer para gravacao em disco.
   */
  async downloadBuffer(endpoint: string): Promise<DownloadResponse> {
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    logger.debug(`DOWNLOAD: ${url}`);

    if (this.context) {
      const response = await this.context.request.get(url, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: this.getPlaywrightHeaders(),
        maxRedirects: 10,
      });
      const arrayBuffer = await response.body();
      const contentType = response.headers()['content-type'] || '';
      const contentDisposition = response.headers()['content-disposition'] || '';
      return {
        status: response.status(),
        buffer: Buffer.from(arrayBuffer),
        contentType,
        contentDisposition,
        suggestedFilename: parseFilenameFromDisposition(contentDisposition),
      };
    }

    const response = await fetch(url, {
      method: 'GET',
      headers: this.getDefaultHeaders(),
      redirect: 'follow',
      signal: timeoutSignal()
    });

    const arrayBuffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || '';
    const contentDisposition = response.headers.get('content-disposition') || '';

    return {
      status: response.status,
      buffer: Buffer.from(arrayBuffer),
      contentType,
      contentDisposition,
      suggestedFilename: parseFilenameFromDisposition(contentDisposition)
    };
  }

  /**
   * Baixa um arquivo binario via POST (form-urlencoded) usando os cookies da sessao.
   * Ex: obterDPXML.do (XML do Demonstrativo de Pagamento).
   */
  async downloadBufferPost(
    endpoint: string,
    formData: Record<string, string | string[]>
  ): Promise<DownloadResponse> {
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    logger.debug(`DOWNLOAD POST: ${url}`);

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(formData)) {
      if (Array.isArray(value)) {
        value.forEach((v) => params.append(key, v));
      } else {
        params.append(key, value);
      }
    }

    if (this.context) {
      const response = await this.context.request.post(url, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          ...this.getPlaywrightHeaders(),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        // Corpo ja serializado: `form` recebe um objeto e perderia os campos
        // repetidos (ex: __checkbox_resumoCiaVosSelecionadas), que o portal
        // espera uma vez por operadora.
        data: params.toString(),
        maxRedirects: 10,
      });
      const arrayBuffer = await response.body();
      const contentType = response.headers()['content-type'] || '';
      const contentDisposition = response.headers()['content-disposition'] || '';
      return {
        status: response.status(),
        buffer: Buffer.from(arrayBuffer),
        contentType,
        contentDisposition,
        suggestedFilename: parseFilenameFromDisposition(contentDisposition),
      };
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        ...this.getDefaultHeaders(),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString(),
      redirect: 'follow',
      signal: timeoutSignal()
    });

    const arrayBuffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || '';
    const contentDisposition = response.headers.get('content-disposition') || '';

    return {
      status: response.status,
      buffer: Buffer.from(arrayBuffer),
      contentType,
      contentDisposition,
      suggestedFilename: parseFilenameFromDisposition(contentDisposition)
    };
  }
}

/**
 * Extrai o filename de um header Content-Disposition
 * Ex: 'attachment; filename=demonstrativoEmpresas.zip' -> 'demonstrativoEmpresas.zip'
 */
export function parseFilenameFromDisposition(disposition: string): string | null {
  if (!disposition) return null;
  const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  return match ? decodeURIComponent(match[1].trim()) : null;
}

/**
 * Singleton para uso global
 */
export const apiClient = new ApiClient();
