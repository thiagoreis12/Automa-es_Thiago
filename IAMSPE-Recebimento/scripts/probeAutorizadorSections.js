/** Navega secoes read-only do Autorizador TISS IAMSPE */
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const USUARIO = (process.env.IAMSPE_PROBE_USUARIO || '').trim();
const SENHA = (process.env.IAMSPE_PROBE_SENHA || '').trim();

function requireCredentials() {
  if (!USUARIO || !SENHA) {
    console.error(
      'Credenciais IAMSPE nao configuradas. Defina IAMSPE_PROBE_USUARIO e IAMSPE_PROBE_SENHA no ambiente.'
    );
    process.exit(1);
  }
}

async function requireSelector(page, selector, label) {
  const el = await page.$(selector);
  if (!el) {
    throw new Error(`Elemento de login nao encontrado (${label}): ${selector}`);
  }
  return el;
}
const DEBUG = path.join(__dirname, '..', 'debug', 'probe-autorizador');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function resolverChrome() {
  for (const c of [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean)) {
    if (fs.existsSync(c)) return c;
  }
}

async function login(page) {
  await page.goto('https://autorizador.iamspe.sp.gov.br/TISS/Seguro/Login.aspx', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await sleep(1500);
  const user = await requireSelector(page, 'input[type="text"]', 'usuario');
  const pass = await requireSelector(page, 'input[type="password"]', 'senha');
  await user.type(USUARIO, { delay: 20 });
  await pass.type(SENHA, { delay: 20 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {}),
    page.click('input[type="submit"], button[type="submit"]').catch(() => pass.press('Enter')),
  ]);
  await sleep(2000);
}

async function postBack(page, arg) {
  await page.evaluate((eventArgument) => {
    const form = document.getElementById('form1');
    document.getElementById('__EVENTTARGET').value = 'UCDefault1$Menu1';
    document.getElementById('__EVENTARGUMENT').value = eventArgument;
    form.submit();
  }, arg);
  await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await sleep(3000);
}

async function analisar(page, nome) {
  const html = await page.content();
  const text = await page.evaluate(() => document.body.innerText || '');
  fs.writeFileSync(path.join(DEBUG, `${nome}.html`), html);
  fs.writeFileSync(path.join(DEBUG, `${nome}.png`), await page.screenshot({ fullPage: true }));

  const inputs = await page.evaluate(() =>
    [...document.querySelectorAll('input, select, button, a')].slice(0, 80).map((el) => ({
      tag: el.tagName,
      type: el.type || '',
      text: (el.textContent || el.value || '').trim().slice(0, 80),
      href: el.href || '',
    }))
  );

  return {
    url: page.url(),
    hasDemonstrativoPagamento: /demonstrativo.*pagamento|pagamento.*demonstrativo/i.test(text),
    hasDemonstrativoAnalise: /demonstrativo.*an[aá]lise|an[aá]lise.*conta/i.test(text),
    hasFaturamento: /faturamento|grd|guia de resumo/i.test(text),
    mentionsXml: /\bxml\b|\.xml|tiss/i.test(text + html),
    mentionsPdf: /\bpdf\b|\.pdf/i.test(text + html),
    mentionsCsv: /\bcsv\b|\.csv/i.test(text + html),
    sampleText: text.slice(0, 2500),
    controls: inputs.filter((i) => i.text),
  };
}

async function main() {
  requireCredentials();
  fs.mkdirSync(DEBUG, { recursive: true });
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: resolverChrome(),
    ignoreHTTPSErrors: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  await login(page);

  const report = { sections: [] };

  await postBack(page, 'Outros\\-12');
  report.sections.push({ name: 'Extrato de Glosas', ...(await analisar(page, 'extrato-glosas')) });

  await page.goto('https://autorizador.iamspe.sp.gov.br/tiss/Forms/Default2.aspx', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await sleep(2000);

  await postBack(page, 'Outros\\Adm\\95');
  report.sections.push({ name: 'Faturamento (GRD)', ...(await analisar(page, 'faturamento-grd')) });

  await page.goto('https://autorizador.iamspe.sp.gov.br/tiss/Forms/Default2.aspx', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await sleep(2000);

  await postBack(page, 'Outros\\Adm\\71');
  report.sections.push({ name: 'Fechamento', ...(await analisar(page, 'fechamento')) });

  fs.writeFileSync(path.join(DEBUG, 'sections-detail.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
