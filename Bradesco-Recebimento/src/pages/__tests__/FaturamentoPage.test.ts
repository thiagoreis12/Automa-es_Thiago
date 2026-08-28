import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('FaturamentoPage', () => {
  const mockPage = {
    waitForSelector: vi.fn().mockResolvedValue(undefined),
    click: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue({ listaCount: 1, buttons: [{ class: 'cortina-3', text: 'Faturamento' }] }),
    waitForLoadState: vi.fn().mockResolvedValue(undefined),
    goto: vi.fn().mockResolvedValue(undefined),
    url: vi.fn().mockReturnValue('https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/novaHomeSaudeReferenciado.do'),
    locator: vi.fn().mockReturnValue({
      first: vi.fn().mockReturnValue({
        isVisible: vi.fn().mockResolvedValue(false),
        click: vi.fn().mockResolvedValue(undefined),
      }),
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should export FaturamentoPage class', async () => {
    const { FaturamentoPage } = await import('../FaturamentoPage.js');
    expect(FaturamentoPage).toBeDefined();
  });

  it('should create instance with page', async () => {
    const { FaturamentoPage } = await import('../FaturamentoPage.js');
    const page = new FaturamentoPage(mockPage as any);
    expect(page).toBeInstanceOf(FaturamentoPage);
  });

  describe('waitForDynamicMenu', () => {
    it('continues polling when lista is initially empty and menu appears later', async () => {
      mockPage.evaluate
        .mockResolvedValueOnce({ listaCount: 0, buttons: [] })
        .mockResolvedValueOnce({
          listaCount: 1,
          buttons: [{ class: 'cortina-3', text: 'Faturamento' }],
        });

      const { FaturamentoPage } = await import('../FaturamentoPage.js');
      const page = new FaturamentoPage(mockPage as any);

      await expect(page.openFaturamentoMenu()).resolves.not.toThrow();
      expect(mockPage.evaluate.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('openFaturamentoMenu', () => {
    it('should wait for selector and click faturamento button', async () => {
      const { FaturamentoPage } = await import('../FaturamentoPage.js');
      const page = new FaturamentoPage(mockPage as any);

      await page.openFaturamentoMenu();

      expect(mockPage.waitForSelector).toHaveBeenCalled();
      expect(mockPage.click).toHaveBeenCalled();
    });
  });

  describe('openAnaliseConta', () => {
    it('should wait for menu and click analise conta', async () => {
      const { FaturamentoPage } = await import('../FaturamentoPage.js');
      const page = new FaturamentoPage(mockPage as any);

      await page.openAnaliseConta();

      expect(mockPage.waitForSelector).toHaveBeenCalled();
      expect(mockPage.click).toHaveBeenCalled();
    });
  });

  describe('closeModal', () => {
    it('should try to close modal', async () => {
      const { FaturamentoPage } = await import('../FaturamentoPage.js');
      const page = new FaturamentoPage(mockPage as any);

      await page.closeModal();

      expect(mockPage.evaluate).toHaveBeenCalled();
    });

    it('should handle error when modal is not open', async () => {
      mockPage.evaluate.mockRejectedValueOnce(new Error('Element not found'));

      const { FaturamentoPage } = await import('../FaturamentoPage.js');
      const page = new FaturamentoPage(mockPage as any);

      await expect(page.closeModal()).resolves.not.toThrow();
    });
  });

  describe('navigateToAnaliseConta', () => {
    it('should open faturamento menu and then analise conta', async () => {
      const { FaturamentoPage } = await import('../FaturamentoPage.js');
      const page = new FaturamentoPage(mockPage as any);

      await page.navigateToAnaliseConta();

      expect(mockPage.waitForSelector).toHaveBeenCalled();
      expect(mockPage.click).toHaveBeenCalledTimes(2);
    });
  });
});
