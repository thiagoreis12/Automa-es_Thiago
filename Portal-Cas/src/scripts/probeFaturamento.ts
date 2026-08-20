import 'dotenv/config';
import { chromium } from 'playwright';
import * as fs from 'fs';
import { loadOperadoras } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';

async function main() {
  const [op] = loadOperadoras();
  const browser = await chromium.launch({ headless: false, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('dialog', async (d) => { console.log('DIALOG:', d.message()); await d.accept(); });

  const loginPage = new LoginPage(page);
  let ok = false;
  for (let tentativa = 1; tentativa <= 4; tentativa++) {
    console.log(`Tentativa de login ${tentativa}/4...`);
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded' });
    ok = await loginPage.performLogin(op.usuario, op.senha, op.unidades[0]);
    console.log('LOGIN OK?', ok, 'URL apos login:', page.url());
    if (ok && !page.url().startsWith('chrome-error://')) break;
    console.log('Falhou/conexao recusada — aguardando 8s antes de tentar de novo...');
    await page.waitForTimeout(8000);
  }
  fs.writeFileSync('logs/probe_pos_login.html', await page.content());
  await page.screenshot({ path: 'logs/probe_pos_login.png', fullPage: true });

  // Procura o icone fa-archive e seu ancestral clicavel
  const archiveInfo = await page.evaluate(() => {
    const icon = document.querySelector('i.fa-archive');
    if (!icon) return null;
    let el: HTMLElement | null = icon as HTMLElement;
    const chain: string[] = [];
    for (let i = 0; i < 5 && el; i++) {
      chain.push(el.outerHTML.slice(0, 300));
      el = el.parentElement;
    }
    return chain;
  });
  console.log('ARCHIVE ICON CHAIN:', JSON.stringify(archiveInfo, null, 2));

  fs.writeFileSync('logs/probe_archive_chain.json', JSON.stringify(archiveInfo, null, 2));

  console.log('Navegador aberto — inspecione manualmente. Aguardando 5min antes de fechar...');
  await page.waitForTimeout(5 * 60 * 1000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
