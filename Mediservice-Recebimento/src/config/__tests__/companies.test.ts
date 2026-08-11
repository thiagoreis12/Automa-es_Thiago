import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { writeFileSync, rmSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

vi.mock('@utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  loadCompanies,
  getCompanyById,
  getAllCompanies,
  getConfiguredCompanies,
} from '../companies.js';

describe('companies (loader local)', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'medi-companies-'));
    file = join(dir, 'companies.local.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function escrever(entries: unknown): void {
    writeFileSync(file, JSON.stringify(entries), 'utf-8');
  }

  it('carrega empresas do arquivo e deriva id do nome', () => {
    escrever([
      { name: 'Ortodoc', login: 'u1', password: 'p1', cnpj: '111' },
      { id: 'core', name: 'Core', login: 'u2', password: 'p2', cnpj: '222' },
    ]);

    loadCompanies(file);

    expect(getAllCompanies()).toHaveLength(2);
    expect(getCompanyById('ortodoc')?.name).toBe('Ortodoc');
    expect(getCompanyById('core')?.login).toBe('u2');
  });

  it('getConfiguredCompanies filtra por login+password preenchidos', () => {
    escrever([
      { name: 'Ortodoc', login: 'u1', password: 'p1', cnpj: '111' },
      { name: 'Sem Senha', login: 'u2', password: '', cnpj: '222' },
    ]);
    loadCompanies(file);

    const configuradas = getConfiguredCompanies();
    expect(configuradas).toHaveLength(1);
    expect(configuradas[0].id).toBe('ortodoc');
  });

  it('getCompanyById e case-insensitive e retorna null p/ inexistente', () => {
    escrever([{ name: 'Ortodoc', login: 'u', password: 'p', cnpj: '1' }]);
    loadCompanies(file);
    expect(getCompanyById('ORTODOC')?.id).toBe('ortodoc');
    expect(getCompanyById('naoexiste')).toBeNull();
  });

  it('Company tem todos os campos obrigatorios', () => {
    escrever([{ name: 'Ortodoc', login: 'u', password: 'p', cnpj: '123' }]);
    loadCompanies(file);
    const company = getCompanyById('ortodoc');
    expect(company).toHaveProperty('id');
    expect(company).toHaveProperty('name');
    expect(company).toHaveProperty('login');
    expect(company).toHaveProperty('password');
    expect(company).toHaveProperty('cnpj');
  });

  it('ignora entradas sem name', () => {
    escrever([{ login: 'u', password: 'p', cnpj: '1' }, { name: 'Core', login: 'u', password: 'p', cnpj: '2' }]);
    loadCompanies(file);
    expect(getAllCompanies()).toHaveLength(1);
  });

  it('lanca erro se o arquivo nao existir', () => {
    expect(() => loadCompanies(join(dir, 'nao-existe.json'))).toThrow(/nao encontrado/);
  });

  it('lanca erro se nao for array', () => {
    writeFileSync(file, JSON.stringify({ name: 'x' }), 'utf-8');
    expect(() => loadCompanies(file)).toThrow(/array de empresas/);
  });
});
