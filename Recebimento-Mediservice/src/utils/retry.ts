import { logger } from './logger.js';

interface RetryOptions {
  maxAttempts?: number;
  delayMs?: number;
  backoffMultiplier?: number;
  context?: string;
  /** Se fornecido, apenas retenta quando retorna true para o erro. Caso contrario, lanca imediatamente. */
  shouldRetry?: (error: unknown) => boolean;
}

/**
 * Configurações padrão de retry por tipo de operação
 */
export const RETRY_CONFIG = {
  browserInit: { maxAttempts: 3, delayMs: 2000, backoffMultiplier: 2 },
  navigation: { maxAttempts: 3, delayMs: 1000, backoffMultiplier: 2 },
  login: { maxAttempts: 10, delayMs: 2000, backoffMultiplier: 1 },
  captcha: { maxAttempts: 5, delayMs: 2000, backoffMultiplier: 1 }
} as const;

/**
 * Executa uma função com retry e exponential backoff
 */
export async function retry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    maxAttempts = 3,
    delayMs = 1000,
    backoffMultiplier = 2,
    context = 'operação',
    shouldRetry,
  } = options;

  let lastError: Error | null = null;
  let currentDelay = delayMs;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      // Se shouldRetry foi fornecido e o erro nao e retentavel, lanca imediatamente
      if (shouldRetry && !shouldRetry(error)) {
        throw lastError;
      }

      if (attempt < maxAttempts) {
        const jitter = Math.random() * 500;
        const waitTime = currentDelay + jitter;

        logger.warn(
          `${context}: tentativa ${attempt}/${maxAttempts} falhou. ` +
          `Aguardando ${Math.round(waitTime)}ms...`
        );

        await sleep(waitTime);
        currentDelay *= backoffMultiplier;
      }
    }
  }

  logger.error(`${context}: todas as ${maxAttempts} tentativas falharam`);
  throw lastError;
}

/**
 * Aguarda um tempo em milissegundos
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
