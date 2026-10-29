import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { BasePage } from './BasePage.js';
import { config, CONVENIO } from '@config/index.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';
import { sanitizeForFilename } from '@utils/sanitize.js';

const require = createRequire(import.meta.url);
const clinicaDownloads = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js'));
const { isForceRedownload } = require(path.join(process.cwd(), '..', 'lib', 'forceRedownload.js'));

export interface DownloadResult {
  baixados: number;
  falhas: number;
  arquivos: string[];
}

interface LinhaDemo {
  chave: string;
  seq: string;
  numDemo: string;
  tipo: string;
  periodo: string;
}

function extrairXmlTiss(text: string): string | null {
  const start = text.search(/<\?xml/i);
  if (start < 0) return null;
  const slice = text.slice(start);
  const rootClose = slice.match(/<\/(?:[\w-]+:)?mensagemTISS\s*>/i);
  if (!rootClose || rootClose.index === undefined) return null;
  return slice.slice(0, rootClose.index + rootClose[0].length);
}

function isXmlTissValid(content: string): boolean {
  return /<\?xml/i.test(content) && /<(?:[\w-]+:)?mensagemTISS/i.test(content);
}

export class DemonstrativosRetornoPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigateViaMenu(): Promise<void> {
    logger.info('Abrindo menu TISS...');
    const tissLink = this.page.locator('#nav a, .sf-menu a, li > a').filter({ hasText: /^TISS$/i }).first();
    await tissLink.waitFor({ state: 'visible', timeout: 15000 });
    await tissLink.hover();
    await sleep(400);

    logger.info('Clicando em Demonstrativos...');
    const demo = this.page.locator('a').filter({ hasText: /^Demonstrativos$/i }).first();
    await demo.waitFor({ state: 'visible', timeout: 10000 });
    await demo.click();
    await this.page.waitForLoadState('domcontentloaded');
    await sleep(1200);
    await this.garantirAbaDemonstrativosRetorno();
  }

  async navigateDirect(url: string): Promise<void> {
    logger.info('Abrindo Demonstrativos de Retorno (URL direta)...');
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await sleep(1500);
    await this.garantirAbaDemonstrativosRetorno();
  }

  private async garantirAbaDemonstrativosRetorno(): Promise<void> {
    const aba = this.page.locator('a').filter({ hasText: /Demonstrativos de Retorno/i }).first();
    if (await aba.isVisible().catch(() => false)) {
      await aba.click().catch(() => {});
      await sleep(800);
    }
  }

  async prepararLista(): Promise<void> {
    const links = this.page.locator('#xmlDeRetorno a[title="Download XML de Demonstrativo"]');
    if ((await links.count()) > 0) {
      logger.info(`Lista de demonstrativos ja visivel (${await links.count()} XML(s))`);
      return;
    }

    const btn = this.page
      .locator(
        'input[type="button"][value*="Pesquisar"], input[type="submit"][value*="Pesquisar"], button:has-text("Pesquisar"), a:has-text("Pesquisar")'
      )
      .first();
    if (await btn.isVisible().catch(() => false)) {
      logger.info('Clicando em Pesquisar...');
      await btn.click();
      await this.page.waitForLoadState('domcontentloaded');
      await sleep(2000);
    }

    await links.first().waitFor({ state: 'visible', timeout: 30000 });
    logger.info(`Lista carregada: ${await links.count()} XML(s)`);
  }

  async baixarTodos(companyName: string): Promise<DownloadResult> {
    const result: DownloadResult = { baixados: 0, falhas: 0, arquivos: [] };
    const todas = await this.coletarTodasLinhas();
    logger.info(`Total a baixar: ${todas.length} XML(s)`);

    // Volta para a pagina 1 antes de iniciar os downloads
    await this.voltarParaLista();

    for (const linha of todas) {
      try {
        await this.garantirLinhaVisivel(linha.chave);
        const salvo = await this.baixarPorChave(companyName, linha);
        if (salvo) {
          result.baixados++;
          result.arquivos.push(salvo);
        }
      } catch (error) {
        result.falhas++;
        logger.error(
          `Falha ao baixar chave=${linha.chave} (${linha.tipo} ${linha.periodo}): ${
            error instanceof Error ? error.message : error
          }`
        );
        await this.voltarParaLista().catch(() => {});
      }
    }

    return result;
  }

  /** Percorre todas as paginas da lista (Analise + Pagamento). */
  private async coletarTodasLinhas(): Promise<LinhaDemo[]> {
    const todas: LinhaDemo[] = [];
    const vistos = new Set<string>();

    for (let pagina = 1; pagina <= 50; pagina++) {
      const linhas = await this.lerLinhas();
      logger.info(`Coletando pagina ${pagina}: ${linhas.length} linha(s)`);
      for (const linha of linhas) {
        if (vistos.has(linha.chave)) continue;
        vistos.add(linha.chave);
        todas.push(linha);
      }

      const avancou = await this.irParaProximaPagina();
      if (!avancou) break;
    }

    const analise = todas.filter((l) => /an[aá]lise/i.test(l.tipo)).length;
    const pagamento = todas.filter((l) => /pagamento/i.test(l.tipo)).length;
    logger.info(
      `Coleta: ${todas.length} XML(s) no total (${analise} analise, ${pagamento} pagamento)`
    );
    return todas;
  }

  /** Clica em Próxima / próxima numeração se existir. */
  private async irParaProximaPagina(): Promise<boolean> {
    const proxima = this.page.locator('.pagelinks a').filter({ hasText: /^Pr[oó]xima$/i }).first();
    if (await proxima.isVisible().catch(() => false)) {
      const href = (await proxima.getAttribute('href').catch(() => '')) || '';
      // Sem href ou "#" = nao ha proxima de verdade
      if (!href || href === '#' || href.toLowerCase().includes('javascript:void')) {
        return false;
      }
      logger.info('Indo para proxima pagina...');
      await proxima.click();
      await this.page.waitForLoadState('domcontentloaded');
      await sleep(2000);
      return true;
    }

    // Fallback: maior numero de pagina clicavel
    const nums = this.page.locator('.pagelinks a').filter({ hasText: /^\d+$/ });
    const count = await nums.count();
    if (count === 0) return false;

    const atualTxt =
      (await this.page.locator('.pagelinks strong').first().innerText().catch(() => '')) || '1';
    const atual = parseInt(atualTxt.replace(/\D/g, ''), 10) || 1;
    for (let i = 0; i < count; i++) {
      const txt = ((await nums.nth(i).innerText()) || '').trim();
      const n = parseInt(txt, 10);
      if (n === atual + 1) {
        logger.info(`Indo para pagina ${n}...`);
        await nums.nth(i).click();
        await this.page.waitForLoadState('domcontentloaded');
        await sleep(2000);
        return true;
      }
    }
    return false;
  }

  private async garantirLinhaVisivel(chave: string): Promise<void> {
    if (await this.linkDaChave(chave).count()) return;

    // Percorre paginas atuais
    for (let i = 0; i < 50; i++) {
      const avancou = await this.irParaProximaPagina();
      if (!avancou) break;
      if (await this.linkDaChave(chave).count()) return;
    }

    // Recarrega do zero e vasculha de novo
    await this.voltarParaLista();
    if (await this.linkDaChave(chave).count()) return;

    for (let i = 0; i < 50; i++) {
      const avancou = await this.irParaProximaPagina();
      if (!avancou) break;
      if (await this.linkDaChave(chave).count()) return;
    }

    throw new Error(`Link de download nao encontrado para chave ${chave}`);
  }

  private linkDaChave(chave: string) {
    return this.page.locator(
      `#xmlDeRetorno a[title="Download XML de Demonstrativo"][href*="'${chave}'"]`
    );
  }

  private async lerLinhas(): Promise<LinhaDemo[]> {
    const out: LinhaDemo[] = [];
    const rows = this.page.locator('#xmlDeRetorno tbody tr');
    const total = await rows.count();

    for (let i = 0; i < total; i++) {
      const row = rows.nth(i);
      const link = row.locator('a[title="Download XML de Demonstrativo"]').first();
      if ((await link.count()) === 0) continue;

      const href = (await link.getAttribute('href')) || '';
      const chave = href.match(/gerarXmlDeRetorno\('([^']+)'\)/)?.[1];
      if (!chave) continue;

      const tds = row.locator('td');
      const tdCount = await tds.count();
      const cells: string[] = [];
      for (let j = 0; j < tdCount; j++) {
        cells.push(((await tds.nth(j).innerText()) || '').replace(/\s+/g, ' ').trim());
      }

      const tipo = cells.find((c) => /Retorno de Pagamento|Retorno da An[aá]lise/i.test(c)) || '';
      const periodo = cells.find((c) => /^\d{6}$/.test(c)) || '';

      out.push({
        chave,
        seq: cells[0] || '',
        numDemo: cells[1] || '',
        tipo,
        periodo,
      });
    }

    return out;
  }

  private pastaDestino(companyName: string, tipo: string): string {
    const { clinica, subclinica } = clinicaDownloads.resolveEmpresa(sanitizeForFilename(companyName));
    const ehPagamento = /pagamento/i.test(tipo);
    return ehPagamento
      ? clinicaDownloads.pathDemonstrativoPagamento(clinica, CONVENIO, subclinica)
      : clinicaDownloads.pathDemonstrativoConta(clinica, CONVENIO, subclinica);
  }

  private nomeArquivo(linha: LinhaDemo): string {
    const tipoSlug = /pagamento/i.test(linha.tipo)
      ? 'pagamento'
      : /an[aá]lise/i.test(linha.tipo)
        ? 'analise'
        : 'retorno';
    const periodo = linha.periodo || 'sem-periodo';
    const seq = sanitizeForFilename(linha.seq || 'sem-seq');
    const num = sanitizeForFilename(linha.numDemo || 'sem-num');
    return `${tipoSlug}_${periodo}_${seq}_${num}_${linha.chave}.xml`;
  }

  private async baixarPorChave(companyName: string, linha: LinhaDemo): Promise<string | null> {
    const dir = this.pastaDestino(companyName, linha.tipo);
    fs.mkdirSync(dir, { recursive: true });
    const targetPath = path.join(dir, this.nomeArquivo(linha));

    if (fs.existsSync(targetPath) && !isForceRedownload()) {
      logger.info(`Ja existe, pulando: ${targetPath}`);
      return targetPath;
    }

    logger.info(
      `Baixando ${linha.tipo || 'retorno'} periodo=${linha.periodo || '-'} seq=${linha.seq} chave=${linha.chave}...`
    );

    const downloadPromise = this.page.waitForEvent('download', { timeout: 60000 });
    void downloadPromise.catch(() => {});

    try {
      await this.linkDaChave(linha.chave).first().click({ force: true });
    } catch (clickErr) {
      void downloadPromise.catch(() => {});
      throw clickErr;
    }

    try {
      const download = await downloadPromise;
      await download.saveAs(targetPath);
    } catch {
      await sleep(1500);
      const bodyText = await this.page.locator('body').innerText().catch(() => '');
      const content = await this.page.content().catch(() => '');
      const rawCandidate =
        extrairXmlTiss(content) ||
        extrairXmlTiss(bodyText) ||
        (bodyText.includes('<?xml') || bodyText.includes('<ansTISS') || bodyText.includes('<mensagemTISS')
          ? bodyText
          : '');

      if (!rawCandidate || rawCandidate.length < 80) {
        throw new Error('Download nao disparou e XML nao apareceu na pagina');
      }

      if (!isXmlTissValid(rawCandidate)) {
        if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
        throw new Error('Conteudo extraido nao e XML TISS valido');
      }

      fs.writeFileSync(targetPath, rawCandidate, 'utf-8');
    }

    const written = fs.readFileSync(targetPath, 'utf-8');
    if (!isXmlTissValid(written)) {
      fs.unlinkSync(targetPath);
      throw new Error('Arquivo salvo nao e XML TISS valido');
    }

    const size = fs.statSync(targetPath).size;
    if (size < 50) {
      fs.unlinkSync(targetPath);
      throw new Error(`Arquivo muito pequeno (${size} bytes)`);
    }

    logger.info(`XML salvo: ${targetPath}`);
    await sleep(500);

    // Reabre a lista se o submit tirou a tela dos demonstrativos
    if (
      !this.page.url().includes('ManterXmlDeRetorno') ||
      (await this.page.locator('#xmlDeRetorno a[title="Download XML de Demonstrativo"]').count()) === 0
    ) {
      await this.voltarParaLista();
    }

    return targetPath;
  }

  private async voltarParaLista(): Promise<void> {
    logger.info('Voltando para a lista de demonstrativos...');
    await this.page.goto(config.urls.demonstrativos, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await sleep(1200);
    await this.prepararLista();
  }
}
