import fs from 'fs';
import path from 'path';
import { browserManager } from '../browser/BrowserManager.js';
import { config } from '../config/index.js';
import { LoginPage } from '../pages/LoginPage.js';
import { logger } from '../utils/logger.js';

type CapturedRequest = {
  method: string;
  url: string;
  resourceType: string;
  postData?: string;
  status?: number;
  contentType?: string;
};

async function main() {
  const captured: CapturedRequest[] = [];
  const page = await browserManager.init();

  page.on('request', (req) => {
    const url = req.url();
    if (
      url.includes('planomedico.inb.gov.br') &&
      !url.match(/\.(css|js|png|jpg|gif|woff|svg|ico)(\?|$)/i)
    ) {
      captured.push({
        method: req.method(),
        url,
        resourceType: req.resourceType(),
        postData: req.postData() || undefined,
      });
    }
  });

  page.on('response', async (res) => {
    const url = res.url();
    if (!url.includes('planomedico.inb.gov.br')) return;
    const ct = res.headers()['content-type'] || '';
    if (
      ct.includes('pdf') ||
      ct.includes('xml') ||
      ct.includes('octet-stream') ||
      url.includes('Download') ||
      url.includes('download') ||
      url.includes('Demonstrativo')
    ) {
      captured.push({
        method: res.request().method(),
        url,
        resourceType: res.request().resourceType(),
        status: res.status(),
        contentType: ct,
      });
    }
  });

  const login = new LoginPage(page);
  await login.login();
  await page.waitForTimeout(2000);

  // Expandir menu Demonstrativos
  await page.locator('span.title', { hasText: 'Demonstrativos' }).first().click();
  await page.waitForTimeout(500);

  // Pagamento
  logger.info('=== PROBE: Demonstrativo de pagamento ===');
  await page.locator('span.title', { hasText: 'Demonstrativo de pagamento' }).click();
  await page.waitForTimeout(3000);

  const pagamentoHtml = await page.content();
  fs.writeFileSync(path.join(config.paths.debug, 'pagamento-page.html'), pagamentoHtml);

  const downloadBtns = page.locator('span.btn:has(i.fa-download)', { hasText: 'Download' });
  const count = await downloadBtns.count();
  logger.info(`Botoes Download pagamento: ${count}`);

  if (count > 0) {
    const popupPromise = page.context().waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await downloadBtns.first().click();
    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      logger.info(`Popup URL: ${popup.url()}`);
      await popup.waitForTimeout(3000);
      fs.writeFileSync(path.join(config.paths.debug, 'popup-pagamento-url.txt'), popup.url());

      popup.on('response', async (res) => {
        const url = res.url();
        const ct = res.headers()['content-type'] || '';
        logger.info(`[popup resp] ${res.status()} ${ct} ${url.slice(0, 200)}`);
        captured.push({
          method: res.request().method(),
          url,
          resourceType: res.request().resourceType(),
          status: res.status(),
          contentType: ct,
        });
      });

      await popup.waitForTimeout(5000);
      await popup.close().catch(() => {});
    }
  }

  // Analise de conta
  logger.info('=== PROBE: Demonstrativo de analise de conta ===');
  await page.locator('span.title', { hasText: 'Demonstrativos' }).first().click();
  await page.waitForTimeout(500);
  await page.locator('span.title', { hasText: 'Demonstrativo de análise de conta' }).click();
  await page.waitForTimeout(3000);

  const analiseHtml = await page.content();
  fs.writeFileSync(path.join(config.paths.debug, 'analise-page.html'), analiseHtml);

  const analiseBtns = page.locator('span.btn:has(i.fa-download)', { hasText: 'Download' });
  const analiseCount = await analiseBtns.count();
  logger.info(`Botoes Download analise: ${analiseCount}`);

  if (analiseCount > 0) {
    const popupPromise = page.context().waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await analiseBtns.first().click();
    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      logger.info(`Popup analise URL: ${popup.url()}`);
      fs.writeFileSync(path.join(config.paths.debug, 'popup-analise-url.txt'), popup.url());
      await popup.waitForTimeout(5000);
      await popup.close().catch(() => {});
    }
  }

  // Salvar capturas
  const out = path.join(config.paths.debug, 'network-capture.json');
  fs.writeFileSync(out, JSON.stringify(captured, null, 2));
  logger.info(`Capturas salvas: ${out} (${captured.length} entradas)`);

  // Procurar links XML no HTML
  const xmlHints = [...pagamentoHtml.matchAll(/xml|XML|\.xml|tipo=xml/gi)].slice(0, 20);
  logger.info(`Hints XML no HTML pagamento: ${xmlHints.length}`);

  await browserManager.close();
}

main().catch(async (err) => {
  logger.error(String(err));
  await browserManager.close();
  process.exit(1);
});
