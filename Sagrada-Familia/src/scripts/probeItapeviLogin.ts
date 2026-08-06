import 'dotenv/config';
import { getOperadoraById, loadOperadoras } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), 'sagrada-familia-itapevi')!;
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const user = page.locator('#usuario');
    await user.fill('');
    await user.pressSequentially(op.usuario, { delay: 40 });
    await page.fill('#senha', op.senha);
    await page.locator('#senha').press('Tab');
    await sleep(5000);

    for (let i = 0; i < 8; i++) {
      const data = await page.evaluate(() => {
        const aut = document.querySelector('#autorizadorLocalAtendimento') as HTMLSelectElement | null;
        const local = document.querySelector('#localAtendimento') as HTMLSelectElement | null;
        const err = document.querySelector('.error, .alert, #mensagem')?.textContent?.trim();
        return {
          url: location.href,
          autVisible: aut ? !!aut.offsetParent : false,
          autDisplay: aut ? getComputedStyle(aut).display : null,
          autOptions: aut ? Array.from(aut.options).map((o) => ({ v: o.value, t: o.textContent?.trim() })) : [],
          localOptions: local ? Array.from(local.options).map((o) => ({ v: o.value, t: o.textContent?.trim() })) : [],
          err,
        };
      });
      console.log(`t=${i}`, JSON.stringify(data));
      if (data.autOptions.length > 1) break;
      await sleep(2000);
    }

    await page.locator('#btnLogin, input[type="submit"]').first().click().catch(() => page.locator('#senha').press('Enter'));
    await sleep(4000);
    console.log('after login url:', page.url());
    await browserManager.screenshot('itapevi-login-probe');
  } finally {
    await browserManager.close();
  }
}

main();
