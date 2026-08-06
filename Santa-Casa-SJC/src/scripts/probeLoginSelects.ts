import 'dotenv/config';
import { loadOperadoras, getOperadoraById } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), 'sagrada-familia')!;
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.fill('#usuario', op.usuario);
    await page.fill('#senha', op.senha);
    await sleep(3000);

    for (let i = 0; i < 10; i++) {
      const data = await page.evaluate(() => {
        const local = document.querySelector('#localAtendimento') as HTMLSelectElement | null;
        const aut = document.querySelector('#autorizadorLocalAtendimento') as HTMLSelectElement | null;
        return {
          localVisible: local ? !!local.offsetParent : false,
          autVisible: aut ? !!aut.offsetParent : false,
          localOptions: local ? Array.from(local.options).map((o) => ({ v: o.value, t: o.textContent?.trim() })) : [],
          autOptions: aut ? Array.from(aut.options).map((o) => ({ v: o.value, t: o.textContent?.trim() })) : [],
        };
      });
      console.log(`t=${i}`, JSON.stringify(data));
      if (data.localOptions.length > 1 || data.autOptions.length > 1) break;
      await page.locator('#senha').press('Tab');
      await sleep(1500);
    }
  } finally {
    await browserManager.close();
  }
}

main();
