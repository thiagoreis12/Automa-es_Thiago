import logger from './logger.js';

export interface RetryConfig {
  maxAttempts: number;
  delayMs: number;
  backoffMultiplier: number;
  maxDelayMs: number;
}

export const RETRY_CONFIG = {
  browserInit: {
    maxAttempts: 3,
    delayMs: 2000,
    backoffMultiplier: 2,
    maxDelayMs: 10000
  },
  navigation: {
    maxAttempts: 3,
    delayMs: 1000,
    backoffMultiplier: 2,
    maxDelayMs: 5000
  },
  login: {
    maxAttempts: 5,
    delayMs: 15000,
    backoffMultiplier: 1,
    maxDelayMs: 15000
  },
  api: {
    maxAttempts: 3,
    delayMs: 1000,
    backoffMultiplier: 2,
    maxDelayMs: 8000
  }
} as const;

export async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  config: RetryConfig,
  operationName: string
): Promise<T> {
  let lastError: Error | null = null;
  let currentDelay = config.delayMs;

  for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
    try {
      logger.debug(`${operationName}: Attempt ${attempt}/${config.maxAttempts}`);
      const result = await fn();
      if (attempt > 1) {
        logger.info(`${operationName}: Success on attempt ${attempt}`);
      }
      return result;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      logger.warn(
        `${operationName}: Attempt ${attempt}/${config.maxAttempts} failed - ${lastError.message}`
      );

      if (attempt < config.maxAttempts) {
        const jitter = Math.random() * 500;
        const waitTime = Math.min(currentDelay + jitter, config.maxDelayMs);
        logger.debug(`${operationName}: Waiting ${Math.round(waitTime)}ms before retry`);
        await sleep(waitTime);
        currentDelay *= config.backoffMultiplier;
      }
    }
  }

  throw new Error(
    `${operationName}: Failed after ${config.maxAttempts} attempts. Last error: ${lastError?.message}`
  );
}

export function humanDelay(baseMs: number = 300, jitterMs: number = 200): Promise<void> {
  const delay = baseMs + Math.random() * jitterMs;
  return sleep(delay);
}
