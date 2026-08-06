import 'dotenv/config';
import { getOperadoraById, getRelatorio, loadOperadoras } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';
import { sleep } from '../utils/retry.js';
import fs from 'fs';

async function probe(id: string, periodo: [string, string]): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), id)!;
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const login = new LoginPage(page);
    const ok = await login.performLogin(op.usuario, op.senha, op.unidades[0]);
    console.log(id, 'login:', ok);
    if (!ok) return;

    const extrato = new ExtratoPagamentoPage(page, getRelatorio(op));
    await extrato.navigateToExtrato();
    await extrato.setPeriodo(periodo[0], periodo[1]);
    await extrato.pesquisar();

    const selects = await page.evaluate(() =>
      Array.from(document.querySelectorAll('select[id^="ext-relatorios"]')).map((s) => ({
        id: s.id,
        options: Array.from((s as HTMLSelectElement).options).map((o) => ({ v: o.value, t: o.textContent?.trim() })),
      }))
    );
    console.log('selects:', JSON.stringify(selects, null, 2));

    const saved = await extrato.downloadRelatorio(op.name, op.unidades[0].id, periodo[0], periodo[1]);
    if (saved && fs.existsSync(saved)) {
      console.log('size:', fs.statSync(saved).size, 'path:', saved);
    }
  } finally {
    await browserManager.close();
    await sleep(2000);
  }
}

async function main(): Promise<void> {
  await probe('sagrada-familia-itapevi', ['01/04/2025', '29/06/2025']);
  await probe('sagrada-familia-osasco', ['01/04/2025', '29/06/2025']);
}

main();
