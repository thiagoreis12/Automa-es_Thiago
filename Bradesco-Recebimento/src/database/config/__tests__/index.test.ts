import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock typeorm
// Precisa ser classe: o codigo faz `new DataSource(...)` e uma arrow function
// nao serve de construtor.
vi.mock('typeorm', () => ({
  DataSource: class DataSourceMock {
    isInitialized = false;
    async initialize(): Promise<this> {
      this.isInitialized = true;
      return this;
    }
    async destroy(): Promise<void> {
      this.isInitialized = false;
    }
    getRepository(): Record<string, never> {
      return {};
    }
  }
}));

// Mock entities
vi.mock('../../entities/index.js', () => ({
  Bradesco: class Bradesco {},
  Glosa: class Glosa {}
}));

describe('database/config', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('getAppDataSource', () => {
    it('should create DataSource with environment variables', async () => {
      process.env.DB_HOST = 'localhost';
      process.env.DB_PORT = '5432';
      process.env.DB_USER = 'testuser';
      process.env.DB_PASSWORD = 'testpass';
      process.env.DB_NAME = 'testdb';

      const { getAppDataSource } = await import('../index.js');
      const dataSource = getAppDataSource();

      expect(dataSource).toBeDefined();
    });

    it('should return same instance on multiple calls', async () => {
      const { getAppDataSource } = await import('../index.js');
      const ds1 = getAppDataSource();
      const ds2 = getAppDataSource();

      expect(ds1).toBe(ds2);
    });
  });

  describe('AppDataSource', () => {
    it('should export AppDataSource object', async () => {
      const { AppDataSource } = await import('../index.js');

      expect(AppDataSource).toBeDefined();
      expect(typeof AppDataSource.initialize).toBe('function');
      expect(typeof AppDataSource.destroy).toBe('function');
      expect(typeof AppDataSource.getRepository).toBe('function');
    });

    it('should have isInitialized property', async () => {
      const { AppDataSource } = await import('../index.js');
      expect(typeof AppDataSource.isInitialized).toBe('boolean');
    });

    it('should initialize DataSource', async () => {
      const { AppDataSource } = await import('../index.js');
      await expect(AppDataSource.initialize()).resolves.toBeDefined();
    });

    it('should destroy DataSource', async () => {
      const { AppDataSource } = await import('../index.js');
      await expect(AppDataSource.destroy()).resolves.not.toThrow();
    });

    it('should get repository', async () => {
      const { AppDataSource, Bradesco } = await import('../index.js');
      const repo = AppDataSource.getRepository(Bradesco);
      expect(repo).toBeDefined();
    });
  });
});
