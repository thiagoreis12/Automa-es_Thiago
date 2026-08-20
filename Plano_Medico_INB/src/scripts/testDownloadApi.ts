import fs from 'fs';
import path from 'path';
import { browserManager } from '../browser/BrowserManager.js';
import { config } from '../config/index.js';
import { LoginPage } from '../pages/LoginPage.js';
import { DemonstrativosPage, baixarViaApi, tentarVariantesXml } from '../services/DemonstrativosService.js';
import { logger } from '../utils/logger.js';

async function main() {
  const page = await browserManager.init();
  const context = browserManager.getContext()!;

  await new LoginPage(page).login();
  const demo = new DemonstrativosPage(page);
  await demo.irParaPagamento();

  const rows = await demo.listarDemonstrativos();
  if (rows.length === 0) {
    logger.error('Nenhuma linha encontrada');
    process.exit(1);
  }

  const testDir = path.join(config.paths.downloads, 'teste');
  fs.mkdirSync(testDir, { recursive: true });

  const row = rows[0];
  logger.info(`Testando download: competencia=${row.competencia} href=${row.downloadHref.slice(0, 80)}...`);

  const xml = await tentarVariantesXml(context, row.downloadHref, testDir, 'teste_api');
  if (xml) logger.info(`XML: ${xml}`);
  else logger.info('Nenhuma variante XML disponivel');

  const pdf = await baixarViaApi(context, row.downloadHref, testDir, 'teste_api');
  logger.info(`Arquivo: ${pdf}`);

  await browserManager.close();
}

main().catch(async (e) => {
  logger.error(String(e));
  await browserManager.close();
  process.exit(1);
});
