import 'dotenv/config';
import { loadOperadoras, getOperadoraById } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const op = getOperadoraById(loadOperadoras(), 'sagrada-familia');
  if (!op) throw new Error('sagrada-familia nao encontrada');

  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'networkidle', timeout: 60000 });
    const login = new LoginPage(page);
    await login.performLogin(op.usuario, op.senha);
    await sleep(3000);

    const info = await page.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('select')).map((s) => ({
        id: s.id,
        name: s.name,
        options: Array.from(s.querySelectorAll('option')).map((o) => ({
          value: o.value,
          text: o.textContent?.trim(),
        })),
      }));
      const menus = Array.from(document.querySelectorAll('span.texto')).map((s) => s.textContent?.trim());
      return { url: location.href, title: document.title, selects, menus };
    });

    console.log(JSON.stringify(info, null, 2));
    await browserManager.screenshot('pos-login-sagrada-familia');
  } finally {
    await browserManager.close();
  }
}

main().catch((e) => {
  logger.error(String(e));
  process.exit(1);
});
