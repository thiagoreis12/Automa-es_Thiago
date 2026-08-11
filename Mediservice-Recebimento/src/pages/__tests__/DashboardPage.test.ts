import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Page } from 'playwright';

// Mock do logger
vi.mock('@utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock do config
vi.mock('@config/index', () => ({
  config: {
    browser: {
      timeout: 30000
    }
  }
}));

// Mock mediserviceApi
vi.mock('@services/MediserviceApi', () => ({
  mediserviceApi: {
    setTokens: vi.fn()
  }
}));

describe('DashboardPage', () => {
  let mockPage: Page;

  beforeEach(() => {
    vi.clearAllMocks();

    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      innerText: vi.fn().mockResolvedValue('test content'),
      $: vi.fn().mockResolvedValue({
        isVisible: vi.fn().mockResolvedValue(true)
      }),
      url: vi.fn().mockReturnValue('https://test.com'),
      goto: vi.fn().mockResolvedValue(undefined),
      getAttribute: vi.fn().mockResolvedValue('attribute-value'),
      evaluate: vi.fn().mockResolvedValue(undefined),
      on: vi.fn()
    } as unknown as Page;
  });

  it('should export DashboardPage class', async () => {
    const { DashboardPage } = await import('../DashboardPage.js');
    expect(DashboardPage).toBeDefined();
  });

  it('should create instance', async () => {
    const { DashboardPage } = await import('../DashboardPage.js');
    const page = new DashboardPage(mockPage);
    expect(page).toBeInstanceOf(DashboardPage);
  });

  describe('startTokenCapture', () => {
    it('should start capturing tokens', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const page = new DashboardPage(mockPage);

      page.startTokenCapture();

      expect(mockPage.on).toHaveBeenCalledWith('request', expect.any(Function));
    });
  });

  describe('getCapturedTokens', () => {
    it('should return captured tokens', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const page = new DashboardPage(mockPage);

      const tokens = page.getCapturedTokens();

      expect(tokens).toHaveProperty('bearerToken');
      expect(tokens).toHaveProperty('apiKey');
      expect(tokens.bearerToken).toBeNull();
      expect(tokens.apiKey).toBeNull();
    });
  });

  describe('navigateToDemonstrativoAnalise', () => {
    it('should navigate to Demonstrativo de Analise page', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const page = new DashboardPage(mockPage);

      await page.navigateToDemonstrativoAnalise();

      expect(mockPage.goto).toHaveBeenCalledWith(
        expect.stringContaining('demonstrativo_de_analise_de_conta_medica'),
        { waitUntil: 'domcontentloaded' }
      );
    });
  });

  describe('navigateToDemonstrativoPagamento', () => {
    it('should navigate to Demonstrativo de Pagamento page', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const page = new DashboardPage(mockPage);

      await page.navigateToDemonstrativoPagamento();

      expect(mockPage.goto).toHaveBeenCalledWith(
        expect.stringContaining('demonstrativo_pagamento_medico'),
        { waitUntil: 'domcontentloaded' }
      );
    });
  });

  describe('token capture handler', () => {
    it('should capture bearer token from request headers', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const { mediserviceApi } = await import('@services/MediserviceApi');
      const page = new DashboardPage(mockPage);

      // Start capture
      page.startTokenCapture();

      // Get the handler that was registered
      const onCall = (mockPage.on as ReturnType<typeof vi.fn>).mock.calls[0];
      const handler = onCall[1];

      // Simulate a request with bearer token
      const mockRequest = {
        url: () => 'https://ssaude.bradescoseguros.com.br/api/test?x-api-key=test-api-key',
        headers: () => ({
          'authorization': 'Bearer test-bearer-token'
        })
      };

      handler(mockRequest);

      expect(mediserviceApi.setTokens).toHaveBeenCalledWith('test-bearer-token', 'test-api-key');
    });

    it('should not capture tokens from unrelated URLs', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const { mediserviceApi } = await import('@services/MediserviceApi');
      const page = new DashboardPage(mockPage);

      page.startTokenCapture();

      const onCall = (mockPage.on as ReturnType<typeof vi.fn>).mock.calls[0];
      const handler = onCall[1];

      const mockRequest = {
        url: () => 'https://other-domain.com/api/test',
        headers: () => ({
          'authorization': 'Bearer test-token'
        })
      };

      handler(mockRequest);

      expect(mediserviceApi.setTokens).not.toHaveBeenCalled();
    });
  });
});
