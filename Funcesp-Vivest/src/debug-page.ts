import { browserManager } from '@browser/BrowserManager.js';
import { config } from '@config/index.js';
import { loadCompanies, getCompanyById } from '@config/companies.js';
import { LoginPage } from '@pages/LoginPage.js';
import { DemonstrativoPagamentoPage } from '@pages/DemonstrativoPagamentoPage.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';

loadCompanies();
const company = getCompanyById('santa-casa')!;

const page = await browserManager.init();
await page.goto(config.urls.login, { waitUntil: 'domcontentloaded' });

const loginPage = new LoginPage(page);
await loginPage.performLogin(company.login, company.password);

const demoPage = new DemonstrativoPagamentoPage(page);
await demoPage.navigateFromHome();
await sleep(2000);

const info = await page.evaluate(() => {
  const inputs = Array.from(document.querySelectorAll('input')).map((el) => ({
    id: el.id,
    name: el.name,
    type: el.type,
    className: el.className,
    dataBind: el.getAttribute('data-bind'),
    placeholder: el.placeholder,
    value: el.value,
    visible: !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length),
    display: getComputedStyle(el).display,
    parent: el.parentElement?.className?.slice(0, 80),
  }));

  const calendars = Array.from(document.querySelectorAll('span.fa-calendar')).map((el, i) => ({
    index: i,
    visible: !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length),
    parent: el.parentElement?.outerHTML?.slice(0, 200),
  }));

  return { url: location.href, inputs, calendars, bodySnippet: document.body.innerHTML.slice(0, 3000) };
});

console.log(JSON.stringify(info, null, 2));
await browserManager.screenshot('debug-demonstrativo');
await browserManager.close();
