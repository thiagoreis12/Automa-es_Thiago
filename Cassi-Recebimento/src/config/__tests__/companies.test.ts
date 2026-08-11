import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { writeFileSync, rmSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

vi.mock('@utils/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  loadCompanies,
  getConfiguredCompanies,
  getAllCompanies,
  getCompanyById,
} from '../companies.js';

describe('companies (loader local)', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cassi-companies-'));
    file = join(dir, 'companies.local.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function escrever(entries: unknown): void {
    writeFileSync(file, JSON.stringify(entries), 'utf-8');
  }

  it('carrega empresas do arquivo local e deriva id do nome quando ausente', () => {
    escrever([
      { name: 'Core', cnpj: '12345678000190', password: 'senha123' },
      { id: 'ortodoc', name: 'Ortodoc', cnpj: '98765432000110', password: 'abc' },
    ]);

    loadCompanies(file);

    const all = getAllCompanies();
    expect(all).toHaveLength(2);
    expect(getCompanyById('core')?.name).toBe('Core');
    expect(getCompanyById('ortodoc')?.cnpj).toBe('98765432000110');
  });

  it('getCompanyById ignora o case', () => {
    escrever([{ name: 'Core', cnpj: '1', password: 'x' }]);
    loadCompanies(file);
    expect(getCompanyById('CORE')?.id).toBe('core');
  });

  it('getCompanyById retorna null para id inexistente', () => {
    escrever([{ name: 'Core', cnpj: '1', password: 'x' }]);
    loadCompanies(file);
    expect(getCompanyById('inexistente')).toBeNull();
  });

  it('getConfiguredCompanies retorna apenas empresas com cnpj e senha', () => {
    escrever([
      { name: 'Completa', cnpj: '111', password: 'senha' },
      { name: 'SemSenha', cnpj: '222', password: '' },
      { name: 'SemCnpj', cnpj: '', password: 'senha' },
    ]);

    loadCompanies(file);

    const configuradas = getConfiguredCompanies();
    expect(configuradas.map((c) => c.name)).toEqual(['Completa']);
  });

  it('ignora entradas sem name', () => {
    escrever([{ cnpj: '1', password: 'x' }, { name: 'Core', cnpj: '2', password: 'y' }]);
    loadCompanies(file);
    expect(getAllCompanies()).toHaveLength(1);
  });

  it('lanca erro se o arquivo nao existir', () => {
    expect(() => loadCompanies(join(dir, 'nao-existe.json'))).toThrow(/nao encontrado/);
  });

  it('lanca erro se o conteudo nao for um array', () => {
    writeFileSync(file, JSON.stringify({ name: 'Core' }), 'utf-8');
    expect(() => loadCompanies(file)).toThrow(/array de empresas/);
  });

  it('lanca erro se o JSON for invalido', () => {
    writeFileSync(file, '{ invalido', 'utf-8');
    expect(() => loadCompanies(file)).toThrow(/Falha ao ler\/parsear/);
  });
});
