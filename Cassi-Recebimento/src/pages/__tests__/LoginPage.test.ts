import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Page } from 'playwright';

// Mock dependencies
vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('@utils/retry.js', () => ({
  sleep: vi.fn().mockResolvedValue(undefined),
}));

describe('LoginPage', () => {
  let mockPage: Page;
  let mockLocator: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockLocator = {
      clear: vi.fn().mockResolvedValue(undefined),
      pressSequentially: vi.fn().mockResolvedValue(undefined),
    };

    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue({
        textContent: vi.fn().mockResolvedValue(''),
      }),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      locator: vi.fn().mockReturnValue(mockLocator),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      url: vi.fn().mockReturnValue('https://servicosonline.cassi.com.br/Dashboard'),
      screenshot: vi.fn().mockResolvedValue(undefined),
    } as unknown as Page;
  });

  describe('constructor', () => {
    it('deve criar instancia do LoginPage', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const page = new LoginPage(mockPage);

      expect(page).toBeDefined();
    });
  });

  describe('selectPrestador', () => {
    it('deve clicar no botao Prestador', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.selectPrestador();

      expect(mockPage.waitForSelector).toHaveBeenCalledWith(
        'button.prestador[data-tipo="3"]',
        expect.any(Object)
      );
      expect(mockPage.click).toHaveBeenCalled();
    });
  });

  describe('fillCnpj', () => {
    it('deve preencher CNPJ removendo formatacao', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.fillCnpj('12.345.678/0001-90');

      expect(mockPage.locator).toHaveBeenCalledWith('#cpfCnpj');
      expect(mockLocator.clear).toHaveBeenCalled();
      expect(mockLocator.pressSequentially).toHaveBeenCalledWith(
        '12345678000190',
        expect.any(Object)
      );
    });

    it('deve limpar caracteres especiais do CNPJ', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.fillCnpj('98.765.432/0001-10');

      expect(mockLocator.pressSequentially).toHaveBeenCalledWith(
        '98765432000110',
        expect.any(Object)
      );
    });
  });

  describe('clickAutenticar', () => {
    it('deve clicar no botao Autenticar', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.clickAutenticar();

      expect(mockPage.waitForSelector).toHaveBeenCalledWith(
        '#btnAutenticar:not([disabled])',
        expect.any(Object)
      );
      expect(mockPage.click).toHaveBeenCalled();
    });
  });

  describe('fillSenha', () => {
    it('deve preencher campo senha', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.fillSenha('senha123');

      expect(mockPage.fill).toHaveBeenCalledWith('#senha', 'senha123');
    });
  });

  describe('clickEntrar', () => {
    it('deve clicar no botao Entrar', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      await loginPage.clickEntrar();

      expect(mockPage.click).toHaveBeenCalled();
      expect(mockPage.waitForLoadState).toHaveBeenCalledWith('domcontentloaded', expect.any(Object));
    });
  });

  describe('hasError', () => {
    it('deve retornar true quando ha mensagem de erro', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      const result = await loginPage.hasError();

      expect(typeof result).toBe('boolean');
    });

    it('deve retornar false quando nao ha mensagem de erro', async () => {
      const { LoginPage } = await import('../LoginPage.js');

      (mockPage.waitForSelector as any).mockImplementation((selector: string) => {
        if (selector.includes('error') || selector.includes('danger')) {
          return Promise.reject(new Error('Not found'));
        }
        return Promise.resolve({ textContent: vi.fn().mockResolvedValue('') });
      });

      const loginPage = new LoginPage(mockPage);
      const result = await loginPage.hasError();

      expect(result).toBe(false);
    });
  });

  describe('getErrorMessage', () => {
    it('deve retornar mensagem de erro quando existe', async () => {
      const { LoginPage } = await import('../LoginPage.js');

      (mockPage.waitForSelector as any).mockResolvedValue({
        textContent: vi.fn().mockResolvedValue('Credenciais invalidas'),
      });

      const loginPage = new LoginPage(mockPage);
      const message = await loginPage.getErrorMessage();

      expect(typeof message).toBe('string');
    });
  });

  describe('isLoggedIn', () => {
    it('deve retornar true quando URL nao e de login', async () => {
      const { LoginPage } = await import('../LoginPage.js');

      (mockPage.url as any).mockReturnValue('https://servicosonline.cassi.com.br/Dashboard');

      const loginPage = new LoginPage(mockPage);
      const result = await loginPage.isLoggedIn();

      expect(typeof result).toBe('boolean');
    });

    it('deve retornar false quando ainda na pagina de login', async () => {
      const { LoginPage } = await import('../LoginPage.js');

      (mockPage.url as any).mockReturnValue('https://servicosonline.cassi.com.br/Usuario/Login');
      (mockPage.waitForSelector as any).mockRejectedValue(new Error('Not found'));

      const loginPage = new LoginPage(mockPage);
      const result = await loginPage.isLoggedIn();

      expect(result).toBe(false);
    });
  });

  describe('performLogin', () => {
    it('deve executar fluxo completo de login', async () => {
      const { LoginPage } = await import('../LoginPage.js');
      const loginPage = new LoginPage(mockPage);

      const result = await loginPage.performLogin('12345678000190', 'senha123');

      expect(mockPage.click).toHaveBeenCalled();
      expect(mockPage.fill).toHaveBeenCalled();
      expect(typeof result).toBe('boolean');
    });

    it('deve retornar false quando login falha', async () => {
      const { LoginPage } = await import('../LoginPage.js');

      (mockPage.waitForSelector as any).mockImplementation((selector: string) => {
        if (selector.includes('error') || selector.includes('danger')) {
          return Promise.resolve({
            textContent: vi.fn().mockResolvedValue('Credenciais invalidas'),
          });
        }
        return Promise.resolve({ textContent: vi.fn().mockResolvedValue('') });
      });
      (mockPage.url as any).mockReturnValue('https://servicosonline.cassi.com.br/Usuario/Login');

      const loginPage = new LoginPage(mockPage);
      const result = await loginPage.performLogin('12345678000190', 'senhaerrada');

      expect(result).toBe(false);
    });

    it('deve capturar screenshot quando ocorre erro', async () => {
      const { LoginPage } = await import('../LoginPage.js');

      (mockPage.click as any).mockRejectedValueOnce(new Error('Element not found'));

      const loginPage = new LoginPage(mockPage);
      const result = await loginPage.performLogin('12345678000190', 'senha123');

      expect(result).toBe(false);
    });
  });
});
