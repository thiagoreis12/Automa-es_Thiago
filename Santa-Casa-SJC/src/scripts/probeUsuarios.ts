import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';
import { sleep } from '../utils/retry.js';

async function tryLogin(usuario: string): Promise<void> {
  const page = await browserManager.init();
  try {
    await page.goto('https://3673prd-plano.cloudmv.com.br/mvautorizadorguias/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const el = document.querySelector('#usuario') as HTMLInputElement;
      el.removeAttribute('type');
    });
    await page.click('#usuario');
    await page.keyboard.type(usuario, { delay: 50 });
    await page.click('#senha');
    await page.keyboard.type('123456', { delay: 30 });
    await sleep(4000);
    const data = await page.evaluate(() => ({
      user: (document.querySelector('#usuario') as HTMLInputElement)?.value,
      aut: Array.from((document.querySelector('#autorizadorLocalAtendimento') as HTMLSelectElement)?.options || []).map(
        (o) => o.textContent?.trim()
      ),
      vis: !!(document.querySelector('#autorizadorLocalAtendimento') as HTMLElement)?.offsetParent,
    }));
    console.log(usuario, JSON.stringify(data));
  } finally {
    await browserManager.close();
  }
}

async function main(): Promise<void> {
  for (const u of ['DIMEGITAPEVI', 'dimegitapevi', '232']) {
    await tryLogin(u);
  }
}

main();
