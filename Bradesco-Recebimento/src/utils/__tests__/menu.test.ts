import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// vi.mock e icado para o topo do arquivo, entao o mock do readline precisa ser
// unico e declarado via vi.hoisted. Cada teste so troca a resposta digitada.
const { mockQuestion } = vi.hoisted(() => ({ mockQuestion: vi.fn() }));

// Mock companies
vi.mock('../../config/companies.js', () => ({
  getAllCompanies: vi.fn().mockReturnValue([
    { id: 'company1', name: 'Company 1', cpf: '123', cnpj: '456', password: 'pass' },
    { id: 'company2', name: 'Company 2', cpf: '', cnpj: '', password: '' }
  ]),
  getConfiguredCompanies: vi.fn().mockReturnValue([
    { id: 'company1', name: 'Company 1', cpf: '123', cnpj: '456', password: 'pass' }
  ])
}));

// Mock logger
vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn()
  }
}));

// Mock readline
vi.mock('readline', () => ({
  default: {
    createInterface: vi.fn(() => ({
      question: mockQuestion,
      close: vi.fn()
    }))
  }
}));

/** Simula o usuario digitando `resposta` no prompt do menu. */
function responder(resposta: string): void {
  mockQuestion.mockImplementation((_prompt: string, callback: (answer: string) => void) => {
    callback(resposta);
  });
}

describe('menu', () => {
  let originalConsoleLog: typeof console.log;

  beforeEach(() => {
    vi.clearAllMocks();
    originalConsoleLog = console.log;
    console.log = vi.fn();
  });

  afterEach(() => {
    console.log = originalConsoleLog;
  });

  it('should export showCompanyMenu function', async () => {
    const { showCompanyMenu } = await import('../menu.js');
    expect(typeof showCompanyMenu).toBe('function');
  });

  it('should display menu with companies', async () => {
    responder('0');

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(console.log).toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('should return empty array when user selects 0 (exit)', async () => {
    responder('0');

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toEqual([]);
  });

  it('should return selected company when user selects valid number', async () => {
    responder('1');

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('company1');
  });

  it('should return all configured companies when user selects "all" option', async () => {
    responder('3'); // 2 empresas + 1 = opcao "todas"

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toHaveLength(1);
  });

  it('should return empty array when company has no credentials', async () => {
    responder('2'); // Company 2 nao tem credenciais

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toEqual([]);
  });

  it('should return empty array for invalid selection', async () => {
    responder('999');

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toEqual([]);
  });
});
