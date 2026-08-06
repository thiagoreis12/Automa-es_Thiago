import * as fs from 'fs';
import * as path from 'path';
import { browserManager } from '@browser/BrowserManager.js';
import { config } from '@config/index.js';
import { getCompanyById, loadCompanies } from '@config/companies.js';
import { getMonthlyCompetencias } from '@config/dates.js';
import { LoginPage } from '@pages/LoginPage.js';
import { DemonstrativoPagamentoPage } from '@pages/DemonstrativoPagamentoPage.js';
import { logger } from '@utils/logger.js';

loadCompanies();
const company = getCompanyById('santa-casa')!;

const competencias = getMonthlyCompetencias();
const downloadDir = path.join(config.paths.downloads, 'Pagamento', 'Santa Casa Ourinhos');

const comXml: string[] = [];
const semXml: string[] = [];

try {
  const page = await browserManager.init();
  await page.goto(config.urls.login, { waitUntil: 'domcontentloaded' });

  const loginPage = new LoginPage(page);
  if (!(await loginPage.performLogin(company.login, company.password))) {
    throw new Error('Falha no login');
  }

  const demoPage = new DemonstrativoPagamentoPage(page);
  await demoPage.navigateFromHome();

  for (const comp of competencias) {
    await demoPage.selectCompetencia(comp);
    await demoPage.pesquisar();
    const tem = await demoPage.hasXmlResult();
    if (tem) comXml.push(comp.label);
    else semXml.push(comp.label);
    logger.info(`${comp.label}: ${tem ? 'COM demonstrativo' : 'SEM demonstrativo'}`);
  }

  const locais = fs.existsSync(downloadDir)
    ? fs.readdirSync(downloadDir).filter((f) => f.endsWith('.xml')).sort()
    : [];

  console.log('\n=== CONFERENCIA PORTAL VIVEST ===');
  console.log(`Periodo: ${competencias[0]?.label} a ${competencias.at(-1)?.label}`);
  console.log(`Com XML no portal: ${comXml.length}`);
  console.log(`  ${comXml.join(', ')}`);
  console.log(`Sem XML no portal: ${semXml.length}`);
  if (semXml.length) console.log(`  ${semXml.join(', ')}`);
  console.log(`\nArquivos locais: ${locais.length}`);
  locais.forEach((f) => console.log(`  ${f}`));

  const esperados = comXml.map((m) => `pagamento_${m.replace('/', '-')}.xml`);
  const faltando = esperados.filter((f) => !locais.includes(f));
  const extras = locais.filter((f) => !esperados.includes(f));

  if (faltando.length) console.log(`\nFaltando localmente: ${faltando.join(', ')}`);
  if (extras.length) console.log(`\nExtras localmente: ${extras.join(', ')}`);
  if (!faltando.length && !extras.length && semXml.length === 0) {
    console.log('\nOK: Portal e pasta local batem — 19 meses com demonstrativo.');
  } else if (!faltando.length && !extras.length) {
    console.log('\nOK: Pasta local bate com o que o portal tem disponivel.');
  }
} finally {
  await browserManager.close();
}
