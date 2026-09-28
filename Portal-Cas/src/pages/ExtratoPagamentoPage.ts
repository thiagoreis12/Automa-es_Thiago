import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { BasePage } from './BasePage.js';
import { PASTAS, pastaDemonstrativo } from '../config/index.js';
import { RELATORIOS_EXTRATO, type RelatorioConfig } from '../config/companies.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';
import type { TipoDownload } from '../utils/cli.js';
import { isForceRedownload } from '../config/index.js';

export interface ExtratoDownloads {
  pagamento: string[];
  analise: string[];
}

export class ExtratoPagamentoPage extends BasePage {
  private readonly selectors = {
    dataInicio: '#dataInicioFiltro',
    dataFim: '#dataFimFiltro',
    pesquisar: 'a.btn[href*="fConsultar"], a.btn:has-text("Pesquisar")',
    relatorios: 'select[id^="ext-relatorios"]',
  };

  constructor(page: Page) {
    super(page);
  }

  async navigateToExtrato(): Promise<void> {
    logger.info('Abrindo Extrato de Pagamento...');

    if (await this.isVisible(this.selectors.dataInicio, 3000)) {
      return;
    }

    await this.dismissOverlays();

    const origin = new URL(this.page.url()).origin;
    const extratoUrl = `${origin}/mvautorizadorguias/guia/guia_extrato_pagamento.jsp`;
    logger.info(`Navegando para: ${extratoUrl}`);
    await this.page.goto(extratoUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(2000);

    if (!(await this.isVisible(this.selectors.dataInicio, 5000))) {
      await this.dismissOverlays();
      const menu = this.page.getByRole('link', { name: 'Extrato de Pagamento' }).first();
      if (await menu.isVisible().catch(() => false)) {
        await Promise.all([
          this.page.waitForURL(/guia_extrato_pagamento|extrato_pagamento/, { timeout: 30000 }).catch(() => {}),
          menu.click({ force: true }),
        ]);
        await sleep(2000);
      }
    }

    await this.page.locator(this.selectors.dataInicio).waitFor({ state: 'visible', timeout: 30000 });
  }

  async setPeriodo(inicio: string, fim: string): Promise<void> {
    logger.info(`Periodo (extrato): ${inicio} -> ${fim}`);
    await this.setDateViaPicker(this.selectors.dataInicio, inicio);
    await this.setDateViaPicker(this.selectors.dataFim, fim);
  }

  async pesquisar(): Promise<void> {
    logger.info('Pesquisando extrato...');
    await this.page.locator(this.selectors.pesquisar).first().click();
    await sleep(4000);
  }

  private relatorioSelects() {
    return this.page.locator(this.selectors.relatorios);
  }

  async hasResultados(): Promise<boolean> {
    return (await this.relatorioSelects().count()) > 0;
  }

  private pastaNome(rel: RelatorioConfig): string {
    return PASTAS[rel.pasta];
  }

  async downloadRelatorioNaLinha(
    linha: number,
    rel: RelatorioConfig,
    operadoraName: string,
    inicio: string,
    fim: string
  ): Promise<string | null> {
    const dir = pastaDemonstrativo(operadoraName, this.pastaNome(rel));
    fs.mkdirSync(dir, { recursive: true });

    const prefix = rel.filePrefix || 'relatorio';
    const baseName = `${prefix}_linha${linha + 1}_${inicio.replace(/\//g, '-')}_a_${fim.replace(/\//g, '-')}`;
    const filePath = path.join(dir, `${baseName}.pdf`);

    if (!isForceRedownload() && fs.existsSync(filePath) && fs.statSync(filePath).size > 1000) {
      logger.info(`Ja existe, pulando: ${filePath}`);
      return filePath;
    }

    const select = this.relatorioSelects().nth(linha);
    if (!(await select.isVisible().catch(() => false))) {
      logger.warn(`Select de relatorio nao visivel na linha ${linha + 1}`);
      return null;
    }

    const popupPromise = this.page.context().waitForEvent('page', { timeout: 30000 });
    logger.info(`Selecionando ${rel.label} (linha ${linha + 1})...`);
    await select.selectOption('0').catch(() => {});
    await sleep(400);
    await select.selectOption(rel.value);
    await sleep(1500);

    let popup;
    try {
      popup = await popupPromise;
    } catch {
      logger.warn(`Nenhuma nova aba para ${rel.label} linha ${linha + 1}`);
      return null;
    }

    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    await sleep(2000);

    const pdfUrl = popup.url();
    logger.info(`URL do relatorio: ${pdfUrl}`);

    try {
      const saveBody = (body: Buffer): boolean => {
        const isPdf = body.length > 4 && body.subarray(0, 4).toString() === '%PDF';
        if (!isPdf && body.length < 5000) {
          logger.warn(`Conteudo pequeno (${body.length} bytes) — pode estar vazio`);
          return false;
        }
        fs.writeFileSync(filePath, body);
        logger.info(`Arquivo salvo: ${filePath} (${body.length} bytes)`);
        return true;
      };

      if (/\.pdf/i.test(pdfUrl) || /ServletRelatorios/i.test(pdfUrl)) {
        const response = await popup.context().request.get(pdfUrl);
        if (!response.ok()) throw new Error(`HTTP ${response.status()}`);
        const body = Buffer.from(await response.body());
        if (saveBody(body)) {
          await popup.close().catch(() => {});
          return filePath;
        }
      }

      const iframePdf = popup.locator('iframe[src*=".pdf"], embed[type="application/pdf"]').first();
      if (await iframePdf.isVisible().catch(() => false)) {
        const src = (await iframePdf.getAttribute('src')) || '';
        if (src) {
          const abs = new URL(src, pdfUrl).href;
          const response = await popup.context().request.get(abs);
          if (response.ok()) {
            const body = Buffer.from(await response.body());
            if (saveBody(body)) {
              await popup.close().catch(() => {});
              return filePath;
            }
          }
        }
      }

      const downloadBtn = popup.locator('cr-icon-button#save, [aria-label="Baixar"], [title="Baixar"]').first();
      await downloadBtn.waitFor({ state: 'visible', timeout: 30000 });
      const [download] = await Promise.all([
        popup.waitForEvent('download', { timeout: 60000 }),
        downloadBtn.click(),
      ]);
      await download.saveAs(filePath);
      logger.info(`Arquivo salvo: ${filePath}`);
      await popup.close().catch(() => {});
      return filePath;
    } catch (error) {
      logger.warn(`Download falhou: ${error instanceof Error ? error.message : error}`);
      await popup.close().catch(() => {});
      return null;
    }
  }

  private relatoriosDoTipo(tipo: TipoDownload): RelatorioConfig[] {
    if (tipo === 'pagamento') return RELATORIOS_EXTRATO.filter((r) => r.pasta === 'pagamento');
    if (tipo === 'analise') return RELATORIOS_EXTRATO.filter((r) => r.pasta === 'analiseConta');
    return RELATORIOS_EXTRATO;
  }

  async processJanela(
    operadoraName: string,
    _unidadeId: string,
    inicio: string,
    fim: string,
    tipo: TipoDownload = 'extrato'
  ): Promise<ExtratoDownloads> {
    await this.setPeriodo(inicio, fim);
    await this.pesquisar();

    const out: ExtratoDownloads = { pagamento: [], analise: [] };

    if (!(await this.hasResultados())) {
      logger.info(`Sem resultados de extrato para ${inicio} -> ${fim}`);
      return out;
    }

    const linhas = await this.relatorioSelects().count();
    logger.info(`Linhas de extrato: ${linhas}`);

    for (const rel of this.relatoriosDoTipo(tipo)) {
      for (let i = 0; i < linhas; i++) {
        const saved = await this.downloadRelatorioNaLinha(i, rel, operadoraName, inicio, fim);
        if (saved) {
          if (rel.pasta === 'pagamento') out.pagamento.push(saved);
          else out.analise.push(saved);
        }
        await sleep(800);
      }
    }

    return out;
  }
}
