import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LoginPage } from '../LoginPage.js';
import { Page } from 'playwright';
import { ICompany } from '../../types/index.js';

// Mock do logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock do sleep
vi.mock('../../utils/retry.js', () => ({
  sleep: vi.fn().mockResolvedValue(undefined)
}));

describe('LoginPage', () => {
  let mockPage: Page;
  let loginPage: LoginPage;

  const mockCompany: ICompany = {
    id: 'test',
    name: 'Test Company',
    cpf: '12345678900',
    cnpj: '12345678000199',
    password: 'password123',
    cdReferencia: ['REF001']
  };

  beforeEach(() => {
    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      textContent: vi.fn().mockResolvedValue(''),
      $: vi.fn().mockResolvedValue(null),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      url: vi.fn().mockReturnValue('https://test.com/home'),
      evaluate: vi.fn().mockResolvedValue(undefined)
    } as unknown as Page;

    loginPage = new LoginPage(mockPage);
  });

  describe('getSelectors', () => {
    it('should return all selectors', () => {
      const selectors = LoginPage.getSelectors();

      expect(selectors).toHaveProperty('cpf');
      expect(selectors).toHaveProperty('cnpj');
      expect(selectors).toHaveProperty('password');
      expect(selectors).toHaveProperty('loginButton');
      expect(selectors).toHaveProperty('errorMessage');
    });
  });

  describe('fillCpf', () => {
    it('should fill CPF field', async () => {
      await loginPage.fillCpf('12345678900');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#cpfRefPJ', { timeout: 10000 });
      expect(mockPage.fill).toHaveBeenCalledWith('#cpfRefPJ', '12345678900');
    });
  });

  describe('fillCnpj', () => {
    it('should fill CNPJ field', async () => {
      await loginPage.fillCnpj('12345678000199');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#cnpjRef', { timeout: 10000 });
      expect(mockPage.fill).toHaveBeenCalledWith('#cnpjRef', '12345678000199');
    });
  });

  describe('fillPassword', () => {
    it('should fill password field', async () => {
      await loginPage.fillPassword('secret');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#senhaRef', { timeout: 10000 });
      expect(mockPage.fill).toHaveBeenCalledWith('#senhaRef', 'secret');
    });
  });

  describe('fillCredentials', () => {
    it('should fill all credential fields', async () => {
      await loginPage.fillCredentials(mockCompany);

      expect(mockPage.fill).toHaveBeenCalledWith('#cpfRefPJ', mockCompany.cpf);
      expect(mockPage.fill).toHaveBeenCalledWith('#cnpjRef', mockCompany.cnpj);
      expect(mockPage.fill).toHaveBeenCalledWith('#senhaRef', mockCompany.password);
    });
  });

  describe('submitLogin', () => {
    it('should click login button', async () => {
      await loginPage.submitLogin();

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#btLoginReferenciado', { timeout: 10000 });
      expect(mockPage.click).toHaveBeenCalledWith('#btLoginReferenciado');
    });
  });

  describe('injectRecaptchaToken', () => {
    it('should inject token via evaluate', async () => {
      await loginPage.injectRecaptchaToken('test-token');

      expect(mockPage.evaluate).toHaveBeenCalled();
    });
  });

  describe('hasRecaptchaChallenge', () => {
    it('should return false when no challenge iframe', async () => {
      const result = await loginPage.hasRecaptchaChallenge();

      expect(result).toBe(false);
    });

    it('should return true when challenge iframe is visible', async () => {
      (mockPage.$ as any).mockResolvedValueOnce({
        isVisible: vi.fn().mockResolvedValue(true)
      });

      const result = await loginPage.hasRecaptchaChallenge();

      expect(result).toBe(true);
    });
  });

  describe('hasError', () => {
    it('should return false when no error element', async () => {
      const result = await loginPage.hasError();

      expect(result).toBe(false);
    });

    it('should return true when error is visible', async () => {
      (mockPage.$ as any).mockResolvedValue({
        isVisible: vi.fn().mockResolvedValue(true)
      });

      const result = await loginPage.hasError();

      expect(result).toBe(true);
    });
  });

  describe('getErrorMessage', () => {
    it('should return null when no error', async () => {
      const result = await loginPage.getErrorMessage();

      expect(result).toBeNull();
    });

    it('should return error text when visible', async () => {
      (mockPage.$ as any).mockResolvedValue({
        isVisible: vi.fn().mockResolvedValue(true),
        textContent: vi.fn().mockResolvedValue('Error message')
      });

      const result = await loginPage.getErrorMessage();

      expect(result).toBe('Error message');
    });
  });

  describe('isOnLoginPage', () => {
    it('should return true when URL contains login', () => {
      (mockPage.url as any).mockReturnValue('https://test.com/login');

      expect(loginPage.isOnLoginPage()).toBe(true);
    });

    it('should return false when URL does not contain login', () => {
      (mockPage.url as any).mockReturnValue('https://test.com/home');

      expect(loginPage.isOnLoginPage()).toBe(false);
    });
  });

  describe('isLoggedIn', () => {
    it('should return true when not on login page', async () => {
      (mockPage.url as any).mockReturnValue('https://test.com/dashboard');

      const result = await loginPage.isLoggedIn();

      expect(result).toBe(true);
    });

    it('should return false when on login page with error', async () => {
      (mockPage.url as any).mockReturnValue('https://test.com/login');
      (mockPage.$ as any).mockResolvedValue({
        isVisible: vi.fn().mockResolvedValue(true),
        textContent: vi.fn().mockResolvedValue('Invalid credentials')
      });

      const result = await loginPage.isLoggedIn();

      expect(result).toBe(false);
    });
  });

  describe('performLogin', () => {
    it('should execute complete login flow', async () => {
      await loginPage.performLogin(mockCompany);

      // Verificar que todos os passos foram executados
      expect(mockPage.fill).toHaveBeenCalledTimes(3);
      expect(mockPage.click).toHaveBeenCalled();
      expect(mockPage.waitForLoadState).toHaveBeenCalledWith('domcontentloaded');
    });
  });
});
