import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { BasePage } from './BasePage.js';
import { config, pastaExtrato } from '../config/index.js';
import type { RelatorioConfig } from '../config/companies.js';
import { logger } from '../utils/logger.js';
import { sleep, sanitizeForFilename } from '../utils/retry.js';

function parseBrDate(s: string): { day: number; month: number; year: number } {
  const [d, m, y] = s.split('/').map(Number);
  return { day: d, month: m - 1, year: y };
}

/** Uma linha do grid do Extrato de Pagamento = um repasse (NF ou "REC" de glosa). */
export interface LinhaExtrato {
  /** id do <select id="ext-relatorios-N"> daquela linha */
  selectId: string;
  /** posicao no grid (0-based) */
  ordem: number;
  competencia: string;
  idNotaFiscal: string;
  cdRepasse: string;
  liqPago: string;
  prevPgto: string;
  dtPagamento: string;
}

export interface LinhaBaixada {
  linha: LinhaExtrato;
  arquivo: string | null;
  erro?: string;
}

/** Lê todas as linhas do grid sem baixar nada. String p/ evitar o helper __name do tsx. */
const EVAL_LINHAS_EXTRATO = `(() => {
  const T = (el) => (el && el.textContent || '').replace(/\\s+/g, ' ').trim();
  return Array.from(document.querySelectorAll('select[id^="ext-relatorios"]')).map((sel, i) => {
    const tr = sel.closest('tr');
    const tds = tr ? Array.from(tr.querySelectorAll('td')).map(T) : [];
    return {
      selectId: sel.id, ordem: i,
      competencia: tds[0] || '', idNotaFiscal: tds[1] || '',
      liqPago: tds[11] || '', prevPgto: tds[12] || '', dtPagamento: tds[13] || '', cdRepasse: tds[14] || '',
    };
  });
})()`;

export class ExtratoPagamentoPage extends BasePage {
  private readonly relatorio: RelatorioConfig;

  private readonly selectors = {
    dataInicio: '#dataInicioFiltro',
    dataFim: '#dataFimFiltro',
    pesquisar: 'a.btn[href*="fConsultar"], a.btn:has-text("Pesquisar")',
    datepicker: '#ui-datepicker-div',
  };

  constructor(page: Page, relatorio: RelatorioConfig) {
    super(page);
    this.relatorio = relatorio;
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

  private async setDateViaPicker(inputSelector: string, dateBr: string): Promise<void> {
    const { day, month, year } = parseBrDate(dateBr);
    const input = this.page.locator(inputSelector);
    await input.click();
    await sleep(400);

    const picker = this.page.locator(this.selectors.datepicker);
    await picker.waitFor({ state: 'visible', timeout: 10000 });

    await picker.locator('select.ui-datepicker-month').selectOption(String(month));
    await sleep(200);
    await picker.locator('select.ui-datepicker-year').selectOption(String(year));
    await sleep(300);

    const dayLink = picker.locator('a.ui-state-default').filter({ hasText: new RegExp(`^${day}$`) }).first();
    await dayLink.click();
    await sleep(300);
  }

  async setPeriodo(inicio: string, fim: string): Promise<void> {
    logger.info(`Periodo: ${inicio} -> ${fim}`);
    await this.setDateViaPicker(this.selectors.dataInicio, inicio);
    await this.setDateViaPicker(this.selectors.dataFim, fim);
  }

  async pesquisar(): Promise<void> {
    logger.info('Pesquisando extrato...');
    await this.page.locator(this.selectors.pesquisar).first().click();
    await sleep(4000);
  }

  private async findRelatorioSelect() {
    const { selectId, value, label } = this.relatorio;

    if (selectId) {
      const byId = this.page.locator(`#${selectId}`);
      if (await byId.isVisible().catch(() => false)) {
        return byId;
      }
    }

    const byOption = this.page.locator(`select[id^="ext-relatorios"]`).filter({
      has: this.page.locator(`option[value="${value}"]`),
    });
    if (await byOption.count()) {
      return byOption.first();
    }

    return this.page.locator('select[id^="ext-relatorios"]').filter({ hasText: label }).first();
  }

  async hasResultados(): Promise<boolean> {
    const select = await this.findRelatorioSelect();
    return select.isVisible().catch(() => false);
  }

  async selectRelatorio(): Promise<void> {
    logger.info(`Selecionando ${this.relatorio.label}...`);
    const select = await this.findRelatorioSelect();
    await select.waitFor({ state: 'visible', timeout: 20000 });
    await select.selectOption(this.relatorio.value);
    await sleep(2000);
  }

  async downloadRelatorio(
    operadoraName: string,
    unidadeId: string,
    inicio: string,
    fim: string
  ): Promise<string | null> {
    const dir = pastaExtrato(sanitizeForFilename(operadoraName), sanitizeForFilename(unidadeId));

    fs.mkdirSync(dir, { recursive: true });

    const prefix = this.relatorio.filePrefix || 'relatorio';
    const baseName = `${prefix}_${inicio.replace(/\//g, '-')}_a_${fim.replace(/\//g, '-')}`;

    const popupPromise = this.page.context().waitForEvent('page', { timeout: 30000 });

    await this.selectRelatorio();

    let popup;
    try {
      popup = await popupPromise;
    } catch {
      logger.warn('Nenhuma nova aba aberta apos selecionar relatorio');
      return null;
    }

    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    await sleep(2000);

    const pdfUrl = popup.url();
    logger.info(`URL do relatorio: ${pdfUrl}`);

    const filePath = path.join(dir, `${baseName}.pdf`);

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

  /** Lê todas as linhas de repasse do grid atual (após pesquisar). */
  async listarLinhas(): Promise<LinhaExtrato[]> {
    return (await this.page.evaluate(EVAL_LINHAS_EXTRATO)) as LinhaExtrato[];
  }

  /**
   * Baixa o relatorio configurado (ex.: Rel. Pag. Prestador) de UMA linha do grid,
   * acionando o <select id="ext-relatorios-N"> daquela linha.
   */
  async baixarLinha(
    linha: LinhaExtrato,
    operadoraName: string,
    unidadeId: string
  ): Promise<string | null> {
    const dir = pastaExtrato(sanitizeForFilename(operadoraName), sanitizeForFilename(unidadeId));

    fs.mkdirSync(dir, { recursive: true });

    const prefix = this.relatorio.filePrefix || 'relatorio';
    const comp = (linha.competencia || 'sem-comp').replace(/\//g, '-');
    const ord = String(linha.ordem + 1).padStart(2, '0');
    const rep = sanitizeForFilename(linha.cdRepasse || 'sem-rep').replace(/\s+/g, '');
    const nf = sanitizeForFilename(linha.idNotaFiscal || 'sem-nf').replace(/\s+/g, '-');
    const dtMatch = (linha.dtPagamento || '').match(/\d{2}\/\d{2}\/\d{4}/);
    const dt = dtMatch ? dtMatch[0].replace(/\//g, '-') : 'sem-dt';
    // 'ord' (posicao no grid) garante 1 arquivo por linha, mesmo NF paga em parcelas;
    // re-rodar sobrescreve os mesmos nomes (idempotente).
    const filePath = path.join(dir, `${prefix}_${comp}_${ord}_rep${rep}_${nf}_${dt}.pdf`);

    const resetSelect = () =>
      this.page.locator(`#${linha.selectId}`).selectOption('0').catch(() => {});

    const popupPromise = this.page.context().waitForEvent('page', { timeout: 30000 });
    await this.page.locator(`#${linha.selectId}`).selectOption(this.relatorio.value);

    let popup;
    try {
      popup = await popupPromise;
    } catch {
      logger.warn(`Linha ${linha.ordem + 1} (${linha.idNotaFiscal}): nenhuma aba nova`);
      await resetSelect();
      return null;
    }

    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    await sleep(1500);
    const url = popup.url();

    try {
      // Politica: baixa TUDO. Nao deduplica e nao descarta por tamanho —
      // toda linha do grid vira um arquivo (mesmo repasse repetido / relatorio pequeno).
      const saveBody = (body: Buffer): string | null => {
        if (body.length === 0) {
          logger.warn(`Linha ${linha.ordem + 1}: resposta vazia (0 bytes)`);
          return null;
        }
        const isPdf = body.length > 4 && body.subarray(0, 4).toString() === '%PDF';
        const alvo = isPdf ? filePath : filePath.replace(/\.pdf$/i, '.bin');
        fs.writeFileSync(alvo, body);
        logger.info(
          `  linha ${linha.ordem + 1} ${linha.competencia} ${linha.idNotaFiscal} rep ${linha.cdRepasse} -> ${path.basename(alvo)} (${body.length}b${isPdf ? '' : ', NAO-PDF'})`
        );
        return alvo;
      };

      if (/\.pdf/i.test(url) || /ServletRelatorios|soul-plano-saude-reports/i.test(url)) {
        const response = await popup.context().request.get(url);
        if (response.ok()) {
          const salvo = saveBody(Buffer.from(await response.body()));
          if (salvo) {
            await popup.close().catch(() => {});
            await resetSelect();
            return salvo;
          }
        } else {
          logger.warn(`Linha ${linha.ordem + 1}: HTTP ${response.status()} em ${url}`);
        }
      }

      const downloadBtn = popup
        .locator('cr-icon-button#save, [aria-label="Baixar"], [title="Baixar"]')
        .first();
      if (await downloadBtn.isVisible({ timeout: 10000 }).catch(() => false)) {
        const [download] = await Promise.all([
          popup.waitForEvent('download', { timeout: 60000 }),
          downloadBtn.click(),
        ]);
        await download.saveAs(filePath);
        logger.info(`  linha ${linha.ordem + 1}: ${path.basename(filePath)} (via botao)`);
        await popup.close().catch(() => {});
        await resetSelect();
        return filePath;
      }

      logger.warn(`Linha ${linha.ordem + 1} (${linha.idNotaFiscal}): download falhou`);
    } catch (error) {
      logger.warn(
        `Linha ${linha.ordem + 1} (${linha.idNotaFiscal}): ${error instanceof Error ? error.message : error}`
      );
    }
    await popup.close().catch(() => {});
    await resetSelect();
    return null;
  }

  /**
   * Pesquisa o periodo e baixa o relatorio de TODAS as linhas do grid
   * (uma linha = um repasse). Substitui o antigo processJanela, que so pegava a 1a.
   */
  async processJanela(
    operadoraName: string,
    unidadeId: string,
    inicio: string,
    fim: string
  ): Promise<LinhaBaixada[]> {
    await this.setPeriodo(inicio, fim);
    await this.pesquisar();

    if (!(await this.hasResultados())) {
      logger.info(`Sem resultados para ${inicio} -> ${fim}`);
      return [];
    }

    const linhas = await this.listarLinhas();
    logger.info(`${linhas.length} linha(s) de repasse em ${inicio} -> ${fim}`);

    const baixar = async (linha: LinhaExtrato): Promise<LinhaBaixada> => {
      try {
        const arquivo = await this.baixarLinha(linha, operadoraName, unidadeId);
        return { linha, arquivo, erro: arquivo ? undefined : 'download falhou' };
      } catch (error) {
        return { linha, arquivo: null, erro: error instanceof Error ? error.message : String(error) };
      }
    };

    const out: LinhaBaixada[] = [];
    for (const linha of linhas) {
      out.push(await baixar(linha));
      await sleep(800);
    }

    // 1 nova tentativa para as linhas que falharam (portal as vezes nao abre a aba)
    for (let i = 0; i < out.length; i++) {
      if (out[i].arquivo) continue;
      logger.warn(`Retentando linha ${out[i].linha.ordem + 1} (${out[i].linha.idNotaFiscal})...`);
      await sleep(1500);
      const retry = await baixar(out[i].linha);
      if (retry.arquivo) out[i] = retry;
    }

    return out;
  }
}
