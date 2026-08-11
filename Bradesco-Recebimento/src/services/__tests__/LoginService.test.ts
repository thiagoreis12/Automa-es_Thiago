import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock config
vi.mock('../../config/index.js', () => ({
  config: {
    urls: {
      login: 'https://example.com/login'
    },
    recaptcha: {
      siteKey: 'test-site-key',
      isInvisible: true
    }
  }
}));

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock CaptchaSolver
vi.mock('./CaptchaSolver.js', () => ({
  captchaSolver: {
    solveRecaptchaV2: vi.fn().mockResolvedValue('test-captcha-token')
  }
}));

// Mock browserManager
vi.mock('../../browser/BrowserManager.js', () => ({
  browserManager: {
    screenshot: vi.fn().mockResolvedValue(undefined),
    navigateTo: vi.fn().mockResolvedValue(undefined)
  }
}));

// Mock retry
vi.mock('../../utils/retry.js', () => ({
  sleep: vi.fn().mockResolvedValue(undefined)
}));

// Mock LoginPage
vi.mock('../../pages/LoginPage.js', () => ({
  LoginPage: vi.fn().mockImplementation(() => ({
    fillCredentials: vi.fn().mockResolvedValue(undefined),
    injectRecaptchaToken: vi.fn().mockResolvedValue(undefined),
    submitLogin: vi.fn().mockResolvedValue(undefined),
    waitForLoad: vi.fn().mockResolvedValue(undefined),
    hasRecaptchaChallenge: vi.fn().mockResolvedValue(false),
    isLoggedIn: vi.fn().mockResolvedValue(true)
  }))
}));

describe('LoginService', () => {
  const mockPage = {
    url: vi.fn().mockReturnValue('https://example.com/dashboard'),
    waitForLoadState: vi.fn().mockResolvedValue(undefined)
  };

  const mockCompany = {
    id: 'test',
    name: 'Test Company',
    cpf: '12345678901',
    cnpj: '12345678901234',
    password: 'test123',
    cdReferencia: ['999']
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export LoginService class', async () => {
    const { LoginService } = await import('../LoginService.js');
    expect(LoginService).toBeDefined();
  });

  it('should create instance with default maxAttempts', async () => {
    const { LoginService } = await import('../LoginService.js');
    const service = new LoginService();
    expect(service).toBeInstanceOf(LoginService);
  });

  it('should create instance with custom maxAttempts', async () => {
    const { LoginService } = await import('../LoginService.js');
    const service = new LoginService(5);
    expect(service).toBeInstanceOf(LoginService);
  });

  describe('solveRecaptcha', () => {
    it('should return captcha token', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService();

      const result = await service.solveRecaptcha();

      expect(result).toBe('test-captcha-token');
    });
  });

  describe('login', () => {
    it('should return false when credentials are missing', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService();

      const result = await service.login(mockPage as any, {
        id: 'test',
        name: 'Test',
        cpf: '',
        cnpj: '',
        password: '',
        cdReferencia: []
      });

      expect(result).toBe(false);
    });

    it('should perform login flow and return true', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService();

      const result = await service.login(mockPage as any, mockCompany);

      expect(result).toBe(true);
    });

    it('should handle reCAPTCHA challenge after click', async () => {
      vi.resetModules();

      vi.mock('../../pages/LoginPage.js', () => ({
        LoginPage: vi.fn().mockImplementation(() => ({
          fillCredentials: vi.fn().mockResolvedValue(undefined),
          injectRecaptchaToken: vi.fn().mockResolvedValue(undefined),
          submitLogin: vi.fn().mockResolvedValue(undefined),
          waitForLoad: vi.fn().mockResolvedValue(undefined),
          hasRecaptchaChallenge: vi.fn().mockResolvedValue(true),
          isLoggedIn: vi.fn().mockResolvedValue(true)
        }))
      }));

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService();

      const result = await service.login(mockPage as any, mockCompany);

      expect(result).toBe(true);
    });

    it('should handle login errors', async () => {
      vi.resetModules();

      vi.mock('../../pages/LoginPage.js', () => ({
        LoginPage: vi.fn().mockImplementation(() => ({
          fillCredentials: vi.fn().mockRejectedValue(new Error('Fill error'))
        }))
      }));

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService();

      const result = await service.login(mockPage as any, mockCompany);

      expect(result).toBe(false);
    });
  });

  describe('isLoggedIn', () => {
    it('should return login status from LoginPage', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService();

      const result = await service.isLoggedIn(mockPage as any);

      expect(result).toBe(true);
    });
  });

  describe('loginWithRetry', () => {
    it('should succeed on first attempt', async () => {
      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(3);

      const result = await service.loginWithRetry(mockPage as any, mockCompany);

      expect(result).toBe(true);
    });

    it('should retry on failure', async () => {
      vi.resetModules();

      let attempts = 0;
      vi.mock('../../pages/LoginPage.js', () => ({
        LoginPage: vi.fn().mockImplementation(() => ({
          fillCredentials: vi.fn().mockResolvedValue(undefined),
          injectRecaptchaToken: vi.fn().mockResolvedValue(undefined),
          submitLogin: vi.fn().mockResolvedValue(undefined),
          waitForLoad: vi.fn().mockResolvedValue(undefined),
          hasRecaptchaChallenge: vi.fn().mockResolvedValue(false),
          isLoggedIn: vi.fn().mockImplementation(() => {
            attempts++;
            return attempts >= 2;
          })
        }))
      }));

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(3);

      const result = await service.loginWithRetry(mockPage as any, mockCompany);

      expect(result).toBe(true);
    });

    it('should fail after max attempts', async () => {
      vi.resetModules();

      vi.mock('../../pages/LoginPage.js', () => ({
        LoginPage: vi.fn().mockImplementation(() => ({
          fillCredentials: vi.fn().mockResolvedValue(undefined),
          injectRecaptchaToken: vi.fn().mockResolvedValue(undefined),
          submitLogin: vi.fn().mockResolvedValue(undefined),
          waitForLoad: vi.fn().mockResolvedValue(undefined),
          hasRecaptchaChallenge: vi.fn().mockResolvedValue(false),
          isLoggedIn: vi.fn().mockResolvedValue(false)
        }))
      }));

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(2);

      const result = await service.loginWithRetry(mockPage as any, mockCompany);

      expect(result).toBe(false);
    });
  });
});
