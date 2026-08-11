import { describe, it, expect, vi, beforeEach } from 'vitest';
import { retry, sleep } from '../retry.js';

// Mock do logger
vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('retry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return result on first attempt if successful', async () => {
    const fn = vi.fn().mockResolvedValue('success');

    const result = await retry(fn, { maxAttempts: 3 });

    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should retry on failure and succeed eventually', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('fail 1'))
      .mockRejectedValueOnce(new Error('fail 2'))
      .mockResolvedValue('success');

    const result = await retry(fn, {
      maxAttempts: 3,
      delayMs: 10,
      backoffMultiplier: 1
    });

    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('should throw after max attempts exhausted', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('always fails'));

    await expect(
      retry(fn, { maxAttempts: 3, delayMs: 10 })
    ).rejects.toThrow('always fails');

    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('should use default options if not provided', async () => {
    const fn = vi.fn().mockResolvedValue('ok');

    const result = await retry(fn);

    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should convert non-Error to Error', async () => {
    const fn = vi.fn().mockRejectedValue('string error');

    await expect(
      retry(fn, { maxAttempts: 1 })
    ).rejects.toThrow('string error');
  });
});

describe('sleep', () => {
  it('should resolve after specified time', async () => {
    const start = Date.now();
    await sleep(50);
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(45);
    expect(elapsed).toBeLessThan(100);
  });
});
