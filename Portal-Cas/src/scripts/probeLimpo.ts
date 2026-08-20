import 'dotenv/config';
import { chromium } from 'playwright';
import { loadOperadoras } from '../config/companies.js';

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const { usuario, senha } = loadOperadoras()[0];
  console.log('Uma unica tentativa, ritmo humano, sem retries.');
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--incognito', '--disable-blink-features=AutomationControlled'],
  });
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    locale: 'pt-BR',
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  await page.goto('https://1741prd-plano.cloudmv.com.br/mvautorizadorguias/', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  console.log('Pagina de login carregada. Pausa de 3s (ritmo humano)...');
  await sleep(3000);

  await page.locator('#usuario').click();
  await page.locator('#usuario').pressSequentially(usuario, { delay: 180 });
  await sleep(1200);

  await page.locator('#senha').click();
  await page.locator('#senha').pressSequentially(senha, { delay: 150 });
  await sleep(1500);

  console.log('Clicando em Entrar...');
  await page.locator('#botao-login').click();

  console.log('Aguardando ate 45s pelo resultado, sem recarregar...');
  for (let i = 0; i < 15; i++) {
    await sleep(3000);
    const url = page.url();
    console.log(`  [+${(i + 1) * 3}s] url=${url}`);
    if (!url.startsWith('chrome-error://') && url !== 'https://1741prd-plano.cloudmv.com.br/mvautorizadorguias/') {
      console.log('SAIU DA TELA DE LOGIN — provavel sucesso ou pagina de erro do proprio app.');
      break;
    }
  }

  console.log('URL final:', page.url());
  if (!page.url().startsWith('chrome-error://')) {
    console.log('Salvando HTML final...');
    const fs = await import('fs');
    fs.writeFileSync('logs/probe_limpo_final.html', await page.content());
  }
  await browser.close();
}

main().catch((e) => {
  console.error('ERRO GERAL:', e instanceof Error ? e.message : e);
  process.exit(1);
});
