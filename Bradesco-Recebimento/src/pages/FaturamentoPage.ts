import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger';

const HOME_URL =
  'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/novaHomeSaudeReferenciado.do';

const PAGE_SELECTORS = {
  menuButtonAny: 'button.button_novo_menu, button[class*="cortina-"]',
  faturamentoFallbacks: [
    'button.button_novo_menu:has-text("Faturamento")',
    'button[class*="cortina-"]:has-text("Faturamento")',
    'button.cortina-3',
    'button[class*="cortina"]:has-text("Faturamento")',
  ],
  analiseContaFallbacks: [
    'div.linha_novo_menu:has-text("Analise de Conta Medica")',
    'div.linha_novo_menu:has-text("Análise de Conta Médica")',
    'div.linha_novo_menu:has-text("Analise de Conta")',
  ],
} as const;

const MENU_WAIT_MS = parseInt(process.env.MENU_WAIT_MS || '90000', 10);
const ANALISE_CONTA_SETTLE_MS = parseInt(process.env.ANALISE_CONTA_SETTLE_MS || '5000', 10);

/**
 * Page Object para a pagina de Faturamento
 * Usado apenas para navegar ao contexto correto antes de usar a API
 */
export class FaturamentoPage extends BasePage {
  /**
   * Fecha banners/modais que bloqueiam o menu (cookies, pesquisa NPS, etc.)
   */
  async dismissOverlays(): Promise<void> {
    const selectors = [
      'button:has-text("Aceitar todos")',
      'button:has-text("Aceitar cookies")',
      'button:has-text("Fechar")',
      '.bs-modal__close-btn',
      '.b-fechar-alerta',
    ];

    for (const selector of selectors) {
      try {
        const el = this.page.locator(selector).first();
        if (await el.isVisible({ timeout: 1000 })) {
          await el.click();
          await this.wait(400);
        }
      } catch {
        // overlay pode nao existir
      }
    }

    await this.closeModal();
  }

  private isNavigationError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err);
    return msg.includes('Execution context was destroyed') || msg.includes('navigation');
  }

  /**
   * Aguarda o portal montar o menu dinamico (JSON em #ListaN1 -> montarNovoMenu)
   */
  private async waitForDynamicMenu(): Promise<void> {
    const deadline = Date.now() + MENU_WAIT_MS;

    while (Date.now() < deadline) {
      await this.dismissOverlays();

      let state: { listaCount: number; buttons: { class: string; text: string }[] };
      try {
        state = await this.page.evaluate(() => {
          const listaRaw = document.getElementById('ListaN1')?.textContent?.trim() || '[]';
          let listaCount = 0;
          try {
            const parsed = JSON.parse(listaRaw);
            listaCount = Array.isArray(parsed) ? parsed.length : 0;
          } catch {
            listaCount = -1;
          }

          const montar = (window as { montarNovoMenu?: () => void }).montarNovoMenu;
          if (typeof montar === 'function' && listaCount > 0) {
            montar();
          }

          const buttons = Array.from(
            document.querySelectorAll('button.button_novo_menu, button[class*="cortina-"]')
          ).map((button) => ({
            class: button.className,
            text: (button.textContent || '').replace(/\s+/g, ' ').trim(),
          }));

          return { listaCount, buttons };
        });
      } catch (err) {
        if (this.isNavigationError(err)) {
          await this.page.waitForLoadState('domcontentloaded').catch(() => {});
          await this.wait(1000);
          continue;
        }
        throw err;
      }

      if (state.buttons.length > 0) {
        logger.info(
          `Menu dinamico carregado (${state.buttons.length} botao(oes)): ${state.buttons.map((b) => b.text).join(', ')}`
        );
        return;
      }

      // ListaN1 pode demorar a popular; so falha apos o timeout total do polling.
      await this.wait(1000);
    }

    throw new Error(
      `Menu Faturamento nao carregou apos ${MENU_WAIT_MS / 1000}s. ` +
        'Conta sem menu de Faturamento no portal Bradesco (ListaN1 vazio). ' +
        'Verifique permissoes do usuario/CNPJ no portal ou use credenciais com acesso a Faturamento.'
    );
  }

  /**
   * Garante home carregada e menu dinamico montado
   */
  private async ensureHomeReady(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
    await this.wait(2000);

    if (!this.page.url().includes('novaHomeSaudeReferenciado')) {
      logger.info('Navegando para home do portal...');
      await this.page.goto(HOME_URL, { waitUntil: 'domcontentloaded' });
      await this.wait(2000);
    }

    await this.waitForDynamicMenu();
  }

  /**
   * Clica no primeiro seletor visivel da lista
   */
  private async clickFirstVisible(selectors: readonly string[], label: string): Promise<void> {
    for (const selector of selectors) {
      try {
        await this.page.waitForSelector(selector, { state: 'visible', timeout: 5000 });
        await this.wait(500);
        await this.page.click(selector);
        logger.info(`${label} clicado (${selector})`);
        return;
      } catch {
        // tenta proximo seletor
      }
    }

    const debug = await this.page.evaluate(() =>
      Array.from(document.querySelectorAll('button.button_novo_menu, button[class*="cortina"]')).map(
        (button) => ({
          class: button.className,
          text: (button.textContent || '').trim(),
        })
      )
    );
    logger.error(`Botoes de menu disponiveis: ${JSON.stringify(debug)}`);
    throw new Error(`${label} nao encontrado na home`);
  }

  async openFaturamentoMenu(): Promise<void> {
    logger.info('Navegando para Faturamento...');
    await this.ensureHomeReady();
    await this.clickFirstVisible(PAGE_SELECTORS.faturamentoFallbacks, 'Botao Faturamento');
    await this.wait(1500);
  }

  async openAnaliseConta(): Promise<void> {
    logger.info('Aguardando menu Analise de Conta Medica...');
    await this.clickFirstVisible(PAGE_SELECTORS.analiseContaFallbacks, 'Analise de Conta Medica');
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
    await this.wait(ANALISE_CONTA_SETTLE_MS);
  }

  async closeModal(): Promise<void> {
    try {
      await this.page.evaluate(() => {
        const closeBtn = document.querySelector('.bs-modal__close-btn') as HTMLElement;
        if (closeBtn) closeBtn.click();
      });
      await this.wait(500);
    } catch {
      // Modal pode nao estar aberto
    }
  }

  async navigateToAnaliseConta(): Promise<void> {
    await this.openFaturamentoMenu();
    await this.openAnaliseConta();
  }
}
