import { config } from '../config';
import { logger } from '@utils/logger';

interface CreateTaskResponse {
  errorId: number;
  errorCode?: string;
  errorDescription?: string;
  taskId?: string;
}

interface TaskResultResponse {
  errorId: number;
  errorCode?: string;
  errorDescription?: string;
  status: 'idle' | 'processing' | 'ready' | 'failed';
  solution?: {
    gRecaptchaResponse: string;
  };
}

/**
 * Servico para resolver reCAPTCHA usando Capsolver API
 */
class CaptchaSolver {
  private readonly apiKey: string;
  private readonly apiUrl: string;

  constructor() {
    this.apiKey = config.capsolver.apiKey;
    this.apiUrl = config.capsolver.apiUrl;
  }

  /**
   * Resolve reCAPTCHA v2 invisivel
   */
  async solveRecaptchaV2(websiteUrl: string, siteKey: string, isInvisible: boolean = true): Promise<string | null> {
    if (!this.apiKey) {
      logger.error('CAPSOLVER_API nao configurada no .env');
      return null;
    }

    try {
      logger.info('Iniciando resolucao do reCAPTCHA...');

      // Criar task
      const taskId = await this.createTask(websiteUrl, siteKey, isInvisible);
      if (!taskId) {
        logger.error('Falha ao criar task no Capsolver');
        return null;
      }

      logger.info(`Task criada: ${taskId}`);

      // Aguardar resultado
      const token = await this.waitForResult(taskId);
      if (!token) {
        logger.error('Falha ao obter token do reCAPTCHA');
        return null;
      }

      logger.info('reCAPTCHA resolvido com sucesso!');
      return token;

    } catch (error) {
      logger.error(`Erro ao resolver reCAPTCHA: ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }

  /**
   * Cria uma task no Capsolver
   */
  private async createTask(websiteUrl: string, siteKey: string, isInvisible: boolean): Promise<string | null> {
    const payload = {
      clientKey: this.apiKey,
      task: {
        type: 'ReCaptchaV2TaskProxyLess',
        websiteURL: websiteUrl,
        websiteKey: siteKey,
        isInvisible
      }
    };

    const response = await fetch(`${this.apiUrl}/createTask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data: CreateTaskResponse = await response.json();

    if (data.errorId !== 0) {
      logger.error(`Capsolver error: ${data.errorCode} - ${data.errorDescription}`);
      return null;
    }

    return data.taskId || null;
  }

  /**
   * Aguarda o resultado da task com polling
   */
  private async waitForResult(taskId: string, maxAttempts: number = 120): Promise<string | null> {
    const payload = {
      clientKey: this.apiKey,
      taskId
    };

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      // Aguardar 1 segundo entre tentativas
      await new Promise(resolve => setTimeout(resolve, 1000));

      const response = await fetch(`${this.apiUrl}/getTaskResult`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data: TaskResultResponse = await response.json();

      if (data.errorId !== 0) {
        logger.error(`Capsolver error: ${data.errorCode} - ${data.errorDescription}`);
        return null;
      }

      if (data.status === 'ready' && data.solution) {
        return data.solution.gRecaptchaResponse;
      }

      if (data.status === 'failed') {
        logger.error('Task falhou no Capsolver');
        return null;
      }

      // Ainda processando
      if (attempt % 5 === 0) {
        logger.info(`Aguardando resolucao do reCAPTCHA... (${attempt}s)`);
      }
    }

    logger.error('Timeout ao aguardar resolucao do reCAPTCHA');
    return null;
  }
}

export const captchaSolver = new CaptchaSolver();
