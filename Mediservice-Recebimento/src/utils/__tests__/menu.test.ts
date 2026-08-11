import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Track mock function calls
const mockQuestion = vi.fn();
const mockClose = vi.fn();
const mockCreateInterface = vi.fn().mockReturnValue({
  question: mockQuestion,
  close: mockClose
});

// Mock readline
vi.mock('readline', () => ({
  default: {
    createInterface: () => mockCreateInterface()
  },
  createInterface: () => mockCreateInterface()
}));

// Mock companies
vi.mock('@config/companies', () => ({
  getAllCompanies: vi.fn().mockReturnValue([
    { id: 'company1', name: 'Company 1', login: 'user1', password: 'pass1', cnpj: '123' },
    { id: 'company2', name: 'Company 2', login: '', password: '', cnpj: '456' }
  ]),
  getConfiguredCompanies: vi.fn().mockReturnValue([
    { id: 'company1', name: 'Company 1', login: 'user1', password: 'pass1', cnpj: '123' }
  ])
}));

// Mock logger
vi.mock('./logger.js', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn()
  }
}));

describe('menu', () => {
  let originalConsoleLog: typeof console.log;
  let originalArgv: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    originalConsoleLog = console.log;
    console.log = vi.fn();
    originalArgv = process.argv;
    process.argv = ['node', 'script.js'];

    // Reset the mock implementation for each test
    mockCreateInterface.mockReturnValue({
      question: mockQuestion,
      close: mockClose
    });
  });

  afterEach(() => {
    console.log = originalConsoleLog;
    process.argv = originalArgv;
    vi.resetModules();
  });

  describe('showCompanyMenu', () => {
    it('should export showCompanyMenu function', async () => {
      const { showCompanyMenu } = await import('../menu.js');
      expect(typeof showCompanyMenu).toBe('function');
    });

    it('should display menu with companies', async () => {
      mockQuestion.mockImplementation((prompt: string, callback: (answer: string) => void) => {
        callback('0');
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(console.log).toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('should return empty array when user selects 0 (exit)', async () => {
      mockQuestion.mockImplementation((prompt: string, callback: (answer: string) => void) => {
        callback('0');
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toEqual([]);
    });

    it('should return selected company when user selects valid number', async () => {
      mockQuestion.mockImplementation((prompt: string, callback: (answer: string) => void) => {
        callback('1');
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('company1');
    });

    it('should return all configured companies when user selects "all" option', async () => {
      mockQuestion.mockImplementation((prompt: string, callback: (answer: string) => void) => {
        callback('3'); // Option for "all companies" (2 companies + 1)
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toHaveLength(1);
    });

    it('should return empty array when company has no credentials', async () => {
      mockQuestion.mockImplementation((prompt: string, callback: (answer: string) => void) => {
        callback('2'); // Company without credentials
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toEqual([]);
    });

    it('should return empty array for invalid selection', async () => {
      mockQuestion.mockImplementation((prompt: string, callback: (answer: string) => void) => {
        callback('999');
      });

      const { showCompanyMenu } = await import('../menu.js');
      const result = await showCompanyMenu();

      expect(result).toEqual([]);
    });
  });

  describe('parseCliArgs', () => {
    it('should export parseCliArgs function', async () => {
      const { parseCliArgs } = await import('../menu.js');
      expect(typeof parseCliArgs).toBe('function');
    });

    it('should return null when no args provided', async () => {
      process.argv = ['node', 'script.js'];

      const { parseCliArgs } = await import('../menu.js');
      const result = parseCliArgs();

      expect(result).toBeNull();
    });

    it('should return all companies for --all flag', async () => {
      process.argv = ['node', 'script.js', '--all'];

      const { parseCliArgs } = await import('../menu.js');
      const result = parseCliArgs();

      expect(result).not.toBeNull();
      expect(result!.length).toBeGreaterThan(0);
    });

    it('should return all companies for -a flag', async () => {
      process.argv = ['node', 'script.js', '-a'];

      const { parseCliArgs } = await import('../menu.js');
      const result = parseCliArgs();

      expect(result).not.toBeNull();
    });

    it('should filter companies by --company= flag', async () => {
      process.argv = ['node', 'script.js', '--company=company1'];

      const { parseCliArgs } = await import('../menu.js');
      const result = parseCliArgs();

      expect(result).not.toBeNull();
      expect(result!.length).toBe(1);
      expect(result![0].id).toBe('company1');
    });

    it('should filter companies by -c= flag', async () => {
      process.argv = ['node', 'script.js', '-c=company1'];

      const { parseCliArgs } = await import('../menu.js');
      const result = parseCliArgs();

      expect(result).not.toBeNull();
    });

    it('should find company by id in args', async () => {
      process.argv = ['node', 'script.js', 'company1'];

      const { parseCliArgs } = await import('../menu.js');
      const result = parseCliArgs();

      expect(result).not.toBeNull();
      expect(result!.length).toBe(1);
    });

    it('should return null for unknown company id', async () => {
      process.argv = ['node', 'script.js', 'unknown'];

      const { parseCliArgs } = await import('../menu.js');
      const result = parseCliArgs();

      expect(result).toBeNull();
    });
  });
});
