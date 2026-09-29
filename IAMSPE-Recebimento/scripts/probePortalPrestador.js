const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const DEBUG = path.join(__dirname, '..', 'debug', 'probe-portal-prestador');
const { loadCompanies } = require('../companies.js');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function resolverChrome() {
  for (const c of [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean)) {
    if (fs.existsSync(c)) return c;
  }
}

async function snap(page, name) {
  fs.mkdirSync(DEBUG, { recursive: true });
  fs.writeFileSync(path.join(DEBUG, `${name}.html`), await page.content());
  await page.screenshot({ path: path.join(DEBUG, `${name}.png`), fullPage: true });
}

async function main() {
  const empresa = loadCompanies()[0];
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: resolverChrome(),
    args: ['--no-sandbox'],
  });

  try {
  const page = await browser.newPage();

  await page.goto('https://portal-prestador.iamspe.sp.gov.br/faturamento', {
    waitUntil: 'networkidle2',
    timeout: 90000,
  });
  await page.waitForSelector('#usuario', { timeout: 30000 });
  await page.click('#usuario', { clickCount: 3 });
  await page.type('#usuario', empresa.usuario, { delay: 25 });
  await page.click('#senha', { clickCount: 3 });
  await page.type('#senha', empresa.senha, { delay: 25 });
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('Entrar'));
    if (btn) btn.click();
  });
  await sleep(8000);
  await snap(page, 'pos-login');

  const routes = [
    'https://portal-prestador.iamspe.sp.gov.br/servicos-disponiveis',
    'https://portal-prestador.iamspe.sp.gov.br/faturamento',
    'https://portal-prestador.iamspe.sp.gov.br/faturamento/movimento-recebido',
    'https://portal-prestador.iamspe.sp.gov.br/gestao-guias',
  ];

  const out = [];
  for (const url of routes) {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
    await sleep(4000);
    const info = await page.evaluate(() => ({
      url: location.href,
      cards: [...document.querySelectorAll('h4')].map((h) => h.textContent.trim()),
      menus: [...document.querySelectorAll('span, a, li')].map((e) => (e.textContent || '').trim()).filter((t) =>
        /faturamento|movimento|demonstrativo|recebido|download|anexo|anal/i.test(t)
      ),
      body: document.body.innerText.slice(0, 2500),
    }));
    out.push(info);
    await snap(page, url.split('/').pop() || 'root');
  }

  console.log(JSON.stringify(out, null, 2));
  } finally {
    await browser.close().catch(() => {});
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
