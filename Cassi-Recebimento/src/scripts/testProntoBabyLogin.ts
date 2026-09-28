import { loadCompanies, getCompanyById } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginService } from '../services/LoginService.js';
import { config } from '../config/index.js';

loadCompanies();
const targets: [string, string][] = [
  ['PB', 'Bco do Brasil / CASSI (PB)'],
  ['CPL', 'Bco do Brasil / CASSI (CPL)'],
  ['IEP', 'Bco do Brasil / CASSI (IEP)'],
  ['Prosil', 'Bco do Brasil / CASSI (PROSIL)'],
];

for (const [unit, id] of targets) {
  const c = getCompanyById(id);
  if (!c) {
    console.log(`FAIL|${unit}||nao encontrado`);
    continue;
  }
  try {
    const page = await browserManager.init();
    await page.goto(config.urls.login, { waitUntil: 'domcontentloaded' });
    const ok = await new LoginService(page, 1).loginWithRetry(c);
    await browserManager.close();
    console.log(`${ok ? 'OK' : 'FAIL'}|${unit}|${c.cnpj.slice(0, 8)}...`);
  } catch (e) {
    await browserManager.close().catch(() => {});
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`FAIL|${unit}|${c.cnpj.slice(0, 8)}...|${msg}`);
  }
}
