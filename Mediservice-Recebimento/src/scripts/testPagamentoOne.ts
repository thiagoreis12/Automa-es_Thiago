/**
 * Teste rapido: baixa pagamento de um unico mes via API base64.
 * Uso: npx tsx src/scripts/testPagamentoOne.ts 12/2025
 */
import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { DemonstrativoService } from '../services/DemonstrativoService.js';
import * as path from 'path';

const PERIODO = process.argv[2] || '12/2025';
const SESSION = path.join(process.cwd(), '.session.gastroimagem.json');

async function main() {
  const page = await browserManager.initialize({ storageStatePath: SESSION, headless: true });
  const dashboard = new DashboardPage(page);
  dashboard.startTokenCapture();

  await dashboard.navigateToDemonstrativoPagamento();
  await page.waitForTimeout(5000);

  const service = new DemonstrativoService(page);
  const result = await service.gerarDemonstrativoPagamentoXML(PERIODO, '', 'GastroImagem');

  console.log('RESULT:', JSON.stringify(result, null, 2));
  await browserManager.close();
  process.exit(result.success && result.filePath ? 0 : result.noFiles ? 2 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
