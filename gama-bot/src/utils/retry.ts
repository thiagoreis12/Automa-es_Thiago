import { logger } from './logger.js';

export interface RetryOptions {
  attempts: number;
  delayMs?: number;
  label?: string;
}

export async function retry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const { attempts, delayMs = 1000, label = 'operacao' } = options;
  let lastError: unknown;

  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      logger.warn(`Tentativa ${i}/${attempts} falhou para "${label}"`, {
        error: (error as Error)?.message,
      });
      if (i < attempts) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError;
}
