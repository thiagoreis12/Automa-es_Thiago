/**
 * Utilitario para capturar o nroControle (GUID de sessao) do portal Bradesco.
 *
 * O portal envia esse token nas requisicoes apos o login (POST da home
 * `novaHomeSaudeReferenciado.do`, filtro.do, etc.) e ele e OBRIGATORIO para
 * montar a URL de download do XML TISS (`obterCMXML.do?...&numeroControle=...`).
 *
 * Como o valor nao esta acessivel por um seletor fixo, a estrategia mais robusta
 * e observar as requisicoes da pagina e extrair o token da URL/postData.
 */

import type { Page } from 'playwright';
import { logger } from './logger';

// Aceita nroControle | NroControle | numeroControle = <hex/alfanumerico longo>
const NRO_CONTROLE_REGEX = /n(?:ro|umero)controle=([a-z0-9]{16,})/i;

/**
 * Decodifica com seguranca (beacons de telemetria tem `%` soltos que quebram
 * decodeURIComponent). Se falhar, retorna a string original.
 */
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Extrai o nroControle de um texto (URL ou corpo de requisicao).
 * Funcao pura — testavel isoladamente.
 */
export function extractNumeroControle(text: string): string | null {
  if (!text) return null;
  const decoded = safeDecode(text);
  const match = decoded.match(NRO_CONTROLE_REGEX);
  return match ? match[1] : null;
}

/**
 * Observa as requisicoes de uma pagina e guarda o primeiro nroControle visto.
 * Wire-up: instanciar logo apos abrir a pagina, antes do login/navegacao.
 */
export class NumeroControleCapture {
  private valor: string | null = null;

  constructor(page: Page) {
    page.on('request', (request) => {
      if (this.valor) return;
      const found =
        extractNumeroControle(request.url()) ||
        extractNumeroControle(request.postData() || '');
      if (found) {
        this.valor = found;
        logger.info(`nroControle capturado: ${found}`);
      }
    });
  }

  get(): string | null {
    return this.valor;
  }
}
