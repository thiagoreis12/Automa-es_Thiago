/**
 * Teste: 1 demonstrativo via API direta -> downloads/teste/
 */
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { USUARIO, SENHA, URL_PORTAL, HEADLESS } = require('../config.js');
const { criarCapturaHeader, baixarXmlViaApi, instalarCapturaHeadersApi } = require('../downloadApi.js');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function log(msg) {
  console.log(`[teste-api] ${msg}`);
}

function resolverChrome() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean);
  for (const c of candidatos) if (fs.existsSync(c)) return c;
}

(async () => {
  const pastaTeste = path.join(__dirname, '..', 'downloads', 'teste');
  fs.mkdirSync(pastaTeste, { recursive: true });
  const mes = process.env.HAPVIDA_MES_TESTE || '07/2025';
  const [mm, yyyy] = mes.split('/');

  const browser = await puppeteer.launch({
    headless: HEADLESS ? 'new' : false,
    executablePath: resolverChrome(),
    args: ['--disable-blink-features=AutomationControlled'],
    defaultViewport: { width: 1920, height: 1080 },
  });
  const page = (await browser.pages())[0];
  page.__hapvidaApiHeaders = instalarCapturaHeadersApi(page);

  try {
    await page.goto(URL_PORTAL, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForSelector('#cnpj');
    await page.type('#cnpj', USUARIO, { delay: 20 });
    await page.type('#password', SENHA, { delay: 20 });
    await page.click('button[type="submit"]');
    await sleep(3000);

    await page.evaluate(() => {
      [...document.querySelectorAll('path')].forEach((p) => {
        if ((p.getAttribute('d') || '').startsWith('M224,128')) {
          (p.closest('button') || p.closest('a'))?.click();
        }
      });
    });
    await sleep(1000);
    await page.evaluate(() => {
      [...document.querySelectorAll('a')]
        .find((a) => a.getAttribute('href') === '/medical-production')
        ?.click();
    });
    await page.waitForSelector('#productionMonth');
    await page.type('#productionMonth', `${mm}/${yyyy}`, { delay: 30 });
    await page.keyboard.press('Tab');
    await sleep(500);
    await page.evaluate(() => {
      [...document.querySelectorAll('path')].forEach((p) => {
        if ((p.getAttribute('d') || '').startsWith('M229.66,218.34')) {
          (p.closest('button') || p.closest('a'))?.click();
        }
      });
    });
    await sleep(3000);

    const cap = criarCapturaHeader(page);
    await page.evaluate(() => {
      const paths = [...document.querySelectorAll('path')];
      const clicaveis = [];
      for (const p of paths) {
        if ((p.getAttribute('d') || '').startsWith('M216,64H56')) {
          const c = p.closest('button') || p.closest('a') || p.closest('[role="button"]');
          if (c) clicaveis.push(c);
        }
      }
      clicaveis[0]?.click();
    });
    await sleep(2500);
    const dados = cap.get();
    cap.dispose();

    if (!dados) throw new Error('Nao capturei header do demonstrativo');

    const baixado = await baixarXmlViaApi(
      page,
      dados.uuid,
      dados.processNumber,
      pastaTeste,
      log,
      page.__hapvidaApiHeaders
    );
    log(`OK -> ${baixado.caminho}`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
