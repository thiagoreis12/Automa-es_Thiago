import { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';

/**
 * Page Object para o Dashboard do Cassi-Recebimento (pos-login)
 */
export class DashboardPage extends BasePage {
  private readonly selectors = {
    // Indicadores de pagina carregada
    userPanel: '.user-panel',
    sidebarMenu: '.sidebar-menu',
  };

  // Seletores por TEXTO (robustos a mudanca de versao/ID do portal).
  // O menu ja migrou de "TISS 4.01" para "TISS 4.03"; a regex cobre qualquer 4.x.
  private readonly menuPaiRegex = /Demonstrativos de Pagamentos TISS 4/i;
  private readonly menuAnaliseRegex = /An[aá]lise de Contas/i;

  constructor(page: Page) {
    super(page);
  }

  /**
   * Aguarda o dashboard carregar completamente
   */
  async waitForDashboard(): Promise<void> {
    logger.info('Aguardando dashboard carregar...');
    await this.page.waitForSelector(this.selectors.userPanel, { state: 'visible', timeout: 30000 });
    await this.page.waitForSelector(this.selectors.sidebarMenu, { state: 'visible', timeout: 30000 });
    await sleep(1000);

    // Fecha tour/tutorial e modais informativos se estiverem abertos
    await this.dismissTour();
    await this.dismissModal();

    logger.info('Dashboard carregado');
  }

  /**
   * Fecha modais informativos (ex.: "MENSAGEM IMPORTANTE - Padrao TISS Mat/Med")
   * que aparecem sobre o dashboard e bloqueiam os cliques no menu.
   */
  private async dismissModal(): Promise<void> {
    try {
      // Marca eventual checkbox de ciencia
      const ciente = this.page.getByText(/Li e estou ciente/i).first();
      if (await ciente.isVisible({ timeout: 2000 }).catch(() => false)) {
        const chk = this.page.locator('input[type="checkbox"]:visible').first();
        await chk.check({ timeout: 2000 }).catch(() => {});
      }

      // Clica em "Fechar" se houver
      const fechar = this.page.getByRole('button', { name: /^Fechar$/i }).first();
      if (await fechar.isVisible({ timeout: 2000 }).catch(() => false)) {
        await fechar.click({ timeout: 3000 }).catch(() => {});
        await sleep(500);
      }
    } catch {
      // ignora
    }

    // Fallback: remove overlays remanescentes via JS
    await this.clearOverlays();
  }

  /**
   * Remove via JS quaisquer overlays (modais informativos, backdrops) que
   * interceptam cliques. Idempotente e seguro chamar antes de cada clique de
   * menu — o portal Cassi as vezes injeta o modal "modal-mensagem" com atraso
   * (data-backdrop="static"), DEPOIS do dismissModal inicial, e ele passa a
   * bloquear o clique no menu. Inclui #modal-mensagem explicitamente.
   */
  private async clearOverlays(): Promise<void> {
    await this.page
      .evaluate(() => {
        document
          .querySelectorAll('#modal-mensagem, .modal-backdrop, .modal.show, .modal.in, .bs-modal, .swal2-container')
          .forEach((el) => el.remove());
        document.body.classList.remove('modal-open');
        document.body.style.overflow = '';
      })
      .catch(() => {});
  }

  /**
   * Fecha o tour/tutorial via JavaScript
   */
  private async dismissTour(): Promise<void> {
    try {
      await this.page.evaluate(() => {
        // Remove elementos do tour
        document.querySelectorAll('.tour-backdrop, .tour-step, .tour, .introjs-overlay, .introjs-helperLayer').forEach(el => el.remove());

        // Tenta encerrar o tour via API se existir
        if ((window as any).Tour) {
          try { (window as any).Tour.end(); } catch {}
        }
        if ((window as any).introJs) {
          try { (window as any).introJs().exit(); } catch {}
        }

        // Remove classes que bloqueiam scroll
        document.body.classList.remove('tour-open', 'introjs-open');
      });

      logger.debug('Tour removido via JavaScript');
    } catch {
      // Ignora erros
    }
  }

  /**
   * Navega para Demonstrativos de Análise de Contas.
   *
   * Usa seletores por texto e sempre opera sobre o item VISIVEL, para nao
   * depender de IDs de menu (que sao especificos da conta) nem da versao TISS.
   */
  async navigateToDemonstrativoAnaliseContas(): Promise<void> {
    logger.info('Navegando para Demonstrativos de Análise de Contas...');

    // Garante que nenhum modal esteja bloqueando os cliques
    await this.dismissModal();

    const linkAnalise = this.page
      .locator('a:visible')
      .filter({ hasText: this.menuAnaliseRegex })
      .first();

    // Se o submenu ainda nao esta visivel, expande o menu pai (TISS 4.x)
    if (!(await linkAnalise.isVisible().catch(() => false))) {
      logger.info('Abrindo menu Demonstrativos de Pagamentos TISS...');
      const menuPai = this.page
        .locator('a:visible')
        .filter({ hasText: this.menuPaiRegex })
        .first();
      await menuPai.waitFor({ state: 'visible', timeout: 30000 });
      // Limpa overlay que possa ter aparecido com atraso e bloquear o clique
      await this.clearOverlays();
      await menuPai.click();
      await sleep(1000);
    }

    await linkAnalise.waitFor({ state: 'visible', timeout: 15000 });
    await this.clearOverlays();
    await linkAnalise.click();

    // networkidle e instavel nesse portal (conexoes abertas); usa domcontentloaded
    await this.page.waitForLoadState('domcontentloaded');
    await sleep(1500);

    logger.info('Pagina de Demonstrativos de Análise de Contas carregada');
  }
}
