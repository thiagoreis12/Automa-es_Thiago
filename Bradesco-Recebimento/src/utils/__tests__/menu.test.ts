import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
vi.mock('./logger.js', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn()
  }
}));

// Mock readline
vi.mock('readline', () => ({
  default: {
    createInterface: vi.fn().mockReturnValue({
      question: vi.fn(),
      close: vi.fn()
    })
  }
}));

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
    vi.resetModules();

    const mockQuestion = vi.fn((prompt, callback) => {
      callback('0');
    });

    vi.mock('readline', () => ({
      default: {
        createInterface: vi.fn().mockReturnValue({
          question: mockQuestion,
          close: vi.fn()
        })
      }
    }));

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(console.log).toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('should return empty array when user selects 0 (exit)', async () => {
    vi.resetModules();

    const mockQuestion = vi.fn((prompt, callback) => {
      callback('0');
    });

    vi.mock('readline', () => ({
      default: {
        createInterface: vi.fn().mockReturnValue({
          question: mockQuestion,
          close: vi.fn()
        })
      }
    }));

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toEqual([]);
  });

  it('should return selected company when user selects valid number', async () => {
    vi.resetModules();

    const mockQuestion = vi.fn((prompt, callback) => {
      callback('1');
    });

    vi.mock('readline', () => ({
      default: {
        createInterface: vi.fn().mockReturnValue({
          question: mockQuestion,
          close: vi.fn()
        })
      }
    }));

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('company1');
  });

  it('should return all configured companies when user selects "all" option', async () => {
    vi.resetModules();

    const mockQuestion = vi.fn((prompt, callback) => {
      callback('3'); // Option for "all companies" (2 companies + 1)
    });

    vi.mock('readline', () => ({
      default: {
        createInterface: vi.fn().mockReturnValue({
          question: mockQuestion,
          close: vi.fn()
        })
      }
    }));

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toHaveLength(1);
  });

  it('should return empty array when company has no credentials', async () => {
    vi.resetModules();

    const mockQuestion = vi.fn((prompt, callback) => {
      callback('2'); // Company without credentials
    });

    vi.mock('readline', () => ({
      default: {
        createInterface: vi.fn().mockReturnValue({
          question: mockQuestion,
          close: vi.fn()
        })
      }
    }));

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toEqual([]);
  });

  it('should return empty array for invalid selection', async () => {
    vi.resetModules();

    const mockQuestion = vi.fn((prompt, callback) => {
      callback('999');
    });

    vi.mock('readline', () => ({
      default: {
        createInterface: vi.fn().mockReturnValue({
          question: mockQuestion,
          close: vi.fn()
        })
      }
    }));

    const { showCompanyMenu } = await import('../menu.js');
    const result = await showCompanyMenu();

    expect(result).toEqual([]);
  });
});
