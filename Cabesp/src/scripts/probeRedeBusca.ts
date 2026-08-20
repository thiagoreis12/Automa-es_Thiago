import 'dotenv/config';
import { browserManager } from '../browser/BrowserManager.js';
import { config } from '../config/index.js';
import { loadCredenciais } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';
import { DemonstrativosPage } from '../pages/DemonstrativosPage.js';
import { logger, logHeader } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

/**
 * Descobre qual requisicao de rede o botao "Pesquisar" realmente dispara
 * (form POST classico vs AJAX/fetch), e depois repete essa MESMA requisicao
 * diretamente (via page.context().request, sem passar pela validacao do
 * formulario no browser) com uma DataInicial bem anterior ao limite de
 * 3 meses, pra confirmar se a trava e so client-side ou tambem server-side.
 */
async function main(): Promise<void> {
  logHeader('Probe: requisicao de rede por tras do Pesquisar (Cabesp)');

  const credenciais = loadCredenciais();
  const page = await browserManager.init();

  const requisicoes: { method: string; url: string; postData: string | null }[] = [];
  page.on('request', (req) => {
    if (req.method() !== 'GET' || /Demonstrativos/i.test(req.url())) {
      requisicoes.push({ method: req.method(), url: req.url(), postData: req.postData() });
    }
  });

  try {
    await page.goto(config.loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(1500);

    const loginPage = new LoginPage(page);
    const ok = await loginPage.performLogin(credenciais.usuario, credenciais.senha);
    if (!ok) {
      logger.error('Login falhou — abortando probe');
      return;
    }
    await loginPage.abrirAreaCredenciados();

    const demoPage = new DemonstrativosPage(page);
    await demoPage.navigateToDemonstrativos();

    requisicoes.length = 0; // limpa o que rolou ate aqui, so nos interessa o Pesquisar

    logger.info('Fazendo uma busca normal (dentro do periodo permitido) para capturar a requisicao real...');
    await page.locator('#Tipo').selectOption('DAnContaMedica');
    await page.locator('#botao-pesquisar').click();
    await sleep(3000);

    logger.info(`URL da pagina apos Pesquisar: ${page.url()}`);
    logger.info(`--- Requisicoes capturadas (${requisicoes.length}) ---`);
    for (const r of requisicoes) {
      logger.info(`${r.method} ${r.url}${r.postData ? `  BODY: ${r.postData}` : ''}`);
    }

    const postCapturado = requisicoes.find((r) => r.method === 'POST' && r.postData);
    if (!postCapturado || !postCapturado.postData) {
      logger.error('Nao capturei o POST real do Pesquisar — abortando teste de bypass');
      return;
    }

    // Pega um __RequestVerificationToken FRESCO da pagina atual (o token e por-form,
    // reusar o de uma requisicao anterior pode falhar em alguns setups ASP.NET).
    const tokenFresco = await page
      .locator('input[name="__RequestVerificationToken"]')
      .first()
      .getAttribute('value')
      .catch(() => null);
    logger.info(`Token anti-forgery fresco obtido da pagina: ${tokenFresco ? 'sim' : 'NAO — vou usar o capturado'}`);

    const testarComData = async (dataInicialAntiga: string) => {
      const params = new URLSearchParams(postCapturado.postData!);
      params.set('DataInicial', dataInicialAntiga);
      if (tokenFresco) params.set('__RequestVerificationToken', tokenFresco);

      logger.info(`POST direto com DataInicial=${dataInicialAntiga}...`);
      const postResp = await page.context().request.post(postCapturado.url, {
        form: Object.fromEntries(params),
        headers: { referer: page.url() },
      });
      const body = await postResp.text();

      const temErroValidacao = /não pode ser anterior/i.test(body);
      const linhasTabela = (body.match(/<tr[^>]*class="[^"]*"[^>]*>/gi) || []).length;
      const totalTr = (body.match(/<tr[^>]*>/gi) || []).length;
      const valorCampoRetornado = body.match(/id="DataInicial"[^>]*value="([^"]*)"/i)?.[1];

      logger.info(`Status: ${postResp.status()} | tamanho body: ${body.length}`);
      logger.info(`Contem mensagem "nao pode ser anterior": ${temErroValidacao}`);
      logger.info(`Total de <tr> no HTML: ${totalTr} | <tr class=...>: ${linhasTabela}`);
      logger.info(`Valor do campo DataInicial no HTML devolvido: "${valorCampoRetornado}"`);
    };

    logger.info('=== Controle: repetindo a MESMA data que sabemos ter resultado (19/05/2026), via POST cru ===');
    await testarComData('19/05/2026');

    logger.info('=== Teste real: data bem anterior (01/01/2020) ===');
    await testarComData('01/01/2020');

    logger.info('=== Teste intermediario: 1 mes antes do limite visivel (01/03/2026 a 31/03/2026) ===');
    {
      const params = new URLSearchParams(postCapturado.postData!);
      params.set('DataInicial', '01/03/2026');
      params.set('DataFinal', '31/03/2026');
      if (tokenFresco) params.set('__RequestVerificationToken', tokenFresco);
      const postResp = await page.context().request.post(postCapturado.url, {
        form: Object.fromEntries(params),
        headers: { referer: page.url() },
      });
      const body = await postResp.text();
      const totalTr = (body.match(/<tr[^>]*>/gi) || []).length;
      logger.info(`01/03-31/03/2026 -> status ${postResp.status()}, tr=${totalTr}, validacao=${/não pode ser anterior/i.test(body)}, campo=${body.match(/id="DataInicial"[^>]*value="([^"]*)"/i)?.[1]}`);
    }

    logger.info('=== Teste decisivo: janela LARGA que ainda INCLUI o periodo com dados conhecidos (01/03/2026 -> 19/08/2026) ===');
    {
      const params = new URLSearchParams(postCapturado.postData!);
      params.set('DataInicial', '01/03/2026');
      params.set('DataFinal', '19/08/2026');
      if (tokenFresco) params.set('__RequestVerificationToken', tokenFresco);
      const postResp = await page.context().request.post(postCapturado.url, {
        form: Object.fromEntries(params),
        headers: { referer: page.url() },
      });
      const body = await postResp.text();
      const totalTr = (body.match(/<tr[^>]*>/gi) || []).length;
      logger.info(`01/03-19/08/2026 -> status ${postResp.status()}, tr=${totalTr} (esperado >=3 se a query realmente rodou; se vier 0, a data antiga esta anulando a busca inteira)`);
    }

    logger.info('--- FIM DO PROBE ---');
  } finally {
    await browserManager.close();
  }
}

main().catch((err) => {
  logger.error(String(err));
  process.exit(1);
});
