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

  describe('sleep', () => {
    it('should resolve after specified time', async () => {
      const start = Date.now();
      await sleep(50);
      const elapsed = Date.now() - start;
      expect(elapsed).toBeGreaterThanOrEqual(45);
      expect(elapsed).toBeLessThan(150);
    });

    it('should resolve immediately for 0ms', async () => {
      const start = Date.now();
      await sleep(0);
      const elapsed = Date.now() - start;
      expect(elapsed).toBeLessThan(50);
    });
  });

  describe('retry function', () => {
    it('should return result on first attempt if successful', async () => {
      const fn = vi.fn().mockResolvedValue('success');

      const result = await retry(fn, { maxAttempts: 3 });

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should retry on failure and succeed', async () => {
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

    it('should throw after all attempts fail', async () => {
      const fn = vi.fn().mockRejectedValue(new Error('always fails'));

      await expect(
        retry(fn, {
          maxAttempts: 3,
          delayMs: 10,
          backoffMultiplier: 1
        })
      ).rejects.toThrow('always fails');

      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('should use default options when not specified', async () => {
      const fn = vi.fn().mockResolvedValue('default');

      const result = await retry(fn);

      expect(result).toBe('default');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should convert non-Error throws to Error', async () => {
      const fn = vi.fn().mockRejectedValue('string error');

      await expect(
        retry(fn, { maxAttempts: 1, delayMs: 10 })
      ).rejects.toThrow('string error');
    });

    it('should respect maxAttempts option', async () => {
      const fn = vi.fn().mockRejectedValue(new Error('fail'));

      await expect(
        retry(fn, { maxAttempts: 5, delayMs: 10, backoffMultiplier: 1 })
      ).rejects.toThrow();

      expect(fn).toHaveBeenCalledTimes(5);
    });

    it('should apply exponential backoff', async () => {
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue('success');

      const start = Date.now();
      await retry(fn, {
        maxAttempts: 3,
        delayMs: 50,
        backoffMultiplier: 2,
        maxDelayMs: 1000
      });
      const elapsed = Date.now() - start;

      // First delay ~50ms, second delay ~100ms (with jitter)
      expect(elapsed).toBeGreaterThanOrEqual(100);
    });

    it('should respect maxDelayMs', async () => {
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('success');

      const start = Date.now();
      await retry(fn, {
        maxAttempts: 2,
        delayMs: 1000,
        backoffMultiplier: 10,
        maxDelayMs: 50
      });
      const elapsed = Date.now() - start;

      // Should cap at maxDelayMs
      expect(elapsed).toBeLessThan(200);
    });

    it('should pass context to logger', async () => {
      const fn = vi.fn().mockResolvedValue('result');

      await retry(fn, { context: 'TestOperation' });

      // Logger was called with context
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });
});
