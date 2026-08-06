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
    await sleep(3000);

    const link = page.locator('#menu_extrato_pagamento');
    await link.waitFor({ state: 'visible', timeout: 15000 });
    await Promise.all([
      page.waitForURL(/guia_extrato_pagamento/, { timeout: 30000 }),
      link.click(),
    ]);
    await sleep(2000);
    console.log('url:', page.url());
    console.log('has inicio:', await page.locator('#dataInicioFiltro').count());
    await browserManager.screenshot('extrato-nav');
  } finally {
    await browserManager.close();
  }
}

main();
