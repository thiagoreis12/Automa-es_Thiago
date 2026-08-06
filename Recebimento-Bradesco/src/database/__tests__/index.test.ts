import { describe, it, expect, vi } from 'vitest';

// Mock all exports
vi.mock('../config/index.js', () => ({
  AppDataSource: { isInitialized: false }
}));

vi.mock('../entities/index.js', () => ({
  Bradesco: class Bradesco {}
}));

vi.mock('../repositories/index.js', () => ({
  BradescoRepository: class BradescoRepository {}
}));

vi.mock('../services/DatabaseService.js', () => ({
  DatabaseService: class DatabaseService {},
  databaseService: {}
}));

describe('database/index', () => {
  it('should export AppDataSource', async () => {
    const exports = await import('../index.js');
    expect(exports.AppDataSource).toBeDefined();
  });

  it('should export Recebimento-Bradesco entity', async () => {
    const exports = await import('../index.js');
    expect(exports.Bradesco).toBeDefined();
  });

  it('should export BradescoRepository', async () => {
    const exports = await import('../index.js');
    expect(exports.BradescoRepository).toBeDefined();
  });

  it('should export DatabaseService', async () => {
    const exports = await import('../index.js');
    expect(exports.DatabaseService).toBeDefined();
  });

  it('should export databaseService singleton', async () => {
    const exports = await import('../index.js');
    expect(exports.databaseService).toBeDefined();
  });
});
