import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger';

/**
 * Seletores da pagina principal
 */
const PAGE_SELECTORS = {
  faturamentoButton: 'button.cortina-3',
  analiseContaMenu: 'div.linha_novo_menu:has-text("Analise de Conta Medica")',
  modalCloseButton: '.bs-modal__close-btn'
} as const;

/**
 * Page Object para a pagina de Faturamento
 * Usado apenas para navegar ao contexto correto antes de usar a API
 */
export class FaturamentoPage extends BasePage {
  /**
   * Clica no menu Faturamento
   */
  async openFaturamentoMenu(): Promise<void> {
    logger.info('Navegando para Faturamento...');
    await this.page.waitForSelector(PAGE_SELECTORS.faturamentoButton, { timeout: 15000 });
    await this.wait(1000);
    await this.page.click(PAGE_SELECTORS.faturamentoButton);
    logger.info('Botao Faturamento clicado');
    await this.wait(1500);
  }

  /**
   * Clica em Analise de Conta Medica
   */
  async openAnaliseConta(): Promise<void> {
    logger.info('Aguardando menu Analise de Conta Medica...');
    await this.page.waitForSelector(PAGE_SELECTORS.analiseContaMenu, { timeout: 10000 });
    await this.wait(500);
    await this.page.click(PAGE_SELECTORS.analiseContaMenu);
    logger.info('Analise de Conta Medica clicado');
    await this.wait(2000);
  }

  /**
   * Fecha o modal se estiver aberto
   */
  async closeModal(): Promise<void> {
    try {
      await this.page.evaluate(() => {
        const closeBtn = document.querySelector('.bs-modal__close-btn') as HTMLElement;
        if (closeBtn) closeBtn.click();
      });
      await this.wait(1000);
    } catch {
      // Modal pode nao estar aberto
    }
  }

  /**
   * Navega para Faturamento > Analise de Conta Medica
   */
  async navigateToAnaliseConta(): Promise<void> {
    await this.openFaturamentoMenu();
    await this.openAnaliseConta();
  }

}
