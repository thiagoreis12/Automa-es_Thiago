import { BrowserManager } from '@browser/BrowserManager.js';
import { getCompanyById } from '@config/companies.js';
import { DEMONSTRATIVOS } from '@config/index.js';
import { LoginService } from '@services/LoginService.js';

async function main() {
  const company = getCompanyById('30011388');
  const browserManager = BrowserManager.getInstance();
  const { context, page } = await browserManager.newSession();

  try {
    await new LoginService(page).login(company);

    const dataHrefPath = DEMONSTRATIVOS.CONTA_MEDICA.dataHref.split('?')[0];
    await page.evaluate((path) => {
      const link = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-href]')).find((el) =>
        el.dataset.href?.includes(path)
      );
      link?.click();
    }, dataHrefPath);

    await page.waitForFunction(
      () => document.querySelectorAll('a.mes-ano-ref').length > 0,
      undefined,
      { timeout: 120000 }
    );

    const meses = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLAnchorElement>('a.mes-ano-ref'))
        .map((el) => el.textContent?.trim() ?? '')
        .filter(Boolean)
    );

    console.log('\nMeses disponiveis (Conta Medica):');
    if (meses.length === 0) console.log('  (nenhum mes encontrado na pagina)');
    for (const mes of meses) console.log(`  - ${mes}`);
    console.log(`\nTotal: ${meses.length} mes(es)`);
    console.log(`Junho/2026 disponivel: ${meses.some((m) => m.includes('06/2026')) ? 'SIM' : 'NAO'}`);
  } finally {
    await browserManager.closeContext(context);
    await browserManager.closeAll();
  }
}

main().catch((error) => {
  console.error((error as Error).message);
  process.exit(1);
});
