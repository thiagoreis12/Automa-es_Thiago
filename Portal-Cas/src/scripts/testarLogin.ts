import 'dotenv/config';
import { loadOperadoras } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';

async function main() {
  const [op] = loadOperadoras();
  const page = await browserManager.init();
  try {
    page.on('response', (r) => {
      const loc = r.headers()['location'];
      if (loc || /autentica|passo1|login/i.test(r.url())) {
        console.log(`RESP ${r.status()} ${r.url()}${loc ? ' -> ' + loc : ''}`);
      }
    });

    console.log('Abrindo', op.portalUrl);
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    console.log('URL login:', page.url());

    const ok = await new LoginPage(page).performLogin(op.usuario, op.senha, op.unidades[0]);
    console.log('LOGIN OK?', ok);
    console.log('URL final:', page.url());
    console.log('Titulo:', await page.title().catch(() => ''));
    await browserManager.screenshot('testar-login');
  } finally {
    await browserManager.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
