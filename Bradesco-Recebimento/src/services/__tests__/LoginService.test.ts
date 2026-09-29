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
// O caminho e relativo a este arquivo de teste: './CaptchaSolver.js' apontava
// para dentro de __tests__ e o mock nunca era aplicado.
vi.mock('../CaptchaSolver.js', () => ({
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
// vi.mock e icado para o topo do arquivo, entao nao adianta redeclarar o mock
// dentro de cada teste: existe um so. Os testes ajustam este comportamento.
const loginPage = vi.hoisted(() => ({
  erroAoPreencher: null as Error | null,
  temDesafioRecaptcha: false,
  estaLogado: (): boolean => true,
  mensagemDeErro: null as string | null
}));

vi.mock('../../pages/LoginPage.js', () => ({
  LoginPage: class LoginPageMock {
    async fillCredentials(): Promise<void> {
      if (loginPage.erroAoPreencher) throw loginPage.erroAoPreencher;
    }
    async injectRecaptchaToken(): Promise<void> {}
    async submitLogin(): Promise<void> {}
    async waitForLoad(): Promise<void> {}
    async hasRecaptchaChallenge(): Promise<boolean> {
      return loginPage.temDesafioRecaptcha;
    }
    async isLoggedIn(): Promise<boolean> {
      return loginPage.estaLogado();
    }
    async getErrorMessage(): Promise<string | null> {
      return loginPage.mensagemDeErro;
    }
  }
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
    loginPage.erroAoPreencher = null;
    loginPage.temDesafioRecaptcha = false;
    loginPage.estaLogado = (): boolean => true;
    loginPage.mensagemDeErro = null;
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
      loginPage.temDesafioRecaptcha = true;

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService();

      const result = await service.login(mockPage as any, mockCompany);

      expect(result).toBe(true);
    });

    it('should handle login errors', async () => {
      loginPage.erroAoPreencher = new Error('Fill error');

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
      let attempts = 0;
      loginPage.estaLogado = (): boolean => {
        attempts++;
        return attempts >= 2;
      };

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(3);

      const result = await service.loginWithRetry(mockPage as any, mockCompany);

      expect(result).toBe(true);
    });

    it('should fail after max attempts', async () => {
      loginPage.estaLogado = (): boolean => false;

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(2);

      const result = await service.loginWithRetry(mockPage as any, mockCompany);

      expect(result).toBe(false);
    });

    it('nao repete quando o portal acusa erro permanente', async () => {
      let tentativas = 0;
      loginPage.estaLogado = (): boolean => {
        tentativas++;
        return false;
      };
      loginPage.mensagemDeErro = 'O usuário ou senha estão incorretos';

      const { LoginService } = await import('../LoginService.js');
      const service = new LoginService(3);

      const result = await service.loginWithRetry(mockPage as any, mockCompany);

      // Insistir em credencial invalida bloqueia a conta no portal.
      expect(result).toBe(false);
      expect(tentativas).toBe(1);
    });
  });
});
