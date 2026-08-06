import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const page = await browserManager.init();
  try {
    await page.goto('https://3673prd-plano.cloudmv.com.br/mvautorizadorguias/', { waitUntil: 'domcontentloaded' });
    await page.fill('#usuario', '234');
    await page.fill('#senha', '123456');
    await page.locator('#senha').press('Tab');
    await sleep(4000);
    const data = await page.evaluate(() => ({
      aut: Array.from((document.querySelector('#autorizadorLocalAtendimento') as HTMLSelectElement)?.options || []).map(
        (o) => ({ v: o.value, t: o.textContent?.trim() })
      ),
      local: Array.from((document.querySelector('#localAtendimento') as HTMLSelectElement)?.options || []).map(
        (o) => ({ v: o.value, t: o.textContent?.trim() })
      ),
    }));
    console.log(JSON.stringify(data, null, 2));
  } finally {
    await browserManager.close();
  }
}

main();
