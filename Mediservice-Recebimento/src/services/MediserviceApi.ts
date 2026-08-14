import axios, { type AxiosInstance } from 'axios';
import { logger } from '@utils/logger';

/**
 * Cliente API para Mediservice-Recebimento
 */
export class MediserviceApi {
  private readonly client: AxiosInstance;
  private bearerToken: string | null = null;
  private apiKey: string | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: 'https://ssaude.bradescoseguros.com.br/V2/MediServiceWSCorporativo/api/v1',
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Origin': 'https://www.mediservice.com.br',
        'Referer': 'https://www.mediservice.com.br/'
      }
    });
  }

  /**
   * Define o token Bearer para autenticação
   */
  setTokens(bearerToken: string, apiKey: string): void {
    const isFirstTime = !this.bearerToken && !this.apiKey;

    this.bearerToken = bearerToken;
    this.apiKey = apiKey;

    this.client.defaults.headers.common['Authorization'] = `Bearer ${bearerToken}`;

    if (isFirstTime) {
      logger.debug('Tokens de autenticação configurados na API');
    }
  }

  getApiKey(): string | null {
    return this.apiKey;
  }
}

export const mediserviceApi = new MediserviceApi();
