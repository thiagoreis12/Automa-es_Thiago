import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock readline - usando estrutura que funciona com default import
const mockQuestion = vi.fn();
const mockClose = vi.fn();
const mockCreateInterface = vi.fn(() => ({
  question: mockQuestion,
  close: mockClose,
}));

vi.mock('readline', () => ({
  default: {
    createInterface: mockCreateInterface,
  },
  createInterface: mockCreateInterface,
}));

// Mock companies
vi.mock('@config/companies.js', () => ({
  getAllCompanies: vi.fn().mockReturnValue([
    { id: 'ortodoc', name: 'Ortodoc', cnpj: '12345678000190', password: 'senha123' },
    { id: 'core', name: 'Core', cnpj: '', password: '' },
  ]),
  getConfiguredCompanies: vi.fn().mockReturnValue([
    { id: 'ortodoc', name: 'Ortodoc', cnpj: '12345678000190', password: 'senha123' },
  ]),
}));

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('showCompanyMenu', () => {
    it('deve exportar funcao showCompanyMenu', async () => {
      const { showCompanyMenu } = await import('../menu.js');

      expect(typeof showCompanyMenu).toBe('function');
    });

    it('deve retornar array vazio quando usuario escolhe sair', async () => {
      mockQuestion.mockImplementation((text: string, callback: (answer: string) => void) => {
        callback('0');
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toEqual([]);
    });

    it('deve retornar empresa selecionada', async () => {
      mockQuestion.mockImplementation((text: string, callback: (answer: string) => void) => {
        callback('1');
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('ortodoc');
    });

    it('deve retornar todas as empresas configuradas', async () => {
      mockQuestion.mockImplementation((text: string, callback: (answer: string) => void) => {
        callback('3'); // Opcao "Todas as empresas" (2 empresas + 1)
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toHaveLength(1); // Apenas 1 empresa configurada
    });

    it('deve retornar array vazio para empresa sem credenciais', async () => {
      mockQuestion.mockImplementation((text: string, callback: (answer: string) => void) => {
        callback('2'); // Core (sem credenciais)
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toEqual([]);
    });

    it('deve retornar array vazio para opcao invalida', async () => {
      mockQuestion.mockImplementation((text: string, callback: (answer: string) => void) => {
        callback('99');
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toEqual([]);
    });

    it('deve fechar readline interface apos selecao', async () => {
      mockQuestion.mockImplementation((text: string, callback: (answer: string) => void) => {
        callback('1');
      });

      const { showCompanyMenu } = await import('../menu.js');
      await showCompanyMenu();

      expect(mockClose).toHaveBeenCalled();
    });

    it('deve exibir menu no console', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      mockQuestion.mockImplementation((text: string, callback: (answer: string) => void) => {
        callback('0');
      });

      const { showCompanyMenu } = await import('../menu.js');
      await showCompanyMenu();

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });
});
