import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Page } from 'playwright';

// Mock config
vi.mock('@config/index', () => ({
  config: {
    browser: {
      timeout: 30000
    },
    urls: {
      login: 'https://www.mediservice.com.br/login'
    }
  }
}));

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('LoginPage', () => {
  let mockPage: Page;

  beforeEach(() => {
    vi.clearAllMocks();

    // Create mock page with proper implementation
    mockPage = {
      goto: vi.fn().mockResolvedValue(undefined),
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      type: vi.fn().mockResolvedValue(undefined),
      $: vi.fn().mockResolvedValue(null),
      url: vi.fn().mockReturnValue('https://mediservice.com.br/home'),
      getAttribute: vi.fn().mockResolvedValue('data:image/png;base64,abc123'),
      innerText: vi.fn().mockResolvedValue('Erro de login'),
      evaluate: vi.fn().mockResolvedValue(undefined),
      locator: vi.fn().mockReturnValue({
        innerText: vi.fn().mockResolvedValue('')
      })
    } as unknown as Page;
  });

  describe('fillLogin', () => {
    it('should fill login in the login field', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.fillLogin('meu_login');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith(
        'input[formcontrolname="dsLogin"]',
        expect.any(Object)
      );
      expect(mockPage.evaluate).toHaveBeenCalled();
    });
  });

  describe('fillPassword', () => {
    it('should fill password in the password field', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.fillPassword('minha_senha');

      expect(mockPage.evaluate).toHaveBeenCalled();
    });
  });

  describe('getCaptchaData', () => {
    it('should extract base64 image from captcha', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      const captchaData = await loginPage.getCaptchaData();

      expect(captchaData.imageBase64).toBe('abc123');
    });

    it('should throw error if captcha image not found', async () => {
      mockPage.getAttribute = vi.fn().mockResolvedValue(null);

      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await expect(loginPage.getCaptchaData()).rejects.toThrow(
        'Não foi possível obter imagem do captcha'
      );
    });
  });

  describe('fillCaptcha', () => {
    it('should fill captcha solution', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.fillCaptcha('ABC123');

      expect(mockPage.evaluate).toHaveBeenCalled();
    });
  });

  describe('isLoginSuccessful', () => {
    it('should return true if URL does not contain login', async () => {
      mockPage.url = vi.fn().mockReturnValue('https://mediservice.com.br/home');

      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      const result = await loginPage.isLoginSuccessful();

      expect(result).toBe(true);
    });

    it('should return false if URL contains login', async () => {
      mockPage.url = vi.fn().mockReturnValue('https://mediservice.com.br/login');

      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      const result = await loginPage.isLoginSuccessful();

      expect(result).toBe(false);
    });
  });

  describe('hasError', () => {
    it('should return true if error element is visible', async () => {
      const mockElement = {
        isVisible: vi.fn().mockResolvedValue(true)
      };
      mockPage.$ = vi.fn().mockResolvedValue(mockElement);

      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      const result = await loginPage.hasError();

      expect(result).toBe(true);
    });

    it('should return false if error element is not visible', async () => {
      mockPage.$ = vi.fn().mockResolvedValue(null);

      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      const result = await loginPage.hasError();

      expect(result).toBe(false);
    });
  });
});
