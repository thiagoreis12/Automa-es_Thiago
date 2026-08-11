import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getCompanyArg, isDevelopment } from '../cli.js';

describe('cli', () => {
  const originalArgv = process.argv;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.argv = ['node', 'index.js'];
  });

  afterEach(() => {
    process.argv = originalArgv;
    process.env.NODE_ENV = originalEnv;
  });

  describe('getCompanyArg', () => {
    it('deve retornar null se nenhum argumento for passado', () => {
      expect(getCompanyArg()).toBeNull();
    });

    it('deve retornar o valor do argumento --company=', () => {
      process.argv = ['node', 'index.js', '--company=empresa1'];
      expect(getCompanyArg()).toBe('empresa1');
    });

    it('deve retornar o valor do argumento --company separado', () => {
      process.argv = ['node', 'index.js', '--company', 'empresa2'];
      expect(getCompanyArg()).toBe('empresa2');
    });

    it('deve retornar o valor do argumento -c', () => {
      process.argv = ['node', 'index.js', '-c', 'empresa3'];
      expect(getCompanyArg()).toBe('empresa3');
    });
  });

  describe('isDevelopment', () => {
    it('deve retornar true quando NODE_ENV nao for production', () => {
      process.env.NODE_ENV = 'development';
      expect(isDevelopment()).toBe(true);
    });

    it('deve retornar false quando NODE_ENV for production', () => {
      process.env.NODE_ENV = 'production';
      expect(isDevelopment()).toBe(false);
    });
  });
});
