import 'dotenv/config';
import { loadOperadoras, getOperadoraById } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), 'sagrada-familia')!;
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(2000);

    const data = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('input, select')).map((el) => ({
        tag: el.tagName,
        id: (el as HTMLElement).id,
        name: (el as HTMLInputElement).name,
        type: (el as HTMLInputElement).type,
        visible: !!(el as HTMLElement).offsetParent,
        options:
          el.tagName === 'SELECT'
            ? Array.from((el as HTMLSelectElement).options).map((o) => ({
                v: o.value,
                t: o.textContent?.trim(),
              }))
            : undefined,
      }));
      return { url: location.href, items };
    });
    console.log(JSON.stringify(data, null, 2));
    await browserManager.screenshot('login-page');
  } finally {
    await browserManager.close();
  }
}

main();
