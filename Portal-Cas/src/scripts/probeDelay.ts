import 'dotenv/config';
import { chromium } from 'playwright';
import { loadOperadoras } from '../config/companies.js';

async function main() {
  const { usuario, senha } = loadOperadoras()[0];
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const page = await browser.newPage();

  await page.goto('https://1741prd-plano.cloudmv.com.br/mvautorizadorguias/', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  console.log('GET inicial OK. Esperando 20s antes do POST (testando teoria de rate-limit por timing)...');
  await page.waitForTimeout(20000);

  try {
    const resp = await page.evaluate(async () => {
      const r = await fetch('/mvautorizadorguias/app/login/autentica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `estrutura-login-novo=true&sistema=SOUL&usuario=${encodeURIComponent(usuario)}&senha=${encodeURIComponent(senha)}`,
      });
      const text = await r.text();
      return { status: r.status, url: r.url, redirected: r.redirected, bodyStart: text.slice(0, 300) };
    });
    console.log('POST resultado apos espera:', JSON.stringify(resp, null, 2));
  } catch (e) {
    console.log('POST ainda falhou apos espera:', e instanceof Error ? e.message : e);
  }

  await browser.close();
}

main();
