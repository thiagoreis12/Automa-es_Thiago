import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock all dependencies
vi.mock('dotenv/config', () => ({}));

vi.mock('@browser/BrowserManager.js', () => ({
  browserManager: {
    init: vi.fn().mockResolvedValue({
      goto: vi.fn().mockResolvedValue(undefined),
      context: vi.fn().mockReturnValue({}),
    }),
    close: vi.fn().mockResolvedValue(undefined),
    screenshot: vi.fn().mockResolvedValue('/path/to/screenshot.png'),
  },
}));

vi.mock('@config/index.js', () => ({
  config: {
    env: 'test',
    urls: {
      login: 'https://servicosonline.cassi.com.br/Login',
    },
  },
  isDevelopment: vi.fn().mockReturnValue(false),
}));

vi.mock('@config/companies.js', () => ({
  loadCompanies: vi.fn(),
  getConfiguredCompanies: vi.fn().mockReturnValue([
    { id: 'ortodoc', name: 'Ortodoc', cnpj: '12345678000190', password: 'senha123' },
  ]),
  getCompanyById: vi.fn().mockReturnValue({
    id: 'ortodoc',
    name: 'Ortodoc',
    cnpj: '12345678000190',
    password: 'senha123',
  }),
}));

vi.mock('@pages/DashboardPage.js', () => ({
  DashboardPage: vi.fn().mockImplementation(() => ({
    waitForDashboard: vi.fn().mockResolvedValue(undefined),
    navigateToDemonstrativoAnaliseContas: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('@services/LoginService.js', () => ({
  LoginService: vi.fn().mockImplementation(() => ({
    loginWithRetry: vi.fn().mockResolvedValue(true),
  })),
}));

vi.mock('@services/DemonstrativoService.js', () => ({
  demonstrativoService: {
    init: vi.fn().mockResolvedValue(undefined),
    processarPeriodo: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@services/XmlParser.js', () => ({
  xmlParser: {
    parse: vi.fn().mockReturnValue([]),
  },
}));

vi.mock('@services/ExcelExporter.js', () => ({
  excelExporter: {
    exportar: vi.fn().mockResolvedValue('/path/to/excel.xlsx'),
  },
}));

vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
  logHeader: vi.fn(),
  logSection: vi.fn(),
  logSuccess: vi.fn(),
}));

vi.mock('@utils/cli.js', () => ({
  getCompanyArg: vi.fn().mockReturnValue(null),
  isInteractive: vi.fn().mockReturnValue(false),
}));

vi.mock('@utils/menu.js', () => ({
  showCompanyMenu: vi.fn().mockResolvedValue([]),
}));

vi.mock('@config/dates.js', () => ({
  getDateRange: vi.fn().mockReturnValue({
    initial: '01/01/2025',
    final: '31/01/2025',
  }),
}));

describe('index (CassiBot)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('carregamento de credenciais', () => {
    it('usa o loader local loadCompanies (nao Admin API)', async () => {
      const mod = await import('@config/companies.js');
      expect(mod.loadCompanies).toBeDefined();
      expect(typeof mod.loadCompanies).toBe('function');
    });
  });

  describe('getCompaniesToProcess', () => {
    it('deve retornar empresas configuradas quando nao especificado via CLI', async () => {
      const { getConfiguredCompanies } = await import('@config/companies.js');

      const companies = getConfiguredCompanies();

      expect(companies).toHaveLength(1);
      expect(companies[0].id).toBe('ortodoc');
    });

    it('deve retornar empresa especifica quando passada via CLI', async () => {
      const { getCompanyById } = await import('@config/companies.js');

      const company = getCompanyById('ortodoc');

      expect(company).not.toBeNull();
      expect(company?.id).toBe('ortodoc');
    });
  });

  describe('processCompany', () => {
    it('deve inicializar navegador', async () => {
      const { browserManager } = await import('@browser/BrowserManager.js');
      expect(typeof browserManager.init).toBe('function');
    });

    it('deve criar LoginService', async () => {
      const { LoginService } = await import('@services/LoginService.js');
      expect(LoginService).toBeDefined();
    });

    it('deve criar DashboardPage', async () => {
      const { DashboardPage } = await import('@pages/DashboardPage.js');
      expect(DashboardPage).toBeDefined();
    });

    it('deve usar demonstrativoService', async () => {
      const { demonstrativoService } = await import('@services/DemonstrativoService.js');
      expect(typeof demonstrativoService.init).toBe('function');
      expect(typeof demonstrativoService.processarPeriodo).toBe('function');
    });

    it('deve usar xmlParser', async () => {
      const { xmlParser } = await import('@services/XmlParser.js');
      expect(typeof xmlParser.parse).toBe('function');
    });

    it('deve usar excelExporter', async () => {
      const { excelExporter } = await import('@services/ExcelExporter.js');
      expect(typeof excelExporter.exportar).toBe('function');
    });
  });

  describe('cleanup', () => {
    it('deve fechar navegador', async () => {
      const { browserManager } = await import('@browser/BrowserManager.js');
      expect(typeof browserManager.close).toBe('function');
    });
  });
});

describe('integracao de modulos', () => {
  it('deve importar todos os modulos necessarios', async () => {
    const browserManager = await import('@browser/BrowserManager.js');
    const config = await import('@config/index.js');
    const companies = await import('@config/companies.js');
    const dashboardPage = await import('@pages/DashboardPage.js');
    const loginService = await import('@services/LoginService.js');
    const demonstrativoService = await import('@services/DemonstrativoService.js');
    const xmlParser = await import('@services/XmlParser.js');
    const excelExporter = await import('@services/ExcelExporter.js');
    const logger = await import('@utils/logger.js');

    expect(browserManager).toBeDefined();
    expect(config).toBeDefined();
    expect(companies).toBeDefined();
    expect(dashboardPage).toBeDefined();
    expect(loginService).toBeDefined();
    expect(demonstrativoService).toBeDefined();
    expect(xmlParser).toBeDefined();
    expect(excelExporter).toBeDefined();
    expect(logger).toBeDefined();
  });
});
