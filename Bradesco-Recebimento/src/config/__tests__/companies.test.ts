import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const sample = JSON.stringify([
  { id: 'inepinstituto', name: 'INEP Instituto', cpf: '111', cnpj: '222', password: 'p', cdReferencia: ['919202'] },
  { name: 'Clinica Indicare', cpf: '333', cnpj: '444', password: 'q' },
  { name: 'Sem Credencial', cpf: '', cnpj: '', password: '' },
]);

// vi.hoisted garante que o mock exista antes do vi.mock hoisteado
const fsMock = vi.hoisted(() => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
}));
vi.mock('fs', () => fsMock);

import { loadCompanies, getConfiguredCompanies, getAllCompanies, getCompanyById } from '../companies';

describe('companies (loader de arquivo local)', () => {
  beforeEach(() => {
    fsMock.existsSync.mockReturnValue(true);
    fsMock.readFileSync.mockReturnValue(sample);
    loadCompanies('qualquer.json');
  });

  describe('loadCompanies', () => {
    it('lanca erro quando o arquivo nao existe', () => {
      fsMock.existsSync.mockReturnValue(false);
      expect(() => loadCompanies('inexistente.json')).toThrow(/nao encontrado/i);
    });

    it('deriva id a partir do nome quando id nao e informado', () => {
      expect(getCompanyById('clinicaindicare')).not.toBeNull();
    });
  });

  describe('getConfiguredCompanies', () => {
    it('retorna apenas empresas com credenciais completas', () => {
      const companies = getConfiguredCompanies();
      expect(companies.map((c) => c.id).sort()).toEqual(['clinicaindicare', 'inepinstituto']);
    });
  });

  describe('getAllCompanies', () => {
    it('retorna todas, mesmo sem credenciais', () => {
      expect(getAllCompanies().length).toBe(3);
    });
  });

  describe('getCompanyById', () => {
    it('busca por id', () => {
      const company = getCompanyById('inepinstituto');
      expect(company?.name).toBe('INEP Instituto');
      expect(company?.cdReferencia).toEqual(['919202']);
    });

    it('e case-insensitive', () => {
      expect(getCompanyById('INEPINSTITUTO')?.id).toBe('inepinstituto');
    });

    it('retorna null para id desconhecido', () => {
      expect(getCompanyById('desconhecido')).toBeNull();
    });

    it('cdReferencia default vazio quando ausente', () => {
      expect(getCompanyById('clinicaindicare')?.cdReferencia).toEqual([]);
    });
  });
});
