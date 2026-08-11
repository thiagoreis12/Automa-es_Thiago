import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Page } from 'playwright';

// Mock do config
vi.mock('../../config/index.js', () => ({
  config: {
    browser: {
      timeout: 30000,
    },
    paths: {
      screenshots: '/tmp/screenshots',
      logs: '/tmp/logs',
    },
    log: {
      level: 'info',
    },
  },
}));

// Mock do logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  createCompanyLogger: vi.fn().mockReturnValue({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Mock do BrowserManager
vi.mock('../../browser/BrowserManager.js', () => ({
  browserManager: {
    takeScreenshot: vi.fn().mockResolvedValue('/tmp/screenshot.png'),
  },
}));

// Mock do retry para evitar delays
vi.mock('../../utils/retry.js', () => ({
  sleep: vi.fn().mockResolvedValue(undefined),
  withRetry: vi.fn(),
  simpleRetry: vi.fn(),
}));

describe('LoginService', () => {
  let mockPage: Page;

  beforeEach(() => {
    vi.clearAllMocks();

    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      type: vi.fn().mockResolvedValue(undefined),
      textContent: vi.fn().mockResolvedValue(''),
      getAttribute: vi.fn().mockResolvedValue(null),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      locator: vi.fn().mockReturnValue({}),
      screenshot: vi.fn().mockResolvedValue(undefined),
      evaluate: vi.fn().mockResolvedValue(undefined),
    } as unknown as Page;
  });

  it('deve realizar login com sucesso', async () => {
    const { LoginService } = await import('../LoginService.js');

    const loginService = new LoginService(mockPage);
    const company = {
      id: 'test',
      name: 'Test Company',
      code: '123456',
      user: 'testuser',
      password: 'testpass',
      cnpj: '12345678000100',
    };

    // Simula que não há erro
    (mockPage.waitForSelector as ReturnType<typeof vi.fn>).mockImplementation(
      (selector: string) => {
        if (selector.includes('error') || selector.includes('alert')) {
          return Promise.reject(new Error('Timeout'));
        }
        return Promise.resolve(undefined);
      }
    );

    const result = await loginService.login(company);
    expect(result).toBe(true);
  });

  it('deve retornar false quando login falha', async () => {
    const { LoginService } = await import('../LoginService.js');

    const loginService = new LoginService(mockPage);
    const company = {
      id: 'test',
      name: 'Test Company',
      code: '123456',
      user: 'testuser',
      password: 'testpass',
      cnpj: '12345678000100',
    };

    // Simula erro no login
    (mockPage.fill as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Element not found')
    );

    const result = await loginService.login(company);
    expect(result).toBe(false);
  });

  it('deve criar instância do LoginService corretamente', async () => {
    const { LoginService } = await import('../LoginService.js');

    const loginService = new LoginService(mockPage);
    expect(loginService).toBeDefined();
    expect(loginService.login).toBeDefined();
    expect(loginService.loginWithRetry).toBeDefined();
  });
});
