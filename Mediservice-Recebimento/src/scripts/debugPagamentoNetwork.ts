/**
 * Diagnóstico: captura rede/UI ao clicar em Pagamento no Mediservice.
 * Uso: npx tsx src/scripts/debugPagamentoNetwork.ts [mm/aaaa]
 */
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

const PERIODO = process.argv[2] || '12/2025';
const SESSION = path.join(process.cwd(), '.session.gastroimagem.json');
const OUT = path.join(process.cwd(), 'debug');

async function main() {
  if (!fs.existsSync(SESSION)) {
    console.error('Sessão não encontrada:', SESSION);
    process.exit(1);
  }
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    storageState: SESSION,
    acceptDownloads: true,
    viewport: { width: 1920, height: 1080 },
  });
  const page = await context.newPage();

  const networkLog: string[] = [];
  const push = (line: string) => {
    networkLog.push(line);
    console.log(line);
  };

  page.on('request', (req) => {
    const url = req.url();
    if (
      url.includes('ssaude.bradescoseguros') ||
      url.includes('MediService') ||
      url.includes('demonstrativo') ||
      url.includes('pagamento') ||
      url.includes('.zip') ||
      url.includes('.xml')
    ) {
      push(`REQ ${req.method()} ${url}`);
      const post = req.postData();
      if (post && post.length < 2000) push(`  body: ${post}`);
    }
  });

  page.on('response', async (res) => {
    const url = res.url();
    if (
      url.includes('ssaude.bradescoseguros') ||
      url.includes('MediService') ||
      url.includes('demonstrativo') ||
      url.includes('pagamento')
    ) {
      const ct = res.headers()['content-type'] || '';
      push(`RES ${res.status()} ${url} [${ct}]`);
      if (ct.includes('json') && res.status() < 400) {
        try {
          const txt = await res.text();
          if (txt.length < 3000) push(`  json: ${txt}`);
        } catch { /* body already consumed */ }
      }
    }
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') push(`CONSOLE ERR: ${msg.text()}`);
  });

  await page.goto(
    'https://www.mediservice.com.br/wps/portal/mediservice/mediservice/arealogada/credenciado/extratos/demonstrativo_pagamento_medico',
    { waitUntil: 'domcontentloaded' }
  );
  await page.waitForTimeout(5000);

  // Snapshot dos botões visíveis
  const buttons = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button, input[type="button"], input[type="submit"], a.btn'))
      .map((el) => ({
        tag: el.tagName,
        text: (el.textContent || '').trim().slice(0, 80),
        disabled: (el as HTMLButtonElement).disabled ?? false,
        visible: (el as HTMLElement).offsetParent !== null,
      }))
  );
  push('BUTTONS: ' + JSON.stringify(buttons, null, 2));

  // Preenche período
  await page.evaluate((val) => {
    const inp = document.querySelector('input[placeholder="mm/aaaa"]') as HTMLInputElement | null;
    if (!inp) return;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    setter.call(inp, val);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    inp.dispatchEvent(new Event('blur', { bubbles: true }));
  }, PERIODO);

  const radio = page.locator('input[type="radio"][value="4.03.00"]');
  if (await radio.count()) await radio.first().check().catch(() => {});
  await page.waitForTimeout(1500);

  const buttonsAfter = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button'))
      .map((el) => ({
        text: (el.textContent || '').trim(),
        disabled: el.disabled,
      }))
  );
  push('BUTTONS AFTER FILL: ' + JSON.stringify(buttonsAfter));

  // Tenta Consultar se existir
  const consultar = page.locator('button:has-text("Consultar"), input[value*="Consultar"]').first();
  if (await consultar.count()) {
    push('--- Clicando Consultar ---');
    const popupPromise = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await consultar.click();
    await page.waitForTimeout(5000);
    const popup = await popupPromise;
    if (popup) {
      push('POPUP URL: ' + popup.url());
      await popup.waitForLoadState('load').catch(() => {});
      const html = await popup.content();
      fs.writeFileSync(path.join(OUT, `consultar_${PERIODO.replace('/', '-')}.html`), html);
      await popup.screenshot({ path: path.join(OUT, `consultar_${PERIODO.replace('/', '-')}.png`), fullPage: true });
      await popup.close();
    }
    const modalText = await page.locator('.modal, [role="dialog"], mat-dialog-container').first().textContent().catch(() => null);
    if (modalText) push('MODAL: ' + modalText.slice(0, 500));
  }

  // Clica Gerar Arquivo XML
  push('--- Clicando Gerar Arquivo XML ---');
  const gerar = page.locator('button:has-text("Gerar Arquivo XML")').first();
  const downloadPromise = page.waitForEvent('download', { timeout: 35000 }).catch(() => null);
  const newPagePromise = context.waitForEvent('page', { timeout: 35000 }).catch(() => null);
  await gerar.click();
  await page.waitForTimeout(8000);

  const download = await downloadPromise;
  if (download) {
    const p = path.join(OUT, `download_${PERIODO.replace('/', '-')}.zip`);
    await download.saveAs(p);
    push('DOWNLOAD OK: ' + p);
  } else {
    push('DOWNLOAD: nenhum evento');
  }

  const newPage = await newPagePromise;
  if (newPage) {
    push('NEW PAGE: ' + newPage.url());
    await newPage.close();
  }

  // Verifica blob links / iframes
  const pageInfo = await page.evaluate(() => ({
    url: location.href,
    iframes: Array.from(document.querySelectorAll('iframe')).map((f) => f.src),
    alerts: document.querySelector('.alert, .toast, .snackbar, .mat-snack-bar-container')?.textContent?.trim(),
  }));
  push('PAGE INFO: ' + JSON.stringify(pageInfo));

  await page.screenshot({ path: path.join(OUT, `pagamento_${PERIODO.replace('/', '-')}.png`), fullPage: true });
  fs.writeFileSync(path.join(OUT, `network_${PERIODO.replace('/', '-')}.log`), networkLog.join('\n'));

  await browser.close();
  console.log('\nDebug salvo em', OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
