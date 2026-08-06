import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const url = 'https://3673prd-plano.cloudmv.com.br/mvautorizadorguias/';
  const page = await browserManager.init();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

    await page.evaluate(() => {
      const el = document.querySelector('#usuario') as HTMLInputElement;
      el.removeAttribute('type');
      el.value = 'DIMEGITAPEVI';
      el.dispatchEvent(new Event('blur', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await sleep(5000);

    const snap = await page.evaluate(() => ({
      userVal: (document.querySelector('#usuario') as HTMLInputElement)?.value,
      aut: Array.from((document.querySelector('#autorizadorLocalAtendimento') as HTMLSelectElement)?.options || []).map(
        (o) => o.textContent?.trim()
      ),
      autVis: !!(document.querySelector('#autorizadorLocalAtendimento') as HTMLElement)?.offsetParent,
    }));
    console.log('after user blur:', snap);

    await page.fill('#senha', '123456');
    await page.locator('#senha').press('Tab');
    await sleep(5000);

    const snap2 = await page.evaluate(() => ({
      aut: Array.from((document.querySelector('#autorizadorLocalAtendimento') as HTMLSelectElement)?.options || []).map(
        (o) => ({ v: o.value, t: o.textContent?.trim() })
      ),
      autVis: !!(document.querySelector('#autorizadorLocalAtendimento') as HTMLElement)?.offsetParent,
      local: Array.from((document.querySelector('#localAtendimento') as HTMLSelectElement)?.options || []).map(
        (o) => ({ v: o.value, t: o.textContent?.trim() })
      ),
    }));
    console.log('after senha:', snap2);

    await browserManager.screenshot('itapevi-step-login');
  } finally {
    await browserManager.close();
  }
}

main();
