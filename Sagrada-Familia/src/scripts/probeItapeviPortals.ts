import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { sleep } from '../utils/retry.js';

const portals = [
  { name: 'Sagrada Familia', url: 'https://3673prd-plano.cloudmv.com.br/mvautorizadorguias/' },
  { name: 'Santa Casa', url: 'https://santacasasaudesjc.dev.br/mvautorizadorguias/' },
];

async function main(): Promise<void> {
  for (const p of portals) {
    console.log(`\n=== ${p.name} ===`);
    const page = await browserManager.init();
    try {
      await page.goto(p.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const login = new LoginPage(page);
      const ok = await login.performLogin('DIMEGITAPEVI', '123456', { match: 'ITAPEVI' });
      await sleep(2000);
      console.log('login:', ok, 'url:', page.url());
      const aut = await page.evaluate(() => {
        const s = document.querySelector('#autorizadorLocalAtendimento') as HTMLSelectElement | null;
        return s ? Array.from(s.options).map((o) => o.textContent?.trim()) : [];
      });
      console.log('autorizadores pos-login:', aut);
      await browserManager.screenshot(`itapevi-${p.name.replace(/\s/g, '-')}`);
    } finally {
      await browserManager.close();
    }
  }
}

main();
