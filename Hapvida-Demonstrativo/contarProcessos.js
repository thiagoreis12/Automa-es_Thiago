/**
 * Conta processos (linhas de demonstrativo) no portal, mês a mês.
 * Uso: node contarProcessos.js
 */
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { USUARIO, SENHA, URL_PORTAL } = require('./config.js');

const MESES_INGLES = {
  '01': 'January', '02': 'February', '03': 'March', '04': 'April',
  '05': 'May', '06': 'June', '07': 'July', '08': 'August',
  '09': 'September', '10': 'October', '11': 'November', '12': 'December',
};

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function resolverChrome() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean);
  for (const c of candidatos) if (fs.existsSync(c)) return c;
}

function gerarMeses(inicio, fim) {
  const meses = [];
  let [y, m] = inicio.split('-').map(Number);
  const [yF, mF] = fim.split('-').map(Number);
  while (y < yF || (y === yF && m <= mF)) {
    meses.push({ mm: String(m).padStart(2, '0'), yyyy: String(y), label: `${String(m).padStart(2, '0')}/${y}` });
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return meses;
}

async function evaluateHelper(page, fn, ...args) {
  return page.evaluate(fn, ...args);
}

async function clicarPorPathData(page, trechoDoD) {
  return evaluateHelper(page, (trecho) => {
    for (const p of document.querySelectorAll('path')) {
      const d = p.getAttribute('d') || '';
      if (d.startsWith(trecho)) {
        const el = p.closest('button') || p.closest('a') || p.closest('[role="button"]') || p.closest('svg')?.parentElement;
        if (el) { el.click(); return true; }
      }
    }
    return false;
  }, trechoDoD);
}

async function fazerLogin(page) {
  await page.goto(URL_PORTAL, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('#cnpj', { timeout: 20000 });
  await page.type('#cnpj', USUARIO, { delay: 20 });
  await page.type('#password', SENHA, { delay: 20 });
  await Promise.all([
    page.click('button[type="submit"]'),
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
  ]);
  await sleep(1500);
  try {
    const btn = await page.$('button[type="submit"]');
    if (btn && (await page.evaluate((el) => el.textContent.trim(), btn)) === 'Confirmar') {
      await btn.click();
      await sleep(800);
    }
  } catch (_) {}
}

async function abrirTela(page) {
  await clicarPorPathData(page, 'M224,128');
  await sleep(1000);
  await evaluateHelper(page, () => {
    const link = [...document.querySelectorAll('a')].find(
      (a) => a.getAttribute('href') === '/medical-production' || a.textContent.includes('Produção | Demonstrativo')
    );
    if (link) link.click();
  });
  await sleep(1500);
  await evaluateHelper(page, () => {
    const el = [...document.querySelectorAll('div, ol')].find((e) => e.textContent.includes('Produção Médica'));
    if (el) el.click();
  });
  await page.waitForSelector('#productionMonth', { timeout: 20000 });
}

async function contarMes(page, mes) {
  const ingles = MESES_INGLES[mes.mm];
  const input = await page.$('#productionMonth');
  if (!input) return -1;

  const valorMes = `${mes.mm}/${mes.yyyy}`;
  await input.click({ clickCount: 3 });
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await input.type(valorMes, { delay: 40 });
  await page.keyboard.press('Tab');
  await sleep(600);

  let ok = await page.evaluate(
    (mm, yyyy) => (document.querySelector('#productionMonth')?.value || '').includes(mm) &&
      (document.querySelector('#productionMonth')?.value || '').includes(yyyy),
    mes.mm,
    mes.yyyy
  );

  if (!ok) {
    await input.click();
    await sleep(800);
    const label = `Choose ${ingles} ${mes.yyyy}`;
    const anoAlvo = parseInt(mes.yyyy, 10);
    for (let nav = 0; nav < 12; nav++) {
      const anoVisivel = await page.evaluate(() => {
        const txt =
          document.querySelector('.react-datepicker-year-header')?.textContent ||
          document.querySelector('.react-datepicker__current-month')?.textContent ||
          '';
        const match = txt.match(/\d{4}/);
        return match ? parseInt(match[0], 10) : null;
      });
      if (anoVisivel === anoAlvo) break;
      const selector =
        anoVisivel !== null && anoVisivel < anoAlvo
          ? '.react-datepicker__navigation--next'
          : '.react-datepicker__navigation--previous';
      const btn = await page.$(selector);
      if (!btn) break;
      await btn.click();
      await sleep(350);
    }
    ok = await page.evaluate((lbl) => {
      const op = [...document.querySelectorAll('.react-datepicker__month-text, [role="option"]')].find(
        (el) => el.getAttribute('aria-label') === lbl
      );
      if (!op) return false;
      op.click();
      return true;
    }, label);
  }

  if (!ok) return -1;
  await sleep(500);
  const buscou = await clicarPorPathData(page, 'M229.66,218.34');
  if (!buscou) return -1;
  await sleep(3000);
  return evaluateHelper(page, () => {
    let n = 0;
    for (const p of document.querySelectorAll('path')) {
      if ((p.getAttribute('d') || '').startsWith('M216,64H56')) {
        const el = p.closest('button') || p.closest('a') || p.closest('[role="button"]') || p.closest('svg')?.parentElement;
        if (el) n++;
      }
    }
    return n;
  });
}

(async () => {
  const meses = gerarMeses('2025-01', '2026-07');
  const browser = await puppeteer.launch({
    headless: 'new',
    executablePath: resolverChrome(),
    args: ['--no-sandbox', '--window-size=1920,1080'],
    defaultViewport: { width: 1920, height: 1080 },
  });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');

  console.log('Contando processos de 01/2025 até 07/2026...\n');
  await fazerLogin(page);
  await abrirTela(page);

  let total = 0;
  const detalhes = [];
  for (const mes of meses) {
    const qtd = await contarMes(page, mes);
    detalhes.push({ mes: mes.label, qtd });
    if (qtd >= 0) total += qtd;
    console.log(`${mes.label}: ${qtd >= 0 ? qtd : 'ERRO'} processo(s)`);
  }

  console.log('\n--- RESUMO ---');
  console.log(`Meses consultados: ${meses.length}`);
  console.log(`Total de processos (soma de todas as linhas): ${total}`);
  console.log(`Meses com processos: ${detalhes.filter((d) => d.qtd > 0).length}`);
  console.log(`Meses vazios: ${detalhes.filter((d) => d.qtd === 0).length}`);

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
