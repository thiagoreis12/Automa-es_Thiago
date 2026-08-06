import 'dotenv/config';
import { loadOperadoras, getOperadoraById, getRelatorio } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), 'sagrada-familia');
  if (!op) throw new Error('sagrada-familia nao encontrada');

  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await new LoginPage(page).performLogin(op.usuario, op.senha, { match: 'OSASCO' });
    await sleep(2000);

    const extrato = new ExtratoPagamentoPage(page, getRelatorio(op));
    await extrato.navigateToExtrato();
    await extrato.setPeriodo('01/01/2026', '31/03/2026');
    await extrato.pesquisar();
    await sleep(3000);

    const info = await page.evaluate(() => {
      const rel = document.querySelector('[id^="ext-relatorios"]') as HTMLSelectElement | null;
      return {
        url: location.href,
        relId: rel?.id,
        relOptions: rel ? Array.from(rel.options).map((o) => ({ v: o.value, t: o.textContent?.trim() })) : [],
        rows: document.querySelectorAll('table tr').length,
      };
    });
    console.log(JSON.stringify(info, null, 2));

    const saved = await extrato.downloadRelatorio(op.name, 'osasco', '01/01/2025', '31/03/2025');
    console.log('saved:', saved);
  } finally {
    await browserManager.close();
  }
}

main().catch((e) => {
  logger.error(String(e));
  process.exit(1);
});
