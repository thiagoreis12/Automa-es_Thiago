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
    await new LoginPage(page).performLogin(op.usuario, op.senha);
    await sleep(2000);

    await new ExtratoPagamentoPage(page, getRelatorio(op)).navigateToExtrato();
    await sleep(2000);

    const info = await page.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('select')).map((s) => ({
        id: s.id,
        name: s.name,
        visible: !!(s as HTMLElement).offsetParent,
        options: Array.from(s.querySelectorAll('option')).slice(0, 20).map((o) => ({
          value: o.value,
          text: o.textContent?.trim(),
        })),
      }));
      return {
        url: location.href,
        selects,
        hasDataInicio: !!document.querySelector('#dataInicioFiltro'),
        hasExtRel: !!document.querySelector('[id^="ext-relatorios"]'),
      };
    });

    console.log(JSON.stringify(info, null, 2));
    await browserManager.screenshot('extrato-sagrada-familia');
  } finally {
    await browserManager.close();
  }
}

main().catch((e) => {
  logger.error(String(e));
  process.exit(1);
});
