import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { BasePage } from './BasePage.js';
import { config, pastaFaturamento } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { sleep, sanitizeForFilename } from '../utils/retry.js';

const FALLBACK_URLS = [
  '/mvautorizadorguias/guia/guia_consulta_lotes.jsp',
  '/mvautorizadorguias/guia/guia_faturamento.jsp',
  '/mvautorizadorguias/guia/guia_lote_faturamento.jsp',
  '/mvautorizadorguias/guia/guia_consulta_protocolo.jsp',
  '/mvautorizadorguias/guia/guia_protocolo.jsp',
];

export class FaturamentoPage extends BasePage {
  private readonly selectors = {
    dtInicial: '#dtInicial',
    dtFinal: '#dtFinal',
    tpOperacao: '#tpOperacao',
    status: '#cdStatusProtocolo',
    pesquisar: 'button[onclick*="fPesquisar"], button:has-text("Pesquisar")',
    downloadIcon: 'i.fa-download[title*="Download XML Lote"], i.fa-download.fa-2x',
    archiveIcon: 'i.fa-archive',
  };

  constructor(page: Page) {
    super(page);
  }

  /** Abre a tela de Lotes de Faturamento pelo menu ou por URLs de fallback. */
  async navigateToFaturamento(): Promise<void> {
    logger.info('Abrindo Lotes de Faturamento...');
    await this.dismissOverlays();

    if (await this.isVisible(this.selectors.dtInicial, 2500)) {
      return;
    }

    const clicked = await this.clickArquivoMenu();
    if (clicked) {
      await sleep(2000);
      if (await this.isVisible(this.selectors.dtInicial, 8000)) return;
    }

    const origin = new URL(this.page.url()).origin;
    for (const rel of FALLBACK_URLS) {
      logger.info(`Tentando URL de faturamento: ${rel}`);
      await this.page.goto(`${origin}${rel}`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await sleep(1500);
      if (await this.isVisible(this.selectors.dtInicial, 4000)) return;
    }

    await this.page.locator(this.selectors.dtInicial).waitFor({ state: 'visible', timeout: 20000 });
  }

  private async clickArquivoMenu(): Promise<boolean> {
    const candidates = [
      this.page.locator('#menu_faturamento'),
      this.page.locator('a:has(i.fa-archive)'),
      this.page.locator('a[href*="faturamento"], a[href*="lote"]'),
      this.page.locator(this.selectors.archiveIcon),
    ];

    for (const loc of candidates) {
      const first = loc.first();
      if (await first.isVisible().catch(() => false)) {
        logger.info('Clicando no menu de faturamento (fa-archive)...');
        await first.click({ force: true }).catch(() => {});
        return true;
      }
    }

    const icon = this.page.locator(this.selectors.archiveIcon).first();
    if (await icon.count()) {
      const parent = icon.locator('xpath=ancestor::a[1]');
      if (await parent.count()) {
        await parent.click({ force: true }).catch(() => {});
      } else {
        await icon.click({ force: true }).catch(() => {});
      }
      return true;
    }

    return false;
  }

  async setFiltros(inicio: string, fim: string): Promise<void> {
    logger.info(`Periodo (faturamento): ${inicio} -> ${fim}`);

    const tp = this.page.locator(this.selectors.tpOperacao);
    if (await tp.isVisible().catch(() => false)) {
      await tp.selectOption(config.tpOperacao);
      await sleep(300);
    }

    await this.setDateViaPicker(this.selectors.dtInicial, inicio);
    await this.setDateViaPicker(this.selectors.dtFinal, fim);

    const status = this.page.locator(this.selectors.status);
    await status.waitFor({ state: 'visible', timeout: 15000 });
    await status.selectOption(config.statusProtocolo);
    logger.info(`Status protocolo: LIBERADO PARA PAGAMENTO (value=${config.statusProtocolo})`);
    await sleep(400);
  }

  async pesquisar(): Promise<void> {
    logger.info('Pesquisando lotes de faturamento...');
    await this.page.locator(this.selectors.pesquisar).first().click();
    await Promise.race([
      this.page.waitForSelector(this.selectors.downloadIcon, { state: 'visible', timeout: 20000 }),
      sleep(8000),
    ]);
    await sleep(1000);
  }

  private downloadIcons() {
    return this.page.locator(this.selectors.downloadIcon);
  }

  async contarLotes(): Promise<number> {
    return this.downloadIcons().count();
  }

  /** Baixa o XML de cada lote listado para downloads/{operadora}/{unidade}/Faturamento/. */
  async baixarLotes(operadoraName: string, unidadeId: string, inicio: string, fim: string): Promise<string[]> {
    const dir = pastaFaturamento(
      sanitizeForFilename(operadoraName),
      sanitizeForFilename(unidadeId)
    );
    fs.mkdirSync(dir, { recursive: true });

    const saved: string[] = [];
    const total = await this.contarLotes();
    logger.info(`Lotes encontrados para ${inicio} -> ${fim}: ${total}`);

    if (!total) {
      logger.info('Nenhum XML de lote liberado neste periodo');
      return saved;
    }

    for (let i = 0; i < total; i++) {
      const icon = this.downloadIcons().nth(i);
      const parent = icon.locator('xpath=ancestor::a[1]');
      const target = (await parent.count()) ? parent : icon;

      try {
        const [download] = await Promise.all([
          this.page.waitForEvent('download', { timeout: 90000 }),
          target.click(),
        ]);

        const suggested = download.suggestedFilename() || `lote_${i + 1}.xml`;
        const safeName = sanitizeForFilename(suggested);
        const filePath = path.join(dir, safeName);

        await download.saveAs(filePath);
        if (fs.existsSync(filePath) && fs.statSync(filePath).size > 100) {
          logger.info(`XML salvo: ${filePath}`);
          saved.push(filePath);
        }
      } catch (error) {
        logger.warn(`Falha no download do lote ${i + 1}/${total}: ${error instanceof Error ? error.message : error}`);
      }

      await sleep(800);
    }

    return saved;
  }

  async processJanela(
    operadoraName: string,
    unidadeId: string,
    inicio: string,
    fim: string
  ): Promise<string[]> {
    await this.setFiltros(inicio, fim);
    await this.pesquisar();
    return this.baixarLotes(operadoraName, unidadeId, inicio, fim);
  }
}
