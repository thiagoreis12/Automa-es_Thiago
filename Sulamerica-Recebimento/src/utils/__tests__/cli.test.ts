import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writeFileSync, rmSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('cli utils', () => {
  const originalArgv = process.argv;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    process.argv = originalArgv;
  });

  describe('parseCliArgs', () => {
    it('deve retornar objeto vazio quando não há argumentos', async () => {
      process.argv = ['node', 'script.js'];

      const { parseCliArgs } = await import('../cli.js');
      const result = parseCliArgs();

      expect(result).toEqual({});
    });

    it('deve parsear --company=value corretamente', async () => {
      process.argv = ['node', 'script.js', '--company=msquirino'];

      const { parseCliArgs } = await import('../cli.js');
      const result = parseCliArgs();

      expect(result.company).toBe('msquirino');
    });

    it('deve parsear --all corretamente', async () => {
      process.argv = ['node', 'script.js', '--all'];

      const { parseCliArgs } = await import('../cli.js');
      const result = parseCliArgs();

      expect(result.all).toBe(true);
    });

    it('deve parsear múltiplos argumentos', async () => {
      process.argv = ['node', 'script.js', '--company=test', '--all'];

      const { parseCliArgs } = await import('../cli.js');
      const result = parseCliArgs();

      expect(result.company).toBe('test');
      expect(result.all).toBe(true);
    });
  });

  describe('getCompaniesFromArgs', () => {
    let dir: string;
    let file: string;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'sula-cli-'));
      file = join(dir, 'companies.local.json');
      writeFileSync(
        file,
        JSON.stringify([
          { id: 'msquirino', name: 'MSquirino', user: 'u', password: 'p', cnpj: '1' },
          { id: 'core', name: 'Core', user: 'u', password: 'p', cnpj: '2' },
        ]),
        'utf-8'
      );
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it('deve retornar array vazio quando não há argumentos', async () => {
      const { getCompaniesFromArgs } = await import('../cli.js');
      const result = getCompaniesFromArgs({});

      expect(result).toEqual([]);
    });

    it('deve retornar todas as empresas quando --all é passado', async () => {
      const { loadCompanies } = await import('../../config/companies.js');
      loadCompanies(file);
      const { getCompaniesFromArgs } = await import('../cli.js');
      const result = getCompaniesFromArgs({ all: true });

      expect(result.length).toBe(2);
    });

    it('deve retornar empresa específica quando --company é passado', async () => {
      const { loadCompanies } = await import('../../config/companies.js');
      loadCompanies(file);
      const { getCompaniesFromArgs } = await import('../cli.js');
      const result = getCompaniesFromArgs({ company: 'msquirino' });

      expect(result.length).toBe(1);
      expect(result[0].id).toBe('msquirino');
    });
  });
});
