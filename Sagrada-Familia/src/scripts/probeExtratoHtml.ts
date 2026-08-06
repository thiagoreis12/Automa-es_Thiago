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
    await new LoginPage(page).performLogin(op.usuario, op.senha);
    await sleep(2000);
    const extrato = new ExtratoPagamentoPage(page, getRelatorio(op));
    await extrato.navigateToExtrato();
    await extrato.setPeriodo('01/01/2025', '31/03/2025');
    await extrato.pesquisar();
    await sleep(5000);

    const html = await page.evaluate(() => {
      const rels = Array.from(document.querySelectorAll('[id*="relatorio"], [id*="ext-relatorios"], select')).map((el) => ({
        tag: el.tagName,
        id: (el as HTMLElement).id,
        name: (el as HTMLSelectElement).name,
        html: (el as HTMLElement).outerHTML.slice(0, 300),
      }));
      const tables = Array.from(document.querySelectorAll('table')).slice(0, 2).map((t) => t.innerText.slice(0, 500));
      return { rels, tables, bodySnippet: document.body.innerText.slice(0, 1500) };
    });
    console.log(JSON.stringify(html, null, 2));
    await browserManager.screenshot('apos-pesquisa');
  } finally {
    await browserManager.close();
  }
}

main();
