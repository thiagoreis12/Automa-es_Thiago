import 'dotenv/config';
import { chromium } from 'playwright';
import { loadOperadoras } from '../config/companies.js';

async function testar(useSystemChrome: boolean) {
  const { usuario, senha } = loadOperadoras()[0];
  const label = useSystemChrome ? 'CHROME DO SISTEMA' : 'CHROMIUM PLAYWRIGHT';
  console.log(`\n=== ${label} ===`);
  const browser = await chromium.launch({
    headless: true,
    channel: useSystemChrome ? 'chrome' : undefined,
  });
  const page = await browser.newPage();
  try {
    await page.goto('https://1741prd-plano.cloudmv.com.br/mvautorizadorguias/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    console.log(`${label}: GET inicial OK, url=${page.url()}`);

    const resp = await page.evaluate(async () => {
      const r = await fetch('/mvautorizadorguias/app/login/autentica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `estrutura-login-novo=true&sistema=SOUL&usuario=${encodeURIComponent(usuario)}&senha=${encodeURIComponent(senha)}`,
      });
      return { status: r.status, url: r.url, redirected: r.redirected };
    });
    console.log(`${label}: fetch() POST resultado:`, JSON.stringify(resp));

    await page.goto('https://1741prd-plano.cloudmv.com.br/mvautorizadorguias/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.fill('#usuario', usuario);
    await page.fill('#senha', senha);
    await Promise.all([
      page.waitForNavigation({ timeout: 20000 }).catch((e) => console.log(`${label}: nav apos submit ->`, e.message)),
      page.click('#botao-login'),
    ]);
    console.log(`${label}: apos submit via UI, url=${page.url()}`);
  } catch (e) {
    console.log(`${label}: ERRO ->`, e instanceof Error ? e.message : e);
  } finally {
    await browser.close();
  }
}

async function main() {
  await testar(false); // chromium do playwright
  await testar(true); // chrome instalado do sistema
}

main();
