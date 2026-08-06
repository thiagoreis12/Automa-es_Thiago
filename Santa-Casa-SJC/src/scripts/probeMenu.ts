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

    const links = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a, span, li, div'))
        .filter((el) => /extrato de pagamento/i.test(el.textContent || ''))
        .slice(0, 10)
        .map((el) => ({
          tag: el.tagName,
          id: (el as HTMLElement).id,
          className: (el as HTMLElement).className,
          onclick: (el as HTMLElement).getAttribute('onclick'),
          href: (el as HTMLAnchorElement).href,
          text: el.textContent?.trim().slice(0, 80),
          visible: !!(el as HTMLElement).offsetParent,
        }))
    );
    console.log(JSON.stringify(links, null, 2));
    await browserManager.screenshot('menu-extrato');
  } finally {
    await browserManager.close();
  }
}

main();
