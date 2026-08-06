import 'dotenv/config';
import { loadOperadoras, getOperadoraById } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), 'sagrada-familia')!;
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await new LoginPage(page).performLogin(op.usuario, op.senha);
    await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
    await sleep(5000);

    console.log('url:', page.url());
    console.log('frames:', page.frames().map((f) => f.url()));
    const count = await page.getByRole('link', { name: 'Extrato de Pagamento' }).count();
    console.log('extrato links:', count);

    if (count > 0) {
      await page.getByRole('link', { name: 'Extrato de Pagamento' }).first().click();
      await page.waitForLoadState('domcontentloaded');
      await sleep(3000);
      console.log('after url:', page.url());
      console.log('inicio:', await page.locator('#dataInicioFiltro').count());
    }
  } finally {
    await browserManager.close();
  }
}

main();
