import { describe, it, expect } from 'vitest';

describe('database/entities/index', () => {
  it('should export Recebimento-Bradesco entity', async () => {
    const { Bradesco } = await import('../index.js');
    expect(Bradesco).toBeDefined();
  });
});
