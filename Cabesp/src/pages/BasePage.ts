import type { Page } from 'playwright';
import { sleep } from '../utils/retry.js';
import { logger } from '../utils/logger.js';

function parseBrDate(s: string): { day: number; month: number; year: number } {
  const [d, m, y] = s.split('/').map(Number);
  return { day: d, month: m - 1, year: y };
}

export abstract class BasePage {
  protected readonly page: Page;

  protected constructor(page: Page) {
    this.page = page;
  }

  protected async waitAndClick(selector: string, timeout = 30000): Promise<void> {
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.click(selector);
  }

  protected async waitAndFill(selector: string, value: string, timeout = 30000): Promise<void> {
    await this.page.waitForSelector(selector, { state: 'visible', timeout });
    await this.page.fill(selector, value);
  }

  protected async isVisible(selector: string, timeout = 5000): Promise<boolean> {
    try {
      await this.page.waitForSelector(selector, { state: 'visible', timeout });
      return true;
    } catch {
      return false;
    }
  }

  /** Fecha modais/notificacoes (bootstrap) que bloqueiam cliques apos login. */
  protected async dismissOverlays(): Promise<void> {
    for (let round = 0; round < 5; round++) {
      const closeSelectors = [
        'button.close[data-dismiss="modal"]',
        '.modal.show button.close',
        'button:has-text("Fechar")',
        'button:has-text("OK")',
      ];

      let clickedAny = false;
      for (const sel of closeSelectors) {
        const btn = this.page.locator(sel).first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click({ force: true }).catch(() => {});
          await sleep(400);
          clickedAny = true;
        }
      }

      if (!clickedAny) break;
    }
  }

  /**
   * Datepicker estilo bootstrap-datepicker/tempus-dominus: abre o input, navega
   * meses via botao "prev"/"next" e clica na celula do dia (td.day, ignorando
   * .old/.new/.disabled de meses adjacentes).
   */
  protected async setDateViaPicker(inputSelector: string, dateBr: string): Promise<void> {
    const { day, month, year } = parseBrDate(dateBr);
    const input = this.page.locator(inputSelector);
    await input.click();
    await sleep(400);

    const picker = this.page
      .locator('.datepicker-days, .bootstrap-datetimepicker-widget, .ui-datepicker-div, .datepicker.dropdown-menu')
      .first();
    await picker.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});

    const switchSelectors = ['.datepicker-switch', '.picker-switch', '.ui-datepicker-title'];
    const prevSelectors = ['.prev', '.ui-datepicker-prev', '[data-action="previous"]'];
    const nextSelectors = ['.next', '.ui-datepicker-next', '[data-action="next"]'];

    for (let attempt = 0; attempt < 36; attempt++) {
      let header = '';
      for (const sel of switchSelectors) {
        const el = this.page.locator(sel).first();
        if (await el.isVisible().catch(() => false)) {
          header = ((await el.textContent()) || '').trim();
          break;
        }
      }

      const mesesPt = [
        'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
        'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
      ];
      const headerLower = header.toLowerCase();
      const mesAtual = mesesPt.findIndex((m) => headerLower.includes(m));
      const anoMatch = header.match(/\d{4}/);
      const anoAtual = anoMatch ? parseInt(anoMatch[0], 10) : NaN;

      if (!header || mesAtual === -1 || Number.isNaN(anoAtual)) {
        logger.warn(`Datepicker: nao foi possivel ler o cabecalho ("${header}") — tentando clicar direto no dia`);
        break;
      }

      const deltaMonths = (year - anoAtual) * 12 + (month - mesAtual);
      if (deltaMonths === 0) break;

      const navSelectors = deltaMonths < 0 ? prevSelectors : nextSelectors;
      let clicked = false;
      for (const sel of navSelectors) {
        const btn = this.page.locator(sel).first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click().catch(() => {});
          clicked = true;
          break;
        }
      }
      if (!clicked) {
        logger.warn('Datepicker: botao prev/next nao encontrado');
        break;
      }
      await sleep(250);
    }

    const dayCell = this.page
      .locator('td.day:not(.old):not(.new):not(.disabled), a.ui-state-default:not(.ui-state-disabled)')
      .filter({ hasText: new RegExp(`^${day}$`) })
      .first();

    const pickedViaCalendar = await dayCell
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(async () => {
        await dayCell.click();
        return true;
      })
      .catch(() => false);

    if (!pickedViaCalendar) {
      logger.warn(`Datepicker: dia ${day} indisponivel — preenchendo input diretamente com ${dateBr}`);
      await input.fill('');
      await input.fill(dateBr);
      await input.press('Tab').catch(() => {});
    }

    await sleep(300);
  }
}
