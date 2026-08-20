import 'dotenv/config';
import { loadOperadoras } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';

async function main() {
  const [op] = loadOperadoras();
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const login = new LoginPage(page);
    const ok = await login.performLogin(op.usuario, op.senha, op.unidades[0]);
    console.log('LOGIN', ok, page.url());
    if (!ok) return;

    const extrato = new ExtratoPagamentoPage(page);
    await extrato.navigateToExtrato();
    await extrato.setPeriodo('01/07/2026', '31/07/2026');
    await extrato.pesquisar();

    const selects = await page.evaluate(() =>
      Array.from(document.querySelectorAll('select')).map((s) => ({
        id: s.id,
        name: s.name,
        options: Array.from(s.options).map((o) => ({ v: o.value, t: (o.textContent || '').trim() })),
      }))
    );
    console.log(JSON.stringify(selects, null, 2));
  } finally {
    await browserManager.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
