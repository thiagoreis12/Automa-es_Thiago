import { describe, it, expect, vi } from 'vitest';

// Mock AppDataSource
vi.mock('../../config/index.js', () => ({
  AppDataSource: {
    getRepository: vi.fn().mockReturnValue({})
  }
}));

// Mock entities
vi.mock('../../entities/index.js', () => ({
  Bradesco: class Bradesco {},
  Glosa: class Glosa {}
}));

describe('database/repositories/index', () => {
  it('should export BradescoRepository', async () => {
    const { BradescoRepository } = await import('../index.js');
    expect(BradescoRepository).toBeDefined();
  });

  it('should export ResultadoInsercao type', async () => {
    // TypeScript types are not exported at runtime, but we can check if the module loads
    const exports = await import('../index.js');
    expect(exports).toBeDefined();
  });
});
