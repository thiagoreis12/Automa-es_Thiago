import type { BrowserContext } from 'playwright';
import { logger } from '@utils/logger.js';

interface CookieData {
  name: string;
  value: string;
}

/**
 * Cliente HTTP que usa cookies do navegador para fazer requisicoes
 */
export class ApiClient {
  private cookies: CookieData[] = [];
  private readonly baseUrl = 'https://servicosonline.cassi.com.br';

  /**
   * Captura cookies do contexto do Playwright
   */
  async captureCookies(context: BrowserContext): Promise<void> {
    const cookies = await context.cookies();
    this.cookies = cookies.map((c) => ({ name: c.name, value: c.value }));
    logger.debug(`Capturados ${this.cookies.length} cookies`);
  }

  /**
   * Retorna cookie string para header
   */
  private getCookieString(): string {
    return this.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  }

  /**
   * Headers padrao para requisicoes
   */
  private getHeaders(contentType = 'application/x-www-form-urlencoded'): Record<string, string> {
    return {
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      'Content-Type': contentType,
      'Cookie': this.getCookieString(),
      'Origin': this.baseUrl,
      'Referer': `${this.baseUrl}/Prestador/RecursoRevisaoPagamento/TISS/DemonstrativoAnaliseContas/Index`,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    };
  }

  /**
   * POST com form data. Faz retry com backoff em erros de CONEXAO
   * ("fetch failed" / reset) e em 5xx — o portal ocasionalmente derruba a
   * conexao ou fica indisponivel sob carga.
   */
  async postForm(
    path: string,
    data: Record<string, string>,
    maxRetries = 3,
    delayMs = 2000
  ): Promise<string> {
    const url = path.startsWith('http') ? path : `${this.baseUrl}${path}`;
    const body = new URLSearchParams(data).toString();

    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      let response: Response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: this.getHeaders(),
          body,
          redirect: 'follow',
        });
      } catch (error) {
        // Erro de CONEXAO (fetch failed / ECONNRESET): retry com backoff
        lastError = error;
        if (attempt < maxRetries) {
          logger.warn(`postForm ${path}: erro de conexao (${error instanceof Error ? error.message : error}), tentativa ${attempt}/${maxRetries}. Aguardando ${delayMs}ms...`);
          await this.sleep(delayMs);
          delayMs = Math.min(delayMs * 2, 20000);
          continue;
        }
        throw error instanceof Error ? error : new Error(`postForm falhou: ${String(error)}`);
      }

      // 5xx: erro de servidor -> retry (fora do catch, para 4xx nao ser retentado)
      if (response.status >= 500 && attempt < maxRetries) {
        logger.warn(`postForm ${path}: HTTP ${response.status}, tentativa ${attempt}/${maxRetries}. Aguardando ${delayMs}ms...`);
        await this.sleep(delayMs);
        delayMs = Math.min(delayMs * 2, 20000);
        continue;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      return await response.text();
    }

    throw lastError instanceof Error ? lastError : new Error(`postForm falhou: ${String(lastError)}`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const apiClient = new ApiClient();
