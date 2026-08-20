import 'dotenv/config';
import { chromium } from 'playwright';
import { loadOperadoras } from '../config/companies.js';

async function main() {
  const { usuario, senha } = loadOperadoras()[0];
  const browser = await chromium.launch({ headless: false, channel: 'chrome', args: ['--start-maximized'] });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();

  await page.goto('https://1741prd-plano.cloudmv.com.br/mvautorizadorguias/', { waitUntil: 'domcontentloaded' });

  await page.locator('#usuario').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('#usuario').click();
  await page.locator('#usuario').pressSequentially(usuario, { delay: 100 });
  await page.locator('#usuario').press('Tab');
  await page.waitForTimeout(500);

  await page.locator('#senha').click();
  await page.locator('#senha').pressSequentially(senha, { delay: 80 });
  await page.waitForTimeout(500);

  console.log('Clicando em Entrar...');
  await page.locator('#botao-login').click().catch(() => {});

  // O backend "calcula" antes de responder — se a conexao for recusada, so recarrega a MESMA pagina e espera de novo.
  for (let tentativa = 1; tentativa <= 8; tentativa++) {
    await page.waitForTimeout(4000);
    const url = page.url();
    const isErro = url.startsWith('chrome-error://');
    console.log(`Tentativa ${tentativa}: url=${url} erro=${isErro}`);
    if (!isErro) break;
    console.log('Conexao recusada — recarregando a mesma pagina...');
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => console.log('reload falhou:', e.message));
  }

  console.log('Estado final url=', page.url());
  console.log('Janela aberta por 10 minutos para voce olhar.');

  await page.waitForTimeout(10 * 60 * 1000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
