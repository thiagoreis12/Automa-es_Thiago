import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Page } from 'playwright';

// Mock performLogin como variável controlável
let mockPerformLogin = vi.fn().mockResolvedValue(true);

// Mock LoginPage como classe
class MockLoginPage {
  page: any;

  constructor(page: any) {
    this.page = page;
  }

  get performLogin() {
    return mockPerformLogin;
  }
}

vi.mock('@pages/LoginPage.js', () => ({
  LoginPage: MockLoginPage,
}));

vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('@utils/retry.js', () => ({
  retry: vi.fn((fn) => fn()),
  sleep: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@browser/BrowserManager.js', () => ({
  browserManager: {
    screenshot: vi.fn().mockResolvedValue('/path/to/screenshot.png'),
  },
}));

describe('LoginService', () => {
  let mockPage: Page;
  let mockCompany: any;

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mockPerformLogin
    mockPerformLogin = vi.fn().mockResolvedValue(true);

    mockPage = {
      reload: vi.fn().mockResolvedValue(undefined),
    } as unknown as Page;

    mockCompany = {
      id: 'ortodoc',
      name: 'Ortodoc',
      cnpj: '12345678000190',
      password: 'senha123',
    };
  });

  describe('constructor', () => {
    it('deve criar instancia do LoginService', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage);

      expect(service).toBeDefined();
    });

    it('deve aceitar maxAttempts customizado', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage, 5);

      expect(service).toBeDefined();
    });
  });

  describe('login', () => {
    it('deve executar login com sucesso', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage);

      const result = await service.login(mockCompany);

      expect(result).toBe(true);
    });

    it('deve capturar screenshot apos login bem sucedido', async () => {
      const { LoginService } = await import('../LoginService.js');
      const { browserManager } = await import('@browser/BrowserManager.js');

      const service = new LoginService(mockPage);
      await service.login(mockCompany);

      expect(browserManager.screenshot).toHaveBeenCalledWith(
        expect.stringContaining('login-success')
      );
    });

    it('deve lancar erro quando login falha', async () => {
      mockPerformLogin = vi.fn().mockResolvedValue(false);

      const { retry } = await import('@utils/retry.js');
      (retry as any).mockImplementationOnce(async (fn: () => Promise<any>) => {
        const result = await fn();
        if (!result) throw new Error('Login falhou');
        return result;
      });

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage);

      await expect(service.login(mockCompany)).rejects.toThrow('Login falhou');
    });
  });

  describe('loginWithRetry', () => {
    it('deve tentar login multiplas vezes', async () => {
      mockPerformLogin = vi.fn()
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage, 3);

      const result = await service.loginWithRetry(mockCompany);

      expect(result).toBe(true);
    });

    it('deve recarregar pagina entre tentativas', async () => {
      mockPerformLogin = vi.fn()
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage, 3);

      await service.loginWithRetry(mockCompany);

      expect(mockPage.reload).toHaveBeenCalled();
    });

    it('deve retornar false apos esgotar tentativas', async () => {
      mockPerformLogin = vi.fn().mockResolvedValue(false);

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage, 2);

      const result = await service.loginWithRetry(mockCompany);

      expect(result).toBe(false);
    });

    it('deve lidar com excecoes durante login', async () => {
      mockPerformLogin = vi.fn().mockRejectedValue(new Error('Network error'));

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage, 2);

      const result = await service.loginWithRetry(mockCompany);

      expect(result).toBe(false);
    });
  });
});
