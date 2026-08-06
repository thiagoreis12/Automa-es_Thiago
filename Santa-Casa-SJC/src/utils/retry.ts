import { logger } from './logger.js';

export interface RetryOptions {
  maxAttempts?: number;
  delayMs?: number;
  backoffMultiplier?: number;
  maxDelayMs?: number;
  context?: string;
}

const DEFAULT_OPTIONS = {
  maxAttempts: 3,
  delayMs: 1000,
  backoffMultiplier: 2,
  maxDelayMs: 30000,
};

export async function retry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const context = opts.context ? `[${opts.context}] ` : '';

  let lastError: Error | undefined;
  let delay = opts.delayMs;

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt === opts.maxAttempts) {
        logger.error(`${context}Falha apos ${opts.maxAttempts} tentativas: ${lastError.message}`);
        throw lastError;
      }

      const waitTime = Math.min(delay + Math.random() * 500, opts.maxDelayMs);
      logger.warn(`${context}Tentativa ${attempt}/${opts.maxAttempts} falhou. Aguardando ${Math.round(waitTime)}ms...`);
      await sleep(waitTime);
      delay *= opts.backoffMultiplier;
    }
  }

  throw lastError;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sanitizeForFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();
}
