import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { writeFileSync, rmSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

vi.mock('../../utils/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { loadCompanies, getCompany, getAllCompanies, companies } from '../companies.js';

describe('companies (loader local)', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sula-companies-'));
    file = join(dir, 'companies.local.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function escrever(entries: unknown): void {
    writeFileSync(file, JSON.stringify(entries), 'utf-8');
  }

  it('carrega empresas do arquivo, normaliza name p/ maiusculo e deriva id', () => {
    escrever([
      { name: 'Core', user: 'u1', password: 'p1', cnpj: '111', code: 'C1' },
      { id: 'outra', name: 'Outra Clinica', user: 'u2', password: 'p2', cnpj: '222' },
    ]);

    loadCompanies(file);

    expect(getAllCompanies()).toHaveLength(2);
    expect(getCompany('core')?.name).toBe('CORE');
    expect(getCompany('core')?.code).toBe('C1');
    expect(getCompany('outra')?.user).toBe('u2');
    expect(companies.has('core')).toBe(true);
  });

  it('id derivado remove pontos e espacos', () => {
    escrever([{ name: 'M. Squirino', user: 'u', password: 'p', cnpj: '1' }]);
    loadCompanies(file);
    expect(getCompany('msquirino')?.name).toBe('M. SQUIRINO');
  });

  it('getCompany retorna undefined para id inexistente', () => {
    escrever([{ name: 'Core', user: 'u', password: 'p', cnpj: '1' }]);
    loadCompanies(file);
    expect(getCompany('naoexiste')).toBeUndefined();
  });

  it('ignora entradas sem name', () => {
    escrever([{ user: 'u', password: 'p', cnpj: '1' }, { name: 'Core', user: 'u', password: 'p', cnpj: '2' }]);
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
