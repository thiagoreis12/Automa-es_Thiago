import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { BasePage } from './BasePage.js';
import { config, pastaDemonstrativo, PASTAS } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';
import { isForceRedownload } from '../config/index.js';

export type TipoDemonstrativo = 'DAnContaMedica' | 'DPagamento';

const TIPO_PASTA: Record<TipoDemonstrativo, keyof typeof PASTAS> = {
  DAnContaMedica: 'analiseConta',
  DPagamento: 'pagamento',
};

const TIPO_PREFIXO: Record<TipoDemonstrativo, string> = {
  DAnContaMedica: 'analise_conta',
  DPagamento: 'pagamento',
};

export class DemonstrativosPage extends BasePage {
  private readonly selectors = {
    recursoGlosaLink: 'a[href*="/RecursoDeGlosa"]:not([href*="Demonstrativos"]):not([href*="Download"])',
    demonstrativosLink: 'a[href="/RecursoDeGlosa/Demonstrativos"], a[href*="/RecursoDeGlosa/Demonstrativos"]',
    dataInicial: '#DataInicial',
    dataFinal: '#DataFinal',
    tipo: '#Tipo',
    pesquisar: '#botao-pesquisar',
    expandirLinha: 'i.fa-angle-down',
    downloadXml: 'a:has-text("Download Xml")',
    proximaPagina:
      '.pagination a[rel="next"], .pagination li:not(.disabled) a:has-text("Próxima"), a:has-text("Próxima"), .pagination li:not(.disabled) a:has-text(">")',
  };

  constructor(page: Page) {
    super(page);
  }

  async navigateToDemonstrativos(): Promise<void> {
    logger.info('Abrindo Recurso de Glosa / Demonstrativos...');
    await this.dismissOverlays();

    if (!(await this.isVisible(this.selectors.demonstrativosLink, 2000))) {
      const glosaLink = this.page.locator(this.selectors.recursoGlosaLink).first();
      if (await glosaLink.isVisible().catch(() => false)) {
        await Promise.all([
          this.page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {}),
          glosaLink.click(),
        ]);
        await sleep(1500);
        await this.dismissOverlays();
      } else {
        logger.info(`Link de Recurso de Glosa nao visivel — navegando direto para ${config.prestadoresUrl}/RecursoDeGlosa`);
        await this.page.goto(`${config.prestadoresUrl}/RecursoDeGlosa`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
        await sleep(1500);
        await this.dismissOverlays();
      }
    }

    const demoLink = this.page.locator(this.selectors.demonstrativosLink).first();
    if (await demoLink.isVisible().catch(() => false)) {
      await Promise.all([
        this.page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {}),
        demoLink.click(),
      ]);
      await sleep(1500);
    } else {
      await this.page.goto(`${config.prestadoresUrl}/RecursoDeGlosa/Demonstrativos`, {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });
      await sleep(1500);
    }

    await this.page.locator(this.selectors.tipo).waitFor({ state: 'visible', timeout: 20000 });
  }

  async setPeriodo(inicio: string, fim: string): Promise<void> {
    logger.info(`Periodo: ${inicio} -> ${fim}`);
    await this.setDateViaPicker(this.selectors.dataInicial, inicio);
    await this.setDateViaPicker(this.selectors.dataFinal, fim);
  }

  async setTipo(tipo: TipoDemonstrativo): Promise<void> {
    await this.page.locator(this.selectors.tipo).selectOption(tipo);
    await sleep(300);
  }

  async pesquisar(): Promise<void> {
    logger.info('Pesquisando demonstrativos...');
    await this.page.locator(this.selectors.pesquisar).click();
    await sleep(3000);
  }

  private async expandirTodasAsLinhas(): Promise<void> {
    const icones = this.page.locator(this.selectors.expandirLinha);
    const total = await icones.count();
    for (let i = 0; i < total; i++) {
      const icone = icones.nth(i);
      if (await icone.isVisible().catch(() => false)) {
        await icone.click({ force: true }).catch(() => {});
        await sleep(300);
      }
    }
  }

  private extrairProtocolo(href: string): string {
    const candidatos = [
      /numerosProtocolo(?:%5B0%5D|\[0\])=(\d+)/i,
      /numeroProtocolo=(\d+)/i,
      /numeroDemonstrativo=(\d+)/i,
      /idDemonstrativo=(\d+)/i,
      /[?&]data=(\d{4}-\d{2}-\d{2})/i,
      /[?&]id=(\d+)/i,
      /(\d{5,})/,
    ];
    for (const re of candidatos) {
      const m = href.match(re);
      if (m) return m[1];
    }
    // Fallback estavel (mesmo href -> mesmo nome, evita duplicar em reexecucoes).
    let hash = 0;
    for (let i = 0; i < href.length; i++) {
      hash = (hash * 31 + href.charCodeAt(i)) >>> 0;
    }
    return `h${hash}`;
  }

  private async baixarLinksXmlVisiveis(tipo: TipoDemonstrativo): Promise<string[]> {
    const pasta = pastaDemonstrativo(PASTAS[TIPO_PASTA[tipo]]);
    fs.mkdirSync(pasta, { recursive: true });
    const prefixo = TIPO_PREFIXO[tipo];

    const links = this.page.locator(this.selectors.downloadXml);
    const total = await links.count();
    logger.info(`Links de Download Xml encontrados: ${total}`);

    const salvos: string[] = [];
    for (let i = 0; i < total; i++) {
      const href = await links.nth(i).getAttribute('href');
      if (!href) continue;
      logger.info(`Href do link Download Xml: ${href}`);

      const protocolo = this.extrairProtocolo(href);
      const filePath = path.join(pasta, `${prefixo}_${protocolo}.xml`);

      if (!isForceRedownload() && fs.existsSync(filePath) && fs.statSync(filePath).size > 50) {
        logger.info(`Ja existe, pulando: ${filePath}`);
        salvos.push(filePath);
        continue;
      }

      const absUrl = new URL(href, this.page.url()).href;
      try {
        const resp = await this.page.context().request.get(absUrl);
        if (!resp.ok()) {
          logger.warn(`Download falhou (HTTP ${resp.status()}): ${absUrl}`);
          continue;
        }
        const body = Buffer.from(await resp.body());
        if (body.length < 20) {
          logger.warn(`Conteudo vazio/pequeno para protocolo ${protocolo}`);
          continue;
        }
        fs.writeFileSync(filePath, body);
        logger.info(`XML salvo: ${filePath} (${body.length} bytes)`);
        salvos.push(filePath);
      } catch (error) {
        logger.warn(`Erro ao baixar protocolo ${protocolo}: ${error instanceof Error ? error.message : error}`);
      }
      await sleep(300);
    }

    return salvos;
  }

  private async temProximaPagina(): Promise<boolean> {
    const btn = this.page.locator(this.selectors.proximaPagina).first();
    return btn.isVisible().catch(() => false);
  }

  private async irParaProximaPagina(): Promise<void> {
    const btn = this.page.locator(this.selectors.proximaPagina).first();
    await Promise.all([
      this.page.waitForLoadState('domcontentloaded', { timeout: 20000 }).catch(() => {}),
      btn.click(),
    ]);
    await sleep(1500);
  }

  /** Pesquisa (ja filtrada) + percorre todas as paginas baixando os XML. */
  async baixarResultados(tipo: TipoDemonstrativo): Promise<string[]> {
    const salvos: string[] = [];
    let pagina = 1;

    while (true) {
      logger.info(`Pagina ${pagina}...`);
      await this.expandirTodasAsLinhas();
      const doPagina = await this.baixarLinksXmlVisiveis(tipo);
      salvos.push(...doPagina);

      if (!(await this.temProximaPagina())) break;
      await this.irParaProximaPagina();
      pagina++;
      if (pagina > 50) {
        logger.warn('Limite de 50 paginas atingido — interrompendo paginacao');
        break;
      }
    }

    return salvos;
  }

  async processJanela(tipo: TipoDemonstrativo, inicio: string, fim: string): Promise<string[]> {
    await this.setPeriodo(inicio, fim);
    await this.setTipo(tipo);
    await this.pesquisar();
    return this.baixarResultados(tipo);
  }
}
