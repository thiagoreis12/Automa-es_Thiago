import { describe, it, expect, vi } from 'vitest';
import { retry, sleep } from '../retry.js';

describe('retry', () => {
  it('deve retornar o resultado na primeira tentativa se sucesso', async () => {
    const fn = vi.fn().mockResolvedValue('success');

    const result = await retry(fn);

    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('deve tentar novamente apos falha', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValue('success');

    const result = await retry(fn, { maxAttempts: 3, delayMs: 10 });

    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('deve lancar erro apos todas tentativas falharem', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('always fail'));

    await expect(retry(fn, { maxAttempts: 3, delayMs: 10 })).rejects.toThrow('always fail');
    expect(fn).toHaveBeenCalledTimes(3);
  });
});

describe('sleep', () => {
  it('deve aguardar o tempo especificado', async () => {
    const start = Date.now();
    await sleep(50);
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(45);
    expect(elapsed).toBeLessThan(100);
  });
});
