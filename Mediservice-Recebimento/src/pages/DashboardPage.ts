import type { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import { mediserviceApi } from '@services/MediserviceApi';

interface CapturedTokens {
  bearerToken: string | null;
  apiKey: string | null;
}

/**
 * Page Object para área logada do Mediservice-Recebimento
 */
export class DashboardPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  private tokenHandler: ((request: { url: () => string; headers: () => Record<string, string> }) => void) | null = null;
  private capturedTokens: CapturedTokens = { bearerToken: null, apiKey: null };

  /**
   * Inicia captura de tokens (chamar logo após login)
   */
  startTokenCapture(): void {
    logger.info('Iniciando captura de tokens...');

    this.tokenHandler = (request) => {
      const url = request.url();

      if (url.includes('ssaude.bradescoseguros.com.br') || url.includes('MediServiceWSCorporativo')) {
        const headers = request.headers();

        if (headers['authorization'] && headers['authorization'].startsWith('Bearer ')) {
          this.capturedTokens.bearerToken = headers['authorization'].replace('Bearer ', '');
          logger.debug('Bearer token capturado!');
        }

        const apiKeyMatch = url.match(/x-api-key=([^&]+)/);
        if (apiKeyMatch) {
          this.capturedTokens.apiKey = apiKeyMatch[1];
          logger.debug('API key capturada!');
        }

        if (this.capturedTokens.bearerToken && this.capturedTokens.apiKey) {
          mediserviceApi.setTokens(this.capturedTokens.bearerToken, this.capturedTokens.apiKey);
        }
      }
    };

    this.page.on('request', this.tokenHandler);
  }

  /**
   * Retorna tokens capturados
   */
  getCapturedTokens(): CapturedTokens {
    return this.capturedTokens;
  }

  /**
   * Navega para Demonstrativo de Análise de Conta Médica (via URL direta)
   */
  async navigateToDemonstrativoAnalise(): Promise<void> {
    logger.info('Navegando para Demonstrativo de Análise de Conta Médica...');
    // domcontentloaded (NAO networkidle): o portal mantem conexoes abertas e o
    // networkidle nunca assenta -> timeout 30s (perdia a 1a competencia da
    // varredura mes a mes). O getIframe() ja espera o iframe/form renderizar.
    await this.page.goto('https://www.mediservice.com.br/wps/portal/mediservice/mediservice/arealogada/credenciado/extratos/demonstrativo_de_analise_de_conta_medica', {
      waitUntil: 'domcontentloaded',
      timeout: config.browser.portalNavTimeout
    });
    logger.info('Navegou para Demonstrativo de Análise de Conta Médica');
  }

  /**
   * Navega para Demonstrativo de Pagamento (via URL direta)
   */
  async navigateToDemonstrativoPagamento(): Promise<void> {
    logger.info('Navegando para Demonstrativo de Pagamento...');
    // domcontentloaded (NAO networkidle) — mesmo motivo do metodo acima; o
    // gerarDemonstrativoPagamentoXML ja espera o form Angular (mm/aaaa).
    await this.page.goto('https://www.mediservice.com.br/wps/portal/mediservice/mediservice/arealogada/credenciado/extratos/demonstrativo_pagamento_medico', {
      waitUntil: 'domcontentloaded',
      timeout: config.browser.portalNavTimeout
    });
    logger.info('Navegou para Demonstrativo de Pagamento');
  }
}
