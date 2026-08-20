/**
 * Captura respostas de rede ao gerar XML e baixar nas notificacoes.
 * Salva em debug/probe_rede_*.json
 */
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { USUARIO, SENHA, URL_PORTAL, HEADLESS } = require('../config.js');

const MESES_INGLES = {
  '01': 'January', '02': 'February', '03': 'March', '04': 'April',
  '05': 'May', '06': 'June', '07': 'July', '08': 'August',
  '09': 'September', '10': 'October', '11': 'November', '12': 'December',
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function resolverChrome() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean);
  for (const c of candidatos) if (fs.existsSync(c)) return c;
  return undefined;
}

function installCapture(page) {
  const captured = [];
  page.on('response', async (response) => {
    try {
      const url = response.url();
      if (/\.(png|jpg|gif|css|woff|ico|svg)(\?|$)/i.test(url)) return;
      if (/google|gstatic|mpulse|hotjar|analytics/i.test(url)) return;

      const ct = (response.headers()['content-type'] || '').toLowerCase();
      const entry = {
        url,
        status: response.status(),
        contentType: ct,
        method: response.request().method(),
      };

      if (
        ct.includes('json') ||
        ct.includes('xml') ||
        ct.includes('octet') ||
        /api|graphql|demonstr|production|notification|download|xml|file/i.test(url)
      ) {
        try {
          const buf = Buffer.from(await response.buffer());
          entry.size = buf.length;
          entry.preview = buf.slice(0, 500).toString('utf-8');
          if (ct.includes('json')) {
            try {
              entry.json = JSON.parse(buf.toString('utf-8'));
            } catch {
              /* ignore */
            }
          }
        } catch {
          entry.preview = '(body unavailable)';
        }
      }
      captured.push(entry);
    } catch {
      /* ignore */
    }
  });
  return captured;
}

async function login(page) {
  await page.goto(URL_PORTAL, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('#cnpj', { timeout: 20000 });
  await page.type('#cnpj', USUARIO, { delay: 20 });
  await page.type('#password', SENHA, { delay: 20 });
  await Promise.all([
    page.click('button[type="submit"]'),
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
  ]);
  await sleep(1500);
  const confirmar = await page.$('button[type="submit"]');
  if (confirmar) {
    const txt = await page.evaluate((el) => el.textContent.trim(), confirmar);
    if (txt === 'Confirmar') await confirmar.click().catch(() => {});
  }
}

async function abrirDemonstrativo(page) {
  await page.evaluate(() => {
    const paths = [...document.querySelectorAll('path')];
    for (const p of paths) {
      if ((p.getAttribute('d') || '').startsWith('M224,128')) {
        (p.closest('button') || p.closest('a') || p.closest('[role="button"]'))?.click();
        break;
      }
    }
  });
  await sleep(1000);
  await page.evaluate(() => {
    const link = [...document.querySelectorAll('a')].find(
      (a) => a.getAttribute('href') === '/medical-production' || a.textContent.includes('Produção | Demonstrativo')
    );
    link?.click();
  });
  await sleep(1500);
  await page.waitForSelector('#productionMonth', { timeout: 20000 });
}

async function buscarMes(page, mesTexto) {
  const [mm, yyyy] = mesTexto.split('/');
  const input = await page.$('#productionMonth');
  await input.click({ clickCount: 3 });
  await input.type(`${mm}/${yyyy}`, { delay: 30 });
  await page.keyboard.press('Tab');
  await sleep(500);
  await page.evaluate(() => {
    const paths = [...document.querySelectorAll('path')];
    for (const p of paths) {
      if ((p.getAttribute('d') || '').startsWith('M229.66,218.34')) {
        (p.closest('button') || p.closest('a') || p.closest('[role="button"]'))?.click();
        break;
      }
    }
  });
  await sleep(3000);
}

(async () => {
  const pastaTeste = path.join(__dirname, '..', 'downloads', 'teste');
  fs.mkdirSync(pastaTeste, { recursive: true });

  const browser = await puppeteer.launch({
    headless: HEADLESS ? 'new' : false,
    executablePath: resolverChrome(),
    args: ['--disable-blink-features=AutomationControlled', '--disable-popup-blocking'],
    defaultViewport: { width: 1920, height: 1080 },
  });
  const page = (await browser.pages())[0];
  const captured = installCapture(page);

  try {
    await login(page);
    await abrirDemonstrativo(page);

    const mes = process.env.HAPVIDA_MES_TESTE || '01/2026';
    await buscarMes(page, mes);

    captured.length = 0;

    // Clicar Demonstrativo linha 0
    await page.evaluate(() => {
      const paths = [...document.querySelectorAll('path')];
      const clicaveis = [];
      for (const p of paths) {
        if ((p.getAttribute('d') || '').startsWith('M216,64H56')) {
          const c = p.closest('button') || p.closest('a') || p.closest('[role="button"]') || p.closest('svg')?.parentElement;
          if (c) clicaveis.push(c);
        }
      }
      clicaveis[0]?.click();
    });
    await sleep(2000);

    const beforeXml = captured.length;
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button, a')].find((b) => b.textContent.includes('Gerar XML'));
      btn?.click();
    });
    await sleep(8000);

    const afterGerar = captured.slice(beforeXml);

    // Notificacoes + download
    await page.click('[aria-label="Abrir menu de notificações"]').catch(() => {});
    await sleep(1500);
    await page.evaluate(() => {
      const els = [...document.querySelectorAll('a, span, button, div')].filter((s) => {
        const t = (s.textContent || '').trim();
        return /download/i.test(t) && t.length < 40;
      });
      const alvo = els.find((el) => !els.some((o) => o !== el && el.contains(o)));
      (alvo?.closest('a, button') || alvo)?.click();
    });
    await sleep(5000);

    const out = path.join(__dirname, '..', 'debug', `probe_rede_${Date.now()}.json`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(
      out,
      JSON.stringify(
        {
          portal: URL_PORTAL,
          mes,
          afterGerarXml: afterGerar,
          allCaptured: captured,
        },
        null,
        2
      )
    );
    console.log(`Probe salvo: ${out}`);
    console.log(`Respostas apos Gerar XML: ${afterGerar.length}`);
    for (const r of afterGerar) {
      console.log(`  ${r.status} ${r.contentType} ${r.url.slice(0, 120)}`);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
