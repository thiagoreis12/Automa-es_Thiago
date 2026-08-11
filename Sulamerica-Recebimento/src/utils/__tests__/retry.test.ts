import { describe, it, expect, vi, beforeEach } from 'vitest';
import { withRetry, sleep, simpleRetry } from '../retry.js';

// Mock do logger
vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('retry utils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('sleep', () => {
    it('deve aguardar o tempo especificado', async () => {
      const start = Date.now();
      await sleep(100);
      const elapsed = Date.now() - start;

      expect(elapsed).toBeGreaterThanOrEqual(90);
      expect(elapsed).toBeLessThan(200);
    });
  });

  describe('withRetry', () => {
    it('deve retornar resultado na primeira tentativa se sucesso', async () => {
      const fn = vi.fn().mockResolvedValue('success');

      const result = await withRetry(fn, { maxRetries: 3, baseDelay: 10 });

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('deve tentar novamente após falha', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('success');

      const result = await withRetry(fn, { maxRetries: 3, baseDelay: 10 });

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it('deve lançar erro após todas as tentativas falharem', async () => {
      const fn = vi.fn().mockRejectedValue(new Error('always fails'));

      await expect(
        withRetry(fn, { maxRetries: 3, baseDelay: 10 })
      ).rejects.toThrow('always fails');

      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('deve chamar callback onRetry a cada falha', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail1'))
        .mockRejectedValueOnce(new Error('fail2'))
        .mockResolvedValue('success');

      const onRetry = vi.fn();

      await withRetry(fn, { maxRetries: 3, baseDelay: 10, onRetry });

      expect(onRetry).toHaveBeenCalledTimes(2);
    });
  });

  describe('simpleRetry', () => {
    it('deve retornar resultado na primeira tentativa se sucesso', async () => {
      const fn = vi.fn().mockResolvedValue('success');

      const result = await simpleRetry(fn, 3, 10);

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('deve tentar novamente após falha', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('success');

      const result = await simpleRetry(fn, 3, 10);

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(2);
    });
  });
});
