import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Page, Frame } from 'playwright';

// Mock logger
vi.mock('@utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock fs
vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(true),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn()
}));

describe('DemonstrativoService', () => {
  let mockPage: Page;
  let mockFrame: Frame;
  let mockNewPage: Page;

  beforeEach(() => {
    vi.clearAllMocks();

    mockFrame = {
      $: vi.fn().mockResolvedValue({
        fill: vi.fn().mockResolvedValue(undefined),
        click: vi.fn().mockResolvedValue(undefined),
        isChecked: vi.fn().mockResolvedValue(false),
        check: vi.fn().mockResolvedValue(undefined),
        getAttribute: vi.fn().mockResolvedValue('http://example.com')
      }),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      $$: vi.fn().mockResolvedValue([])
    } as unknown as Frame;

    mockNewPage = {
      url: vi.fn().mockReturnValue('https://example.com/result'),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      evaluate: vi.fn().mockResolvedValue({
        txtIdSolic: '123',
        txtQtdeXML: '1'
      }),
      $$: vi.fn().mockResolvedValue([]),
      close: vi.fn().mockResolvedValue(undefined),
      content: vi.fn().mockResolvedValue('<html></html>'),
      waitForEvent: vi.fn().mockResolvedValue({
        saveAs: vi.fn().mockResolvedValue(undefined)
      })
    } as unknown as Page;

    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      frames: vi.fn().mockReturnValue([
        { url: () => 'about:blank' },
        { url: () => 'https://example.com/Demonstrativo' }
      ]),
      $: vi.fn().mockResolvedValue({
        getAttribute: vi.fn().mockResolvedValue('http://example.com/iframe'),
        contentFrame: vi.fn().mockResolvedValue(mockFrame)
      }),
      context: vi.fn().mockReturnValue({
        waitForEvent: vi.fn().mockResolvedValue(mockNewPage)
      })
    } as unknown as Page;
  });

  it('should export DemonstrativoService class', async () => {
    const { DemonstrativoService } = await import('../DemonstrativoService.js');
    expect(DemonstrativoService).toBeDefined();
  });

  it('should create instance', async () => {
    const { DemonstrativoService } = await import('../DemonstrativoService.js');
    const service = new DemonstrativoService(mockPage);
    expect(service).toBeDefined();
  });

  describe('gerarDemonstrativoXML', () => {
    it('should return error when iframe not found', async () => {
      (mockPage.frames as ReturnType<typeof vi.fn>).mockReturnValue([
        { url: () => 'about:blank' }
      ]);
      (mockPage.$ as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (mockPage.waitForSelector as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Timeout'));

      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(mockPage);

      const result = await service.gerarDemonstrativoXML('01/2025', '12345678000199', 'Test', 'TISS402');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should return success false when no download params found', async () => {
      (mockNewPage.evaluate as ReturnType<typeof vi.fn>).mockResolvedValue({
        txtIdSolic: '',
        txtQtdeXML: ''
      });

      // Return the frame directly from frames()
      (mockPage.frames as ReturnType<typeof vi.fn>).mockReturnValue([
        { url: () => 'https://example.com/Demonstrativo', ...mockFrame }
      ]);

      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(mockPage);

      const result = await service.gerarDemonstrativoXML('01/2025', '12345678000199', 'Test', 'TISS402');

      expect(result.success).toBe(false);
    });
  });

  describe('gerarDemonstrativoPagamentoXML', () => {
    // Novo fluxo (portal modernizado): form Angular nativo TISS 4.03 ->
    // preenche periodo (mm/aaaa), marca radio 4.03, clica "Gerar Arquivo XML"
    // e captura o download (ZIP). Sem iframe ASP legado.

    function mockPagamentoPage(botaoHabilitado: boolean): Page {
      return {
        // Handle truthy = o form Angular (campo mm/aaaa) renderizou. Os testes
        // deste bloco exercitam os ramos de "sem dados" (botao desabilitado /
        // sem download), que so fazem sentido com o form JA renderizado.
        waitForSelector: vi.fn().mockResolvedValue({}),
        waitForTimeout: vi.fn().mockResolvedValue(undefined),
        evaluate: vi.fn().mockResolvedValue(true),
        locator: vi.fn().mockImplementation((sel: string) => {
          if (sel.includes('radio')) {
            return { count: vi.fn().mockResolvedValue(1), first: () => ({ check: vi.fn().mockResolvedValue(undefined) }) };
          }
          // botao "Gerar Arquivo XML"
          return { first: () => ({ isEnabled: vi.fn().mockResolvedValue(botaoHabilitado), click: vi.fn().mockResolvedValue(undefined) }) };
        }),
        waitForEvent: vi.fn().mockResolvedValue(null),
      } as unknown as Page;
    }

    it('retorna noFiles quando o botao "Gerar Arquivo XML" esta desabilitado (sem dados)', async () => {
      const page = mockPagamentoPage(false);
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(page);

      const result = await service.gerarDemonstrativoPagamentoXML('01/2025', '12345678000199', 'Test', 'TISS402');

      expect(result.success).toBe(true);
      expect(result.noFiles).toBe(true);
    });

    it('retorna noFiles quando o clique nao dispara download', async () => {
      // botao habilitado, mas waitForEvent('download') resolve null (sem dados)
      const page = mockPagamentoPage(true);
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(page);

      const result = await service.gerarDemonstrativoPagamentoXML('01/2025', '12345678000199', 'Test', 'TISS402');

      expect(result.success).toBe(true);
      expect(result.noFiles).toBe(true);
    });

    it('retorna renderFailed (NAO noFiles) quando o campo de periodo nao renderiza', async () => {
      const page = mockPagamentoPage(true);
      (page.waitForSelector as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Timeout 20000ms exceeded'));

      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(page);

      const result = await service.gerarDemonstrativoPagamentoXML('01/2025', '12345678000199', 'Test', 'TISS402');

      // Form nao renderizou -> NAO e "sem dados": tem que ser renderFailed, nunca noFiles.
      expect(result.success).toBe(false);
      expect(result.renderFailed).toBe(true);
      expect(result.noFiles).toBeFalsy();
    });
  });

  describe('probes de saúde da sessão (validação forte)', () => {
    it('pagamentoFormRenderiza: true quando o campo mm/aaaa aparece', async () => {
      const page = { waitForSelector: vi.fn().mockResolvedValue({}) } as unknown as Page;
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(page);
      expect(await service.pagamentoFormRenderiza(100)).toBe(true);
    });

    it('pagamentoFormRenderiza: false quando o campo não aparece (sessão morta)', async () => {
      const page = { waitForSelector: vi.fn().mockRejectedValue(new Error('Timeout')) } as unknown as Page;
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(page);
      expect(await service.pagamentoFormRenderiza(100)).toBe(false);
    });

    it('analiseFormRenderiza: false quando o iframe não sobe (sessão morta)', async () => {
      const page = {
        waitForSelector: vi.fn().mockRejectedValue(new Error('Timeout')),
        waitForTimeout: vi.fn().mockResolvedValue(undefined),
        frames: vi.fn().mockReturnValue([{ url: () => 'about:blank' }]),
        $: vi.fn().mockResolvedValue(null),
      } as unknown as Page;
      const { DemonstrativoService } = await import('../DemonstrativoService.js');
      const service = new DemonstrativoService(page);
      expect(await service.analiseFormRenderiza(100)).toBe(false);
    });
  });
});
