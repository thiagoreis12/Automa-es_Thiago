import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { writeFileSync, rmSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

vi.mock('../../utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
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
    dir = mkdtempSync(join(tmpdir(), 'porto-companies-'));
    file = join(dir, 'companies.local.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function escrever(entries: unknown): void {
    writeFileSync(file, JSON.stringify(entries), 'utf-8');
  }

  it('carrega empresas do arquivo e deriva id (sem pontos/espacos)', () => {
    escrever([
      { name: 'Clinica Core', login: 'u1', password: 'p1', providerCode: 'PC1', cnpj: '111', cnes: '900' },
      { id: 'outra', name: 'Outra', login: 'u2', password: 'p2' },
    ]);

    loadCompanies(file);

    expect(getAllCompanies()).toHaveLength(2);
    expect(getCompanyById('clinicacore')?.name).toBe('Clinica Core');
    expect(getCompanyById('clinicacore')?.providerCode).toBe('PC1');
    expect(getCompanyById('clinicacore')?.cnes).toBe('900');
    expect(getCompanyById('outra')?.login).toBe('u2');
  });

  it('formato AGRUPADO: 1 login expande em uma Company por prestador (herda login/senha)', () => {
    escrever([
      {
        login: 'u1',
        password: 'p1',
        prestadores: [
          { name: 'PROSIL', providerCode: '00020067', cnpj: '111', cnes: '900' },
          { name: 'IEP', providerCode: '00147315', cnpj: '222' },
        ],
      },
    ]);

    loadCompanies(file);

    // 2 prestadores -> 2 companies, ambas com o mesmo login/senha
    expect(getAllCompanies()).toHaveLength(2);
    const prosil = getCompanyById('prosil');
    const iep = getCompanyById('iep');
    expect(prosil?.login).toBe('u1');
    expect(prosil?.password).toBe('p1');
    expect(prosil?.providerCode).toBe('00020067');
    expect(prosil?.cnpj).toBe('111');
    expect(prosil?.cnes).toBe('900');
    expect(iep?.login).toBe('u1');
    expect(iep?.providerCode).toBe('00147315');
    expect(iep?.cnpj).toBe('222');
    // ambas passam no filtro (herdam login+senha)
    expect(getConfiguredCompanies()).toHaveLength(2);
  });

  it('formato AGRUPADO: ignora prestador sem name', () => {
    escrever([
      {
        login: 'u1',
        password: 'p1',
        prestadores: [{ providerCode: '00020067' }, { name: 'IEP', providerCode: '00147315' }],
      },
    ]);
    loadCompanies(file);
    expect(getAllCompanies()).toHaveLength(1);
    expect(getCompanyById('iep')?.providerCode).toBe('00147315');
  });

  it('getConfiguredCompanies filtra por login+password preenchidos', () => {
    escrever([
      { name: 'Core', login: 'u1', password: 'p1' },
      { name: 'Sem Senha', login: 'u2', password: '' },
    ]);
    loadCompanies(file);

    const configuradas = getConfiguredCompanies();
    expect(configuradas).toHaveLength(1);
    expect(configuradas[0].id).toBe('core');
  });

  it('getCompanyById e case-insensitive e retorna null p/ inexistente', () => {
    escrever([{ name: 'Core', login: 'u', password: 'p' }]);
    loadCompanies(file);
    expect(getCompanyById('CORE')?.id).toBe('core');
    expect(getCompanyById('naoexiste')).toBeNull();
  });

  it('ignora entradas sem name', () => {
    escrever([{ login: 'u', password: 'p' }, { name: 'Core', login: 'u', password: 'p' }]);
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
