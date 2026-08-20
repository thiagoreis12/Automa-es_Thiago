import 'dotenv/config';
import fs from 'fs';
import { browserManager } from '../browser/BrowserManager.js';
import { config } from '../config/index.js';
import { loadCredenciais } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';
import { DemonstrativosPage } from '../pages/DemonstrativosPage.js';
import { extrairLinksDownloadXml } from '../utils/parseDemonstrativosHtml.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  const cred = loadCredenciais();
  const page = await browserManager.init();

  try {
    await page.goto(config.loginUrl, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    const login = new LoginPage(page);
    await login.performLogin(cred.usuario, cred.senha);
    await login.abrirAreaCredenciados();

    const demo = new DemonstrativosPage(page);
    await demo.navigateToDemonstrativos();

    const token = await page.locator('input[name="__RequestVerificationToken"]').first().getAttribute('value');
    const url = `${config.prestadoresUrl}/RecursoDeGlosa/Demonstrativos`;
    const form = {
      DataInicial: '20/05/2026',
      DataFinal: '20/08/2026',
      Tipo: 'DAnContaMedica',
      NumeroProtocolo: '',
      NumeroGuiaPrestador: '',
      __RequestVerificationToken: token || '',
    };

    const resp = await page.context().request.post(url, { form, headers: { referer: url } });
    const html = await resp.text();
    fs.writeFileSync('probe-response.html', html, 'utf-8');

    const links = extrairLinksDownloadXml(html);
    logger.info(`POST status=${resp.status()} bytes=${html.length} links=${links.length}`);
    for (const l of links) logger.info(l);
  } finally {
    await browserManager.close();
  }
}

main().catch((err) => {
  logger.error(String(err));
  process.exit(1);
});
