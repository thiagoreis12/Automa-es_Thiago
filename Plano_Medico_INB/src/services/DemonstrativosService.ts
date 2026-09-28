import type { BrowserContext, Page } from 'playwright';
import fs from 'fs';
import path from 'path';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { isForceRedownload } from '../config/index.js';

export type DemonstrativoRow = {
  competencia: string;
  dataPagamento: string;
  protocolo: string;
  dataSolicitacao: string;
  situacao: string;
  downloadHref: string;
};

const URLS = {
  pagamento:
    '/PortalServicosPro/saude/a/portal/prestador/demonstrativos/demonstrativopagamentoapi.aspx?i=PORTAL_DEMONSTRATIVO_PAGAMENTO_API&m=MENU_DEMONSTRATIVOS_AGRUPADO',
  analise:
    '/PortalServicosPro/saude/a/portal/prestador/demonstrativos/demonstrativoanalisecontaapi.aspx?i=PORTAL_DEMONSTRATIVODEANALISEDECONTA_API&m=MENU_DEMONSTRATIVOS_AGRUPADO',
};

export class DemonstrativosPage {
  constructor(private page: Page) {}

  async irParaPagamento(): Promise<void> {
    logger.info('Abrindo Demonstrativo de pagamento...');
    await this.page.goto(`${config.baseUrl}${URLS.pagamento}`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForSelector('table tbody tr', { timeout: 30000 });
  }

  async irParaAnalise(): Promise<void> {
    logger.info('Abrindo Demonstrativo de analise de conta...');
    await this.page.goto(`${config.baseUrl}${URLS.analise}`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForSelector('table tbody tr, input[id*="PROTOCOLO"]', { timeout: 30000 });
  }

  async listarDemonstrativos(): Promise<DemonstrativoRow[]> {
    const rows: DemonstrativoRow[] = [];
    const trs = this.page.locator('table tbody tr');
    const count = await trs.count();

    for (let i = 0; i < count; i++) {
      const tr = trs.nth(i);
      const getField = async (name: string) => {
        const td = tr.locator(`td[data-field="${name}"]`);
        if (!(await td.count())) return '';
        return ((await td.textContent()) || '').replace(/\u00a0/g, ' ').trim();
      };

      const link = tr.locator('td[data-field="RELATORIO"] a[href*="DownloadFile"]');
      if (!(await link.count())) continue;

      const href = (await link.getAttribute('href')) || '';
      if (!href) continue;

      rows.push({
        competencia: await getField('COMPETENCIA'),
        dataPagamento: await getField('DATAPAGAMENTO'),
        protocolo:
          (await getField('NUMEROPROTOCOLO')) ||
          (await getField('PROTOCOLO')) ||
          (await getField('NUMPROTOCOLO')),
        dataSolicitacao: await getField('DATASOLICITACAO'),
        situacao: await getField('SITUACAO'),
        downloadHref: href,
      });
    }

    return rows;
  }

  /** Tenta emitir demonstrativo de pagamento por competencia (MM/YYYY). */
  async emitirPagamentoPorCompetencia(competencia: string): Promise<boolean> {
    logger.info(`Tentando emitir pagamento competencia ${competencia}...`);
    await this.irParaPagamento();

    const radioComp = this.page.locator('input[type="radio"][value="2"]');
    if (await radioComp.isVisible().catch(() => false)) {
      await radioComp.check({ force: true });
      await this.page.waitForTimeout(1500);
    }

    const [mes, ano] = competencia.split('/');
    const competenciaInput = this.page.locator(
      'input[id*="COMPETENCIA"]:visible, input[name*="COMPETENCIA"]:visible'
    ).first();

    if (await competenciaInput.isVisible().catch(() => false)) {
      await competenciaInput.fill(`${mes}/${ano}`);
    }

    const emitir = this.page.locator('a.btn-save:has-text("Emitir demonstrativo")').first();
    if (!(await emitir.isVisible().catch(() => false))) {
      logger.warn(`Botao emitir nao encontrado para ${competencia}`);
      return false;
    }

    await emitir.click();
    await this.page.waitForTimeout(4000);
    await this.page.locator('a.btn-save:has-text("Atualizar situação"), a.btn-cancel:has-text("Atualizar")').first().click().catch(() => {});
    await this.page.waitForTimeout(2000);
    return true;
  }

  /** Tenta emitir demonstrativo de analise por numero de protocolo. */
  async emitirAnalisePorProtocolo(protocolo: string): Promise<boolean> {
    logger.info(`Tentando emitir analise protocolo ${protocolo}...`);
    await this.irParaAnalise();

    const input = this.page.locator(
      'input[id*="PROTOCOLO"]:visible, input[name*="PROTOCOLO"]:visible'
    ).first();

    if (!(await input.isVisible().catch(() => false))) {
      logger.warn('Campo protocolo nao encontrado');
      return false;
    }

    await input.fill(protocolo);
    const emitir = this.page.locator('a.btn-save:has-text("Emitir demonstrativo")').first();
    if (!(await emitir.isVisible().catch(() => false))) return false;

    await emitir.click();
    await this.page.waitForTimeout(4000);
    await this.page.locator('a.btn-cancel:has-text("Atualizar")').first().click().catch(() => {});
    await this.page.waitForTimeout(2000);
    return true;
  }
}

function extFromBuffer(buf: Buffer, contentType: string): string {
  if (buf.slice(0, 5).toString() === '%PDF-') return '.pdf';
  if (buf.slice(0, 5).toString().includes('<?xml') || buf.slice(0, 100).toString().includes('<?xml')) return '.xml';
  if (contentType.includes('pdf')) return '.pdf';
  if (contentType.includes('xml')) return '.xml';
  return '.bin';
}

function filenameFromDisposition(cd: string | undefined): string | null {
  if (!cd) return null;
  const m = cd.match(/filename[*]?=(?:UTF-8''|")?([^";]+)/i);
  return m ? decodeURIComponent(m[1].replace(/"/g, '')) : null;
}

export async function baixarViaApi(
  context: BrowserContext,
  downloadHref: string,
  destDir: string,
  baseName: string
): Promise<string | null> {
  const url = downloadHref.startsWith('http') ? downloadHref : `${config.baseUrl}${downloadHref}`;

  const response = await context.request.get(url, { timeout: 120000 });
  if (!response.ok()) {
    logger.error(`Download falhou ${response.status()} — ${url.slice(0, 120)}`);
    return null;
  }

  const buf = Buffer.from(await response.body());
  const ct = response.headers()['content-type'] || '';
  const fromHeader = filenameFromDisposition(response.headers()['content-disposition']);
  const ext = fromHeader ? path.extname(fromHeader) : extFromBuffer(buf, ct);
  const safeBase = baseName.replace(/[<>:"/\\|?*+]/g, '_');
  const fileName = fromHeader ? fromHeader.replace(/[<>:"/\\|?*+]/g, '_') : `${safeBase}${ext}`;

  fs.mkdirSync(destDir, { recursive: true });
  const filePath = path.join(destDir, fileName);

  if (!isForceRedownload() && fs.existsSync(filePath)) {
    logger.info(`Ja existe: ${fileName}`);
    return filePath;
  }

  fs.writeFileSync(filePath, buf);
  logger.info(`Baixado: ${fileName} (${buf.length} bytes, ${ct || ext})`);
  return filePath;
}

/** Tenta variantes XML trocando parametro ou sufixo na URL (se existir). */
export async function tentarVariantesXml(
  context: BrowserContext,
  downloadHref: string,
  destDir: string,
  baseName: string
): Promise<string | null> {
  const variants = [
    downloadHref,
    downloadHref.replace(/\.pdf/i, '.xml'),
    downloadHref.includes('?') ? `${downloadHref}&format=xml` : `${downloadHref}?format=xml`,
    downloadHref.includes('?') ? `${downloadHref}&tipo=xml` : `${downloadHref}?tipo=xml`,
  ];

  for (const href of [...new Set(variants)]) {
    const url = href.startsWith('http') ? href : `${config.baseUrl}${href}`;
    try {
      const res = await context.request.get(url, { timeout: 30000 });
      if (!res.ok()) continue;
      const buf = Buffer.from(await res.body());
      const ct = res.headers()['content-type'] || '';
      if (extFromBuffer(buf, ct) === '.xml') {
        const filePath = path.join(destDir, `${baseName}.xml`);
        if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, buf);
        logger.info(`XML encontrado via variante: ${url.slice(0, 100)}`);
        return filePath;
      }
    } catch {
      /* tenta proxima */
    }
  }
  return null;
}
