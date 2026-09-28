/**
 * Probe somente leitura — Autorizador TISS IAMSPE
 * Nao emite, nao envia, nao altera dados no portal.
 */
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const LOGIN_URL =
  process.env.IAMSPE_AUTORIZADOR_URL ||
  'https://autorizador.iamspe.sp.gov.br/tiss/Forms/Default2.aspx';
const LOGIN_FALLBACK = 'https://autorizador.iamspe.sp.gov.br/TISS/Seguro/Login.aspx';
const USUARIO = process.env.IAMSPE_PROBE_USUARIO || '';
const SENHA = process.env.IAMSPE_PROBE_SENHA || '';

const ROOT = path.join(__dirname, '..');
const DEBUG = path.join(ROOT, 'debug', 'probe-autorizador');
const DOWNLOADS = path.join(ROOT, 'downloads', 'probe-autorizador');

const KEYWORDS = [
  'demonstrativo',
  'pagamento',
  'analise',
  'análise',
  'conta',
  'faturamento',
  'xml',
  'pdf',
  'csv',
  'download',
  'relatorio',
  'relatório',
];

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function log(msg) {
  console.log(`[probe] ${msg}`);
}

function extFromBuffer(buf, ct) {
  const head = buf.slice(0, 200).toString('utf8');
  if (buf.slice(0, 5).toString() === '%PDF-') return 'pdf';
  if (head.includes('<?xml') || head.includes('<mensagemTISS')) return 'xml';
  if (head.includes(',') && head.split('\n').length > 1) return 'csv';
  if ((ct || '').includes('pdf')) return 'pdf';
  if ((ct || '').includes('xml')) return 'xml';
  if ((ct || '').includes('csv')) return 'csv';
  return 'bin';
}

function resolverChrome() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean);
  for (const c of candidatos) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function isIamspeHost(href) {
  try {
    return new URL(href).hostname.endsWith('iamspe.sp.gov.br');
  } catch {
    return false;
  }
}

async function main() {
  if (!USUARIO || !SENHA) {
    throw new Error('Defina IAMSPE_PROBE_USUARIO e IAMSPE_PROBE_SENHA');
  }

  ensureDir(DEBUG);
  ensureDir(DOWNLOADS);

  const browser = await puppeteer.launch({
    headless: true,
    executablePath: resolverChrome(),
    ignoreHTTPSErrors: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=pt-BR', '--disable-gpu'],
  });

  const page = await browser.newPage();
  const report = {
    loginUrl: LOGIN_URL,
    finalUrl: '',
    menus: [],
    sections: [],
    downloads: [],
    notes: [],
  };

  const capturedResponses = [];
  page.on('response', async (res) => {
    try {
      const url = res.url();
      if (!url.includes('iamspe.sp.gov.br')) return;
      const ct = res.headers()['content-type'] || '';
      if (
        ct.includes('pdf') ||
        ct.includes('xml') ||
        ct.includes('csv') ||
        ct.includes('octet-stream') ||
        /download|demonstrativo|faturamento|relatorio|export/i.test(url)
      ) {
        capturedResponses.push({
          url: url.slice(0, 300),
          status: res.status(),
          contentType: ct,
        });
      }
    } catch {
      /* ignore */
    }
  });

  log(`Abrindo ${LOGIN_URL}`);
  try {
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
  } catch {
    log(`Timeout em Default2 — tentando ${LOGIN_FALLBACK}`);
    await page.goto(LOGIN_FALLBACK, { waitUntil: 'domcontentloaded', timeout: 90000 });
  }
  await sleep(2000);

  fs.writeFileSync(path.join(DEBUG, '01-inicial.html'), await page.content());

  // Login — campos comuns ASP.NET / TISS
  const userSel =
    'input[name*="usuario" i], input[id*="usuario" i], input[name*="User" i], input[type="text"]';
  const passSel = 'input[name*="senha" i], input[id*="senha" i], input[type="password"]';

  await page.waitForSelector(userSel, { timeout: 15000 });
  const userInput = await page.$(userSel);
  const passInput = await page.$(passSel);
  if (!userInput || !passInput) throw new Error('Campos de login nao encontrados');

  await userInput.click({ clickCount: 3 });
  await userInput.type(USUARIO, { delay: 30 });
  await passInput.type(SENHA, { delay: 30 });

  const submit =
    (await page.$('input[type="submit"]')) ||
    (await page.$('button[type="submit"]')) ||
    (await page.$('input[value*="Entrar" i]')) ||
    (await page.$('a[id*="Login" i]'));

  if (submit) {
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}),
      submit.click(),
    ]);
  } else {
    await passInput.press('Enter');
    await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  }

  await sleep(3000);
  report.finalUrl = page.url();
  fs.writeFileSync(path.join(DEBUG, '02-pos-login.html'), await page.content());
  fs.writeFileSync(path.join(DEBUG, '02-pos-login.png'), await page.screenshot({ fullPage: true }));

  const bodyText = await page.evaluate(() => document.body.innerText || '');
  if (/senha inv[aá]lida|usu[aá]rio inv[aá]lida|autentica/i.test(bodyText) && report.finalUrl.includes('Login')) {
    report.notes.push('Possivel falha de login — ainda na tela de autenticacao.');
  } else {
    report.notes.push('Login aparentemente OK.');
  }

  // Coletar links e textos do menu
  const links = await page.evaluate((keywords) => {
    const out = [];
    const els = document.querySelectorAll('a, span, li, td, button, input[type="button"], input[type="submit"]');
    for (const el of els) {
      const text = (el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 120) continue;
      const lower = text.toLowerCase();
      if (keywords.some((k) => lower.includes(k))) {
        out.push({
          tag: el.tagName,
          text,
          href: el.href || el.getAttribute('href') || '',
          id: el.id || '',
        });
      }
    }
    return out;
  }, KEYWORDS);

  report.menus = links;

  // Navegar em links relevantes (somente GET / visualizacao)
  const visitTargets = links.filter((l) => {
    const t = l.text.toLowerCase();
    return (
      t.includes('demonstrativo') ||
      t.includes('faturamento') ||
      (t.includes('pagamento') && t.includes('demonstr')) ||
      (t.includes('analise') || t.includes('análise'))
    );
  });

  const visited = new Set();
  for (const target of visitTargets.slice(0, 12)) {
    const key = target.text;
    if (visited.has(key)) continue;
    visited.add(key);

    log(`Explorando: ${target.text}`);
    try {
      if (target.href && target.href.startsWith('http')) {
        await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 45000 });
      } else {
        const clicked = await page.evaluate((txt) => {
          const els = [...document.querySelectorAll('a, span, li, button')];
          const el = els.find((e) => (e.textContent || '').replace(/\s+/g, ' ').trim() === txt);
          if (el) {
            el.click();
            return true;
          }
          return false;
        }, target.text);
        if (!clicked) continue;
        await sleep(2500);
      }

      const slug = target.text.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
      const htmlPath = path.join(DEBUG, `sec-${slug}.html`);
      fs.writeFileSync(htmlPath, await page.content());
      fs.writeFileSync(path.join(DEBUG, `sec-${slug}.png`), await page.screenshot({ fullPage: true }));

      const sectionInfo = await page.evaluate(() => {
        const text = document.body.innerText || '';
        const downloadLinks = [...document.querySelectorAll('a[href*="download" i], a[href*=".xml" i], a[href*=".pdf" i], a[href*=".csv" i], input[value*="Download" i], input[value*="Baixar" i]')].map(
          (a) => ({
            text: (a.textContent || a.value || '').trim(),
            href: a.href || a.getAttribute('href') || '',
          })
        );
        return {
          url: location.href,
          title: document.title,
          hasDemonstrativoPagamento: /demonstrativo.*pagamento|pagamento.*demonstrativo/i.test(text),
          hasDemonstrativoAnalise: /demonstrativo.*an[aá]lise|an[aá]lise.*conta/i.test(text),
          hasFaturamento: /faturamento/i.test(text),
          mentionsXml: /\bxml\b/i.test(text),
          mentionsPdf: /\bpdf\b/i.test(text),
          mentionsCsv: /\bcsv\b/i.test(text),
          downloadLinks: downloadLinks.slice(0, 20),
          sampleText: text.slice(0, 2000),
        };
      });

      report.sections.push({ menu: target.text, ...sectionInfo });

      // Baixar apenas links diretos existentes (nao clicar Emitir/Gerar/Enviar)
      for (const dl of sectionInfo.downloadLinks) {
        const dlText = (dl.text || '').toLowerCase();
        if (/emitir|gerar|enviar|salvar|incluir|novo/i.test(dlText)) continue;
        if (!dl.href) continue;

        if (!dl.href || !isIamspeHost(dl.href)) continue;

        try {
          const cookies = await page.cookies();
          const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
          const res = await fetch(dl.href, { headers: { Cookie: cookieHeader } });
          if (!res.ok) continue;
          const buf = Buffer.from(await res.arrayBuffer());
          const ct = res.headers.get('content-type') || '';
          const ext = extFromBuffer(buf, ct);
          const fname = `${slug}_${report.downloads.length + 1}.${ext}`;
          fs.writeFileSync(path.join(DOWNLOADS, fname), buf);
          report.downloads.push({ file: fname, contentType: ct, bytes: buf.length, source: dl.href.slice(0, 200) });
        } catch {
          /* ignore download errors */
        }
      }
    } catch (e) {
      report.notes.push(`Erro ao explorar "${target.text}": ${e.message}`);
    }
  }

  report.capturedResponses = capturedResponses;

  fs.writeFileSync(path.join(DEBUG, 'report.json'), JSON.stringify(report, null, 2));
  log(`Relatorio: ${path.join(DEBUG, 'report.json')}`);

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
