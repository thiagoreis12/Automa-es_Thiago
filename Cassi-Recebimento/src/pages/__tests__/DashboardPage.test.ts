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

/**
 * Cria um locator falso encadeavel (filter/first retornam ele mesmo).
 */
function makeLocator(overrides: Record<string, unknown> = {}) {
  const loc: Record<string, unknown> = {};
  loc.filter = vi.fn(() => loc);
  loc.first = vi.fn(() => loc);
  loc.isVisible = vi.fn().mockResolvedValue(true);
  loc.waitFor = vi.fn().mockResolvedValue(undefined);
  loc.click = vi.fn().mockResolvedValue(undefined);
  loc.check = vi.fn().mockResolvedValue(undefined);
  Object.assign(loc, overrides);
  return loc;
}

describe('DashboardPage', () => {
  let mockPage: Page;

  beforeEach(() => {
    vi.clearAllMocks();

    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue({
        textContent: vi.fn().mockResolvedValue('test text'),
      }),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      evaluate: vi.fn().mockResolvedValue(undefined),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      locator: vi.fn(() => makeLocator()),
      getByText: vi.fn(() => makeLocator({ isVisible: vi.fn().mockResolvedValue(false) })),
      getByRole: vi.fn(() => makeLocator({ isVisible: vi.fn().mockResolvedValue(false) })),
    } as unknown as Page;
  });

  describe('constructor', () => {
    it('deve criar instancia do DashboardPage', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const page = new DashboardPage(mockPage);

      expect(page).toBeDefined();
    });
  });

  describe('waitForDashboard', () => {
    it('deve aguardar elementos do dashboard carregar', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const dashboardPage = new DashboardPage(mockPage);

      await dashboardPage.waitForDashboard();

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('.user-panel', expect.any(Object));
      expect(mockPage.waitForSelector).toHaveBeenCalledWith('.sidebar-menu', expect.any(Object));
    });

    it('deve remover tour/modal via JavaScript', async () => {
      const { DashboardPage } = await import('../DashboardPage.js');
      const dashboardPage = new DashboardPage(mockPage);

      await dashboardPage.waitForDashboard();

      expect(mockPage.evaluate).toHaveBeenCalled();
    });
  });

  describe('navigateToDemonstrativoAnaliseContas', () => {
    it('deve clicar no link visivel e aguardar o carregamento (domcontentloaded)', async () => {
      const analiseLoc = makeLocator();
      // mockPage.locator retorna o locator do link "Analise de Contas"
      (mockPage.locator as any).mockReturnValue(analiseLoc);

      const { DashboardPage } = await import('../DashboardPage.js');
      const dashboardPage = new DashboardPage(mockPage);

      await dashboardPage.navigateToDemonstrativoAnaliseContas();

      expect(analiseLoc.click).toHaveBeenCalled();
      expect(mockPage.waitForLoadState).toHaveBeenCalledWith('domcontentloaded');
    });

    it('expande o menu pai quando o submenu nao esta visivel', async () => {
      // Primeiro locator (link Analise) invisivel -> expande pai; depois visivel
      const analiseInvisivel = makeLocator({
        isVisible: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
      });
      const menuPai = makeLocator();
      (mockPage.locator as any)
        .mockReturnValueOnce(analiseInvisivel) // linkAnalise (checagem inicial)
        .mockReturnValueOnce(menuPai) // menuPai
        .mockReturnValue(analiseInvisivel); // linkAnalise (waitFor/click)

      const { DashboardPage } = await import('../DashboardPage.js');
      const dashboardPage = new DashboardPage(mockPage);

      await dashboardPage.navigateToDemonstrativoAnaliseContas();

      expect(menuPai.click).toHaveBeenCalled();
    });
  });
});
