import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';
import { config } from '../config/index.js';
import { loadCredenciais } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';
import { DemonstrativosPage } from '../pages/DemonstrativosPage.js';
import { logger, logHeader } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

async function main(): Promise<void> {
  logHeader('Probe: Cabesp datepicker + limite de data');

  const credenciais = loadCredenciais();
  const page = await browserManager.init();

  try {
    await page.goto(config.loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(1500);
    logger.info(`URL apos goto(loginUrl): ${page.url()}`);
    await browserManager.screenshot('probe-pagina-inicial');

    if (!(await page.locator('#Usuario').isVisible().catch(() => false))) {
      const links = await page.locator('a').evaluateAll((els) =>
        els
          .filter((e) => /credenciad/i.test(e.textContent || ''))
          .map((e) => ({ text: e.textContent?.trim(), href: (e as HTMLAnchorElement).href }))
      );
      logger.info(`Links contendo "credenciad": ${JSON.stringify(links)}`);

      const credLink = page.locator('a').filter({ hasText: /credenciad/i }).first();
      if (await credLink.isVisible().catch(() => false)) {
        logger.info('Clicando no link/botao "Credenciados" da home...');
        await Promise.all([
          page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {}),
          credLink.click(),
        ]);
        await sleep(1500);
        logger.info(`URL apos clicar Credenciados: ${page.url()}`);
        await browserManager.screenshot('probe-apos-clicar-credenciados');
      }
    }

    const loginPage = new LoginPage(page);
    const ok = await loginPage.performLogin(credenciais.usuario, credenciais.senha);
    logger.info(`Login: ${ok ? 'OK' : 'FALHOU'}`);
    if (!ok) {
      await browserManager.screenshot('probe-login-falhou');
      return;
    }
    await loginPage.abrirAreaCredenciados();
    await browserManager.screenshot('probe-pos-login');

    const demoPage = new DemonstrativosPage(page);
    await demoPage.navigateToDemonstrativos();
    await browserManager.screenshot('probe-tela-demonstrativos');

    // 1) Dump do HTML do datepicker (para conferir classes reais de prev/next/switch/day)
    await page.locator('#DataInicial').click();
    await sleep(600);
    const pickerHtml = await page
      .locator('.datepicker-days, .bootstrap-datetimepicker-widget, .ui-datepicker-div, .datepicker.dropdown-menu')
      .first()
      .evaluate((el) => el.outerHTML)
      .catch(() => '(nao encontrado)');
    logger.info('--- HTML do datepicker (#DataInicial) ---');
    logger.info(pickerHtml.slice(0, 4000));
    await browserManager.screenshot('probe-datepicker-aberto');
    await page.keyboard.press('Escape').catch(() => {});

    // 2) Valor minimo permitido pelo front-end (atributo data-val-datanaoanterior-datalimite)
    const limites = await page.evaluate(() => {
      const el = document.querySelector('#DataInicial') as HTMLInputElement | null;
      return {
        valorAtual: el?.value,
        limiteMinimo: el?.getAttribute('data-val-datanaoanterior-datalimite'),
        msgMinimo: el?.getAttribute('data-val-datanaoanterior'),
      };
    });
    logger.info(`Limite minimo (front-end): ${JSON.stringify(limites)}`);

    // 3) Tenta INJETAR uma data bem anterior direto no input, sem passar pelo calendario,
    //    e dispara os eventos que o form costuma escutar (input/change/blur).
    const dataTeste = '01/01/2026 00:00:00';
    await page.evaluate((valor) => {
      const el = document.querySelector('#DataInicial') as HTMLInputElement | null;
      if (!el) return;
      el.value = valor;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    }, dataTeste);
    await sleep(500);

    const valorAposInjecao = await page.locator('#DataInicial').inputValue();
    logger.info(`Valor apos injecao direta: "${valorAposInjecao}" (tentei setar "${dataTeste}")`);

    // Seleciona um tipo e pesquisa para ver se o servidor aceita ou barra a data.
    await page.locator('#Tipo').selectOption('DAnContaMedica').catch(() => {});
    await sleep(300);
    await page.locator('#botao-pesquisar').click().catch(() => {});
    await sleep(3000);
    await browserManager.screenshot('probe-apos-pesquisar-data-injetada');

    const erroValidacao = await page
      .locator('#DataInicial-error, .field-validation-error, .validation-summary-errors')
      .first()
      .textContent()
      .catch(() => null);
    logger.info(`Mensagem de validacao apos pesquisar com data injetada: ${erroValidacao || '(nenhuma)'}`);

    const linhas = await page.locator('table tbody tr').count().catch(() => 0);
    logger.info(`Linhas de resultado retornadas: ${linhas}`);

    logger.info('--- FIM DO PROBE — confira as screenshots em screenshots/ e o log acima ---');
  } finally {
    await browserManager.close();
  }
}

main().catch((err) => {
  logger.error(String(err));
  process.exit(1);
});
