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

    const href = await page.locator('a.link.type2[href*="guia_extrato_pagamento"]').first().getAttribute('href');
    console.log('href:', href);
    await page.goto(new URL(href!, page.url()).href, { waitUntil: 'networkidle', timeout: 60000 });
    await sleep(2000);
    console.log('url:', page.url());
    console.log('title:', await page.title());
    console.log('inicio count:', await page.locator('#dataInicioFiltro').count());
    console.log('body:', (await page.locator('body').innerText()).slice(0, 800));
    await browserManager.screenshot('goto-extrato');
  } finally {
    await browserManager.close();
  }
}

main();
