import { logger } from './logger.js';

/**
 * Opcoes de configuracao do retry
 */
export interface RetryOptions {
  maxAttempts?: number;
  delayMs?: number;
  backoffMultiplier?: number;
  maxDelayMs?: number;
  context?: string;
  shouldRetry?: (error: Error) => boolean;
}

/**
 * Configuracoes padrao de retry
 */
const DEFAULT_OPTIONS: Required<Omit<RetryOptions, 'context' | 'shouldRetry'>> = {
  maxAttempts: 3,
  delayMs: 1000,
  backoffMultiplier: 2,
  maxDelayMs: 30000
};

/**
 * Utilitario de Retry com Exponential Backoff
 *
 * @param fn - Funcao assincrona a ser executada
 * @param options - Opcoes de configuracao
 * @returns Promise com o resultado da funcao
 */
export async function retry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const cfg = { ...DEFAULT_OPTIONS, ...options };
  const { maxAttempts, delayMs, backoffMultiplier, maxDelayMs, context, shouldRetry } = cfg;

  let lastError: Error | undefined;
  let currentDelay = delayMs;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      logger.debug(`[Retry] ${context || 'Operacao'} - Tentativa ${attempt}/${maxAttempts}`);

      const result = await fn();

      if (attempt > 1) {
        logger.info(`[Retry] ${context || 'Operacao'} - Sucesso na tentativa ${attempt}`);
      }

      return result;

    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      logger.warn(
        `[Retry] ${context || 'Operacao'} - Falha na tentativa ${attempt}/${maxAttempts}: ${lastError.message}`
      );

      // Se shouldRetry foi definido e retorna false, nao tentar novamente
      if (shouldRetry && !shouldRetry(lastError)) {
        logger.info(`[Retry] ${context || 'Operacao'} - Erro nao elegivel para retry, abortando`);
        break;
      }

      if (attempt === maxAttempts) {
        logger.error(`[Retry] ${context || 'Operacao'} - Todas as ${maxAttempts} tentativas falharam`);
        break;
      }

      // Calcular proximo delay com exponential backoff
      const jitter = Math.random() * 500;
      const nextDelay = Math.min(currentDelay + jitter, maxDelayMs);

      logger.info(`[Retry] Aguardando ${Math.round(nextDelay)}ms antes da proxima tentativa...`);

      await sleep(nextDelay);

      // Aplicar backoff multiplicativo
      currentDelay = Math.min(currentDelay * backoffMultiplier, maxDelayMs);
    }
  }

  throw lastError;
}

/**
 * Sleep helper
 * @param ms - Tempo em milissegundos
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
