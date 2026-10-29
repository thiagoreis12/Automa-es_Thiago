import type { Frame, Locator, Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { BasePage } from './BasePage.js';
import { CONVENIO } from '@config/index.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';
import { sanitizeForFilename } from '@utils/sanitize.js';

const require = createRequire(import.meta.url);
const clinicaDownloads = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js'));
const { isForceRedownload } = require(path.join(process.cwd(), '..', 'lib', 'forceRedownload.js'));

export type TipoDemo = 'pagamento' | 'analise';

export interface ResultadoCompetencia {
  competencia: string;
  tipo: TipoDemo;
  baixados: string[];
  falhas: string[];
  pendentes: string[];
  vazio: boolean;
}

const MENU = {
  pagamento: 'a.ms-link[href="credenciado/demonstrativo_pagamento/index.php"]',
  analise: 'a.ms-link[href="credenciado/demonstrativo_faturamento/index.php"]',
} as const;

const TRECHO_IFRAME = {
  pagamento: 'demonstrativo_pagamento',
  analise: 'demonstrativo_faturamento',
} as const;

export class DemonstrativosPage extends BasePage {
  constructor(page: Page, private readonly companyName: string) {
    super(page);
  }

  /** O conteudo de cada tela fica num iframe cuja URL muda a cada Atualizar. */
  private async iframe(trecho: string, timeoutMs = 30000): Promise<Frame> {
    const inicio = Date.now();
    while (Date.now() - inicio < timeoutMs) {
      const f = this.page.frames().find((fr) => fr !== this.page.mainFrame() && fr.url().includes(trecho));
      if (f) return f;
      await sleep(500);
    }
    throw new Error(`iframe ${trecho} nao encontrado`);
  }

  async abrirMenu(tipo: TipoDemo, urlInicio: string): Promise<Frame> {
    if (!(await this.page.locator(MENU[tipo]).count())) {
      await this.page.goto(urlInicio, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await sleep(1500);
    }
    await this.fecharAviso();
    logger.info(`Abrindo ${tipo === 'pagamento' ? 'Demonstrativo de Pagamentos' : 'Demonstrativo de Análise de Contas'}...`);
    await this.page.locator(MENU[tipo]).first().click({ force: true });
    await this.page.waitForLoadState('domcontentloaded');
    const frame = await this.iframe(TRECHO_IFRAME[tipo]);
    await frame.waitForSelector(
      tipo === 'pagamento' ? '#competencia' : 'select[name="competencia"]',
      { timeout: 30000 }
    );
    return frame;
  }

  private async fecharAviso(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      const btn = this.page.locator('.modal.show button.btn-close').first();
      if (!(await btn.isVisible().catch(() => false))) {
        await sleep(700);
        if (!(await btn.isVisible().catch(() => false))) return;
      }
      await btn.click().catch(() => {});
      await sleep(700);
    }
  }

  private async valoresOpcoes(frame: Frame, seletor: string): Promise<string[]> {
    const opts = frame.locator(seletor);
    const n = await opts.count().catch(() => 0);
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      out.push(((await opts.nth(i).getAttribute('value').catch(() => '')) || '').trim());
    }
    return out;
  }

  async competenciasDisponiveis(frame: Frame, tipo: TipoDemo): Promise<string[]> {
    const sel = tipo === 'pagamento' ? '#competencia option' : 'select[name="competencia"] option';
    return (await this.valoresOpcoes(frame, sel)).filter((v) => /^\d{4}-\d{2}$/.test(v));
  }

  /** Ambos os XMLs do portal sao DEMONSTRATIVO_ANALISE_CONTA; salva em Demonstrativo de Conta. */
  private pasta(_tipo: TipoDemo): string {
    const { clinica, subclinica } = clinicaDownloads.resolveEmpresa(sanitizeForFilename(this.companyName));
    return clinicaDownloads.pathDemonstrativoConta(clinica, CONVENIO, subclinica);
  }

  /** Clica no icone de XML e salva o arquivo; o portal leva 1-2s para responder. */
  private async baixarXml(
    origem: Page,
    link: Locator,
    tipo: TipoDemo,
    prefixo: string
  ): Promise<string> {
    const dir = this.pasta(tipo);
    fs.mkdirSync(dir, { recursive: true });

    const href = (await link.getAttribute('href')) || '';
    const peg = href.match(/peg=(\d+)/)?.[1] || 'sem-peg';

    const [download] = await Promise.all([
      origem.waitForEvent('download', { timeout: 60000 }),
      link.click({ force: true }),
    ]);
    const sugerido = sanitizeForFilename(download.suggestedFilename() || `${peg}.xml`);
    const nome = sanitizeForFilename(`${prefixo}_peg${peg}_${sugerido}`).replace(/(\.xml)?$/i, '.xml');
    const destino = path.join(dir, nome);

    if (fs.existsSync(destino) && !isForceRedownload()) {
      await download.cancel().catch(() => {});
      logger.info(`Ja existe, pulando: ${destino}`);
      return destino;
    }

    await download.saveAs(destino);
    const tam = fs.statSync(destino).size;
    if (tam < 50) throw new Error(`Arquivo muito pequeno (${tam} bytes): ${destino}`);
    logger.info(`XML salvo: ${destino}`);
    await sleep(1500);
    return destino;
  }

  private async datasCredito(frame: Frame): Promise<string[]> {
    return (await this.valoresOpcoes(frame, '#data_de_credito option')).filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v));
  }

  /** O select de datas recarrega via AJAX; ate la ainda mostra as datas da competencia anterior. */
  private async opcoesDataCredito(frame: Frame, anteriores: string[]): Promise<string[]> {
    const chave = anteriores.join('|');
    let validos: string[] = [];
    for (let i = 0; i < 20; i++) {
      validos = await this.datasCredito(frame);
      if (validos.length && (!chave || validos.join('|') !== chave)) return validos;
      await sleep(500);
    }
    return validos;
  }

  async processarPagamento(frame: Frame, competencia: string): Promise<ResultadoCompetencia> {
    const r: ResultadoCompetencia = { competencia, tipo: 'pagamento', baixados: [], falhas: [], pendentes: [], vazio: false };
    logger.info(`Pagamento ${competencia}: selecionando competencia...`);
    const anteriores = await this.datasCredito(frame);
    await frame.selectOption('#competencia', competencia);
    await sleep(1500);

    const datas = await this.opcoesDataCredito(frame, anteriores);
    if (!datas.length) {
      logger.info(`Pagamento ${competencia}: nenhuma data de credito`);
      r.vazio = true;
      return r;
    }
    logger.info(`Pagamento ${competencia}: data(s) de credito ${datas.join(', ')}`);

    for (const data of datas) {
      await frame.selectOption('#data_de_credito', data);
      const exibir = frame.locator('a.pesquisa-peg');
      await exibir.first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
      const total = await exibir.count();
      if (!total) {
        logger.info(`Pagamento ${competencia} / ${data}: nenhum titulo para exibir`);
        continue;
      }
      logger.info(`Pagamento ${competencia} / ${data}: ${total} titulo(s)`);

      for (let i = 0; i < total; i++) {
        const titulo = ((await exibir.nth(i).getAttribute('data-chave')) || `titulo${i + 1}`).trim();
        let popup: Page | null = null;
        try {
          [popup] = await Promise.all([
            this.page.context().waitForEvent('page', { timeout: 20000 }),
            exibir.nth(i).click(),
          ]);
          await popup.waitForLoadState('domcontentloaded');
          const pegFrame = await this.iframePopup(popup);
          const links = pegFrame.locator('a.btn-download-xml');
          await links.first().waitFor({ state: 'attached', timeout: 20000 });
          const n = await links.count();
          for (let j = 0; j < n; j++) {
            try {
              const salvo = await this.baixarXml(
                popup,
                links.nth(j),
                'pagamento',
                `analise_${competencia}_credito${data}_${titulo}`
              );
              r.baixados.push(salvo);
            } catch (e) {
              const msg = `Pagamento ${competencia} / ${data} / ${titulo} XML ${j + 1}: ${e instanceof Error ? e.message : e}`;
              logger.error(msg);
              r.falhas.push(msg);
            }
          }
        } catch (e) {
          const msg = `Pagamento ${competencia} / ${data} / ${titulo}: ${e instanceof Error ? e.message : e}`;
          logger.error(msg);
          r.falhas.push(msg);
        } finally {
          if (popup) await popup.close().catch(() => {});
        }
      }
    }

    if (!r.baixados.length && !r.falhas.length) r.vazio = true;
    return r;
  }

  private async iframePopup(popup: Page): Promise<Frame> {
    for (let i = 0; i < 40; i++) {
      const f = popup.frames().find((fr) => fr !== popup.mainFrame() && fr.url().includes('pesquisa_peg'));
      if (f) return f;
      await sleep(500);
    }
    return popup.mainFrame();
  }

  /** Seleciona a competencia, clica Atualizar e espera a lista; o portal pode demorar a montar os PEGs. */
  private async atualizarAnalise(competencia: string): Promise<{ frame: Frame; n: number }> {
    let frame = await this.iframe(TRECHO_IFRAME.analise);
    await frame.selectOption('select[name="competencia"]', competencia);
    await frame.click('#btn-atualizar');
    await sleep(1500);
    frame = await this.iframe(`competencia=${competencia}`, 30000).catch(() => this.iframe(TRECHO_IFRAME.analise));
    await frame.waitForLoadState('load').catch(() => {});
    await frame
      .locator('a.btn-download-xml')
      .first()
      .waitFor({ state: 'attached', timeout: 15000 })
      .catch(() => {});
    return { frame, n: await frame.locator('a.btn-download-xml').count() };
  }

  /** PEGs listados cujo botao de XML vem desabilitado (ex.: situacao "Em análise"). */
  private async pegsSemXml(frame: Frame): Promise<{ peg: string; situacao: string }[]> {
    const grupos = frame.locator('div.peg.accordion-group');
    const total = await grupos.count();
    const out: { peg: string; situacao: string }[] = [];
    for (let i = 0; i < total; i++) {
      const g = grupos.nth(i);
      if (await g.locator('a.btn-download-xml[href]').count()) continue;
      const peg = (await g.locator('a.btn-peg').first().getAttribute('data-peg').catch(() => '')) || '?';
      const texto = ((await g.locator('.accordion-heading').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
      const situacao = texto.match(/Em an[aá]lise|Pendente|Aguardando[^R$]*/i)?.[0]?.trim() || '';
      out.push({ peg, situacao });
    }
    return out;
  }

  async processarAnalise(competencia: string): Promise<ResultadoCompetencia> {
    const r: ResultadoCompetencia = { competencia, tipo: 'analise', baixados: [], falhas: [], pendentes: [], vazio: false };
    logger.info(`Analise ${competencia}: selecionando e atualizando...`);
    let { frame, n } = await this.atualizarAnalise(competencia);
    if (!n) {
      logger.info(`Analise ${competencia}: lista vazia, atualizando de novo para confirmar...`);
      ({ frame, n } = await this.atualizarAnalise(competencia));
    }

    const pendentes = await this.pegsSemXml(frame);
    for (const p of pendentes) {
      const msg = `Analise ${competencia}: PEG ${p.peg} (${p.situacao || 'sem situacao'}) sem XML disponivel no portal`;
      logger.warn(msg);
      r.pendentes.push(msg);
    }

    const links = frame.locator('a.btn-download-xml[href]');
    const nLinks = await links.count();
    if (!nLinks) {
      if (!pendentes.length) logger.info(`Analise ${competencia}: nenhum demonstrativo`);
      r.vazio = true;
      return r;
    }
    logger.info(`Analise ${competencia}: ${nLinks} demonstrativo(s)`);

    for (let i = 0; i < nLinks; i++) {
      try {
        const salvo = await this.baixarXml(this.page, links.nth(i), 'analise', `analise_${competencia}`);
        r.baixados.push(salvo);
      } catch (e) {
        const msg = `Analise ${competencia} XML ${i + 1}: ${e instanceof Error ? e.message : e}`;
        logger.error(msg);
        r.falhas.push(msg);
      }
    }
    return r;
  }
}
