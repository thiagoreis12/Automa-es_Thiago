import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock functions
const mockNavigate = vi.fn().mockResolvedValue(undefined);
const mockGetCaptchaData = vi.fn().mockResolvedValue({ imageBase64: 'base64data' });
const mockPerformLogin = vi.fn().mockResolvedValue(true);
const mockGetErrorMessage = vi.fn().mockResolvedValue('');
const mockSolveImageCaptcha = vi.fn().mockResolvedValue('captcha-solution');
const mockScreenshot = vi.fn().mockResolvedValue(undefined);
const mockRetry = vi.fn((fn: () => Promise<any>) => fn());

// Mock config
vi.mock('@config/index', () => ({
  config: {
    browser: {
      timeout: 30000
    },
    capmonster: {
      apiKey: 'test-api-key'
    }
  }
}));

// Mock logger
vi.mock('@utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock retry
vi.mock('@utils/retry', () => ({
  retry: (fn: () => Promise<any>, options?: any) => mockRetry(fn, options),
  RETRY_CONFIG: {
    login: { retries: 3, delay: 1000 }
  }
}));

// Mock browserManager
vi.mock('@browser/BrowserManager', () => ({
  browserManager: {
    screenshot: () => mockScreenshot()
  }
}));

// Mock LoginPage como classe real
class MockLoginPage {
  async navigate() { return mockNavigate(); }
  async getCaptchaData() { return mockGetCaptchaData(); }
  async performLogin() { return mockPerformLogin(); }
  async getErrorMessage() { return mockGetErrorMessage(); }
}

vi.mock('@pages/LoginPage', () => ({
  LoginPage: MockLoginPage,
}));

// Mock CaptchaSolver como classe real
class MockCaptchaSolver {
  async solveImageCaptcha() { return mockSolveImageCaptcha(); }
}

vi.mock('../CaptchaSolver.js', () => ({
  CaptchaSolver: MockCaptchaSolver,
}));

describe('LoginService', () => {
  const mockPage = {
    url: vi.fn().mockReturnValue('https://example.com/dashboard'),
    waitForLoadState: vi.fn().mockResolvedValue(undefined)
  };

  const mockCompany = {
    id: 'test',
    name: 'Test Company',
    login: 'user@test.com',
    password: 'test123',
    cnpj: '12345678000199'
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mock implementations
    mockNavigate.mockResolvedValue(undefined);
    mockGetCaptchaData.mockResolvedValue({ imageBase64: 'base64data' });
    mockPerformLogin.mockResolvedValue(true);
    mockGetErrorMessage.mockResolvedValue('');
    mockSolveImageCaptcha.mockResolvedValue('captcha-solution');
    mockScreenshot.mockResolvedValue(undefined);
    mockRetry.mockImplementation((fn: () => Promise<any>) => fn());
  });

  it('should export LoginService class', async () => {
    const { LoginService } = await import('../LoginService.js');
    expect(LoginService).toBeDefined();
  });

  it('should create instance with page', async () => {
    const { LoginService } = await import('../LoginService.js');
    const service = new LoginService(mockPage as any);
    expect(service).toBeInstanceOf(LoginService);
  });

  it('should create instance with custom CaptchaSolver', async () => {
    const { LoginService } = await import('../LoginService.js');
    const { CaptchaSolver } = await import('../CaptchaSolver.js');
    const customSolver = new CaptchaSolver();
    const service = new LoginService(mockPage as any, customSolver);
    expect(service).toBeInstanceOf(LoginService);
  });

  describe('login', () => {
    it('should perform login flow and return true', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage as any);

      const result = await service.login(mockCompany);

      expect(result).toBe(true);
    });

    it('should return false when login fails', async () => {
      mockPerformLogin.mockResolvedValue(false);
      mockGetErrorMessage.mockResolvedValue('Login failed');
      mockRetry.mockRejectedValue(new Error('Login failed'));

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage as any);

      await expect(service.login(mockCompany)).rejects.toThrow();
    });

    it('should handle login errors', async () => {
      mockNavigate.mockRejectedValue(new Error('Navigation error'));
      mockRetry.mockRejectedValue(new Error('Navigation error'));

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(mockPage as any);

      await expect(service.login(mockCompany)).rejects.toThrow();
    });
  });
});
