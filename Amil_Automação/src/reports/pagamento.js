const config = require('../../config/config');
const logger = require('../utils/logger');
const state = require('../core/state');
const frameUtils = require('../core/frameUtils');
const downloadUtils = require('../core/downloadUtils');
const dateUtils = require('../core/dateUtils');
const selectors = require('../selectors/pagamento.selectors');

const STATE_KEY = 'pagamento';

async function run(sisAmilPage) {
  logger.info('=== Demonstrativo de Pagamento - TISS 4 ===');

  const frame = await frameUtils.findFrameWithSelector(sisAmilPage, selectors.operadoraSelect);
  const baseUrl = frame.url();

  const operadoras = await frameUtils.readSelectOptions(frame, selectors.operadoraSelect);

  for (const operadora of operadoras) {
    if (!operadora.value) continue;
    logger.info(`[Pagamento] Operadora: ${operadora.text}`);
    await processOperadoraMeses(sisAmilPage, frame, baseUrl, operadora);
  }

  logger.success('[Pagamento] Concluído para todas as operadoras.');
}

async function processOperadoraMeses(sisAmilPage, frame, baseUrl, operadora) {
  await frameUtils.gotoWithRetry(frame, baseUrl);
  await frame.locator(selectors.operadoraSelect).selectOption(operadora.value);
  await sisAmilPage.waitForTimeout(1200);

  const meses = await frameUtils.readSelectOptions(frame, selectors.mesAnoRefSelect);

  for (const mes of meses) {
    if (!mes.value) continue;
    if (!dateUtils.isWithinConfiguredRange(mes.text, config.dateRange)) continue;

    logger.info(`[Pagamento] ${operadora.text} - ${mes.text}: verificando pagamentos...`);

    // Garante que operadora + mês seguem selecionados no estado atual do frame antes de ler as datas.
    const currentOperadora = await frame.locator(selectors.operadoraSelect).inputValue().catch(() => null);
    if (currentOperadora !== operadora.value) {
      await frame.locator(selectors.operadoraSelect).selectOption(operadora.value);
      await sisAmilPage.waitForTimeout(800);
    }
    await frame.locator(selectors.mesAnoRefSelect).selectOption(mes.value);
    await sisAmilPage.waitForTimeout(1200);

    const dateLinks = await frameUtils.extractLinksFromFrame(frame, selectors.dateLinkPattern);

    if (dateLinks.length === 0) {
      logger.info(`[Pagamento] ${operadora.text} - ${mes.text}: sem pagamentos disponíveis.`);
      continue;
    }

    const destDir = downloadUtils.operadoraDir(config.paths.pagamentoDir, operadora.text);

    for (const dateLink of dateLinks) {
      const id = new URL(dateLink.absoluteUrl).searchParams.get('np') || dateLink.text;

      if (state.isDownloaded(STATE_KEY, id)) {
        logger.info(`[Pagamento] Pagamento ${id} já baixado anteriormente, pulando.`);
        continue;
      }

      await downloadPagamento(sisAmilPage, frame, destDir, dateLink, id, operadora, mes);
    }

    await frameUtils.gotoWithRetry(frame, baseUrl);
    await frame.locator(selectors.operadoraSelect).selectOption(operadora.value);
    await sisAmilPage.waitForTimeout(1200);
  }
}

async function downloadPagamento(sisAmilPage, frame, destDir, dateLink, id, operadora, mes) {
  logger.info(`[Pagamento] ${operadora.text} - ${mes.text} - ${dateLink.text}: gerando PDF...`);
  await frameUtils.gotoWithRetry(frame, dateLink.absoluteUrl);

  try {
    // O ícone "Imprimir" aciona o diálogo nativo de impressão do Chrome (não controlável via
    // Playwright); em vez de clicar nele, geramos o PDF direto do conteúdo já carregado.
    await downloadUtils.savePageAsPdf(sisAmilPage, destDir, `pagamento-${id}.pdf`);
    state.markDownloaded(STATE_KEY, id);
  } catch (err) {
    logger.error(`[Pagamento] Falha ao baixar pagamento ${id}: ${err.message}`);
  }
}

module.exports = { run };
