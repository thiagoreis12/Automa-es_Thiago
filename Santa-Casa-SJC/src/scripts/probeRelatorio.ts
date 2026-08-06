import 'dotenv/config';
import { loadOperadoras, getOperadoraById, getRelatorio } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), 'sagrada-familia')!;
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await new LoginPage(page).performLogin(op.usuario, op.senha, { match: 'OSASCO' });
    await sleep(2000);
    const extrato = new ExtratoPagamentoPage(page, getRelatorio(op));
    await extrato.navigateToExtrato();
    await extrato.setPeriodo('01/01/2026', '31/03/2026');
    await extrato.pesquisar();

    const popupPromise = page.context().waitForEvent('page', { timeout: 20000 }).catch(() => null);
    await page.locator('[id^="ext-relatorios"]').first().selectOption('4');
    await sleep(5000);

    const popup = await popupPromise;
    const pages = page.context().pages();
    console.log('pages:', pages.map((p) => p.url()));

    for (const p of pages) {
      const info = await p.evaluate(() => ({
        url: location.href,
        title: document.title,
        iframes: document.querySelectorAll('iframe').length,
        embeds: document.querySelectorAll('embed').length,
        downloadBtns: Array.from(document.querySelectorAll('cr-icon-button, a, button'))
          .filter((el) => /baixar|download|save/i.test(el.outerHTML))
          .slice(0, 5)
          .map((el) => ({ tag: el.tagName, id: (el as HTMLElement).id, label: el.getAttribute('aria-label') })),
        body: document.body.innerText.slice(0, 400),
      }));
      console.log(JSON.stringify(info, null, 2));
    }

    if (popup) await browserManager.screenshot('popup-relatorio');
    await browserManager.screenshot('apos-relatorio');
  } finally {
    await browserManager.close();
  }
}

main();
