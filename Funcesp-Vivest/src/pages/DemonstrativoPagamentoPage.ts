import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const clinicaDownloads = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js'));
import { config } from '@config/index.js';
import type { Competencia } from '@config/dates.js';
import { BasePage } from './BasePage.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';
import { sanitizeForFilename } from '@utils/sanitize.js';

export class DemonstrativoPagamentoPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  private readonly selectors = {
    menuRelatorios: 'i.grupo-menu-relatorios-icon',
    menuDemonstrativo: '.demonstrativo-pagamento-icon, [data-id="menu_bd92b8c5-c0f1-43a4-a1a2-887d69ea021f"]',
    calendario: 'span.fa-calendar',
    pesquisar: '#pesquisar-btn',
    verXml: 'i.codigo-icon[title="Ver XML"]',
    salvarXml: 'button[data-bind*="salvarXML"]',
    fecharModal: 'button[data-dismiss="modal"]',
    modalAberto: '#operation-modal.modal.in, .modal.in',
  };

  private async dismissOverlays(): Promise<void> {
    await this.closeOpenModals();

    await this.page.evaluate(() => {
      document.querySelectorAll('.noty_modal, .noty_bar, .noty_container').forEach((el) => el.remove());
    });
    await sleep(300);
  }

  private async closeOpenModals(): Promise<void> {
    const modal = this.page.locator(this.selectors.modalAberto).first();
    if (!(await modal.isVisible().catch(() => false))) return;

    const fechar = modal.locator(this.selectors.fecharModal).first();
    if (await fechar.isVisible()) {
      await fechar.click();
      await sleep(600);
    }
  }

  async navigateFromHome(): Promise<void> {
    logger.info('Abrindo menu Relatorios...');
    const menuRelatorios = this.page.locator(this.selectors.menuRelatorios).first();
    await menuRelatorios.waitFor({ state: 'visible', timeout: 90000 });
    await menuRelatorios.click();
    await sleep(1000);

    logger.info('Abrindo Demonstrativo de Pagamento...');
    const demo = this.page.locator(this.selectors.menuDemonstrativo).first();
    await demo.waitFor({ state: 'visible', timeout: 30000 });
    await demo.click();
    await this.page.waitForLoadState('domcontentloaded');
    await sleep(1500);
  }

  async selectCompetencia(competencia: Competencia): Promise<void> {
    logger.info(`Selecionando competencia ${competencia.label}...`);

    await this.dismissOverlays();
    await this.page.locator(this.selectors.pesquisar).waitFor({ state: 'visible', timeout: 30000 });

    const dateInput = this.page
      .locator('.input-group.date.small input.form-control.small')
      .filter({ visible: true })
      .first();

    await dateInput.waitFor({ state: 'visible', timeout: 15000 });
    await dateInput.scrollIntoViewIfNeeded();
    await dateInput.fill(competencia.label, { force: true });
    await dateInput.press('Tab');
    await sleep(400);
  }

  async pesquisar(): Promise<void> {
    await this.dismissOverlays();
    await this.page.locator(this.selectors.pesquisar).click({ force: true });
    await this.page
      .locator(`${this.selectors.pesquisar} .fa-spin`)
      .waitFor({ state: 'hidden', timeout: 30000 })
      .catch(() => {});
    await sleep(1000);
  }

  async hasXmlResult(): Promise<boolean> {
    return this.isVisible(this.selectors.verXml, 8000);
  }

  async downloadXml(companyName: string, competencia: Competencia): Promise<boolean> {
    await this.dismissOverlays();

    const verXml = this.page.locator(this.selectors.verXml).first();
    await verXml.click({ force: true });
    await sleep(1500);

    const modal = this.page.locator(this.selectors.modalAberto).last();
    await modal.waitFor({ state: 'visible', timeout: 15000 });

    const { clinica, subclinica } = clinicaDownloads.resolveEmpresa(sanitizeForFilename(companyName));
    const downloadDir = process.env.DOWNLOADS_DIR?.trim()
      ? path.join(config.paths.downloads, 'Pagamento', sanitizeForFilename(companyName))
      : clinicaDownloads.pathDemonstrativoPagamento(clinica, 'Funcesp Vivest', subclinica);
    fs.mkdirSync(downloadDir, { recursive: true });

    const filename = `pagamento_${competencia.label.replace('/', '-')}.xml`;
    const targetPath = path.join(downloadDir, filename);

    const salvarBtn = modal.locator(this.selectors.salvarXml).first();
    await salvarBtn.waitFor({ state: 'visible', timeout: 15000 });

    try {
      const [download] = await Promise.all([
        this.page.waitForEvent('download', { timeout: 15000 }),
        salvarBtn.click(),
      ]);
      await download.saveAs(targetPath);
    } catch {
      const xmlContent =
        (await modal.locator('textarea, pre, code').first().textContent())?.trim() ||
        (await modal.locator('.modal-body').first().innerText())?.trim();

      if (!xmlContent || !xmlContent.includes('<')) {
        throw new Error('Conteudo XML nao encontrado no modal');
      }

      fs.writeFileSync(targetPath, xmlContent, 'utf-8');
    }

    logger.info(`XML salvo: ${targetPath}`);
    await sleep(800);
    await this.dismissOverlays();
    return true;
  }

  async processCompetencia(companyName: string, competencia: Competencia): Promise<boolean> {
    try {
      await this.selectCompetencia(competencia);
      await this.pesquisar();

      if (!(await this.hasXmlResult())) {
        logger.info(`Competencia ${competencia.label}: sem demonstrativo no portal`);
        return false;
      }

      return await this.downloadXml(companyName, competencia);
    } finally {
      await this.dismissOverlays();
    }
  }
}
