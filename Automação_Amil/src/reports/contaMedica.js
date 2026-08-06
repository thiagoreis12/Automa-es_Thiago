const config = require('../../config/config');
const logger = require('../utils/logger');
const state = require('../core/state');
const frameUtils = require('../core/frameUtils');
const downloadUtils = require('../core/downloadUtils');
const dateUtils = require('../core/dateUtils');
const selectors = require('../selectors/contaMedica.selectors');

const STATE_KEY = 'contaMedica';

async function run(sisAmilPage, context) {
  logger.info('=== Demonstrativo Conta Médica - TISS 4 ===');

  const contentFrame = await frameUtils.findFrameWithSelector(sisAmilPage, selectors.operadoraPrincipalSelect);
  const baseUrl = contentFrame.url();

  const operadoras = await frameUtils.readSelectOptions(contentFrame, selectors.operadoraPrincipalSelect);

  for (const operadora of operadoras) {
    if (!operadora.value) continue;
    logger.info(`[Conta Médica] Operadora: ${operadora.text}`);

    await frameUtils.gotoWithRetry(contentFrame, baseUrl);
    if (operadora.value !== '1') {
      // "1 - AMIL" já vem selecionada por padrão; para as demais é preciso selecionar no dropdown.
      await contentFrame.locator(selectors.operadoraPrincipalSelect).selectOption(operadora.value);
      await sisAmilPage.waitForTimeout(1500);
    }

    await processOperadoraMonths(sisAmilPage, contentFrame, operadora);
  }

  logger.success('[Conta Médica] Concluído para todas as operadoras.');
}

async function processOperadoraMonths(sisAmilPage, frame, operadora) {
  const seenMonths = new Set();
  const listUrl = frame.url();
  let keepPaging = true;

  while (keepPaging) {
    const monthLinks = await frameUtils.extractLinksFromFrame(frame, selectors.monthLinkPattern);
    const newLinks = monthLinks.filter((link) => !seenMonths.has(link.absoluteUrl));

    if (newLinks.length === 0) break;

    for (const link of newLinks) {
      seenMonths.add(link.absoluteUrl);

      if (!dateUtils.isWithinConfiguredRange(link.text, config.dateRange)) {
        logger.info(`[Conta Médica] ${operadora.text} ${link.text}: fora do intervalo configurado, pulando.`);
        continue;
      }

      await processMonth(sisAmilPage, frame, operadora, link);
      await frameUtils.gotoWithRetry(frame, listUrl);
    }

    // O ícone "Voltar" fica na barra de ferramentas (frame separado do conteúdo), então
    // procuramos em todos os frames da página em vez de só no frame de conteúdo.
    const voltarFrame = await frameUtils.findFrameWithSelector(sisAmilPage, selectors.voltarArrow, 2000).catch(() => null);
    if (!voltarFrame) break;

    try {
      await voltarFrame.locator(selectors.voltarArrow).first().click();
      await sisAmilPage.waitForTimeout(800);
    } catch {
      keepPaging = false;
    }
  }
}

async function processMonth(sisAmilPage, frame, operadora, monthLink) {
  logger.info(`[Conta Médica] ${operadora.text} - ${monthLink.text}: abrindo lista de lotes...`);
  await frameUtils.gotoWithRetry(frame, monthLink.absoluteUrl);

  const loteLinks = await frameUtils.extractLinksFromFrame(frame, selectors.loteLink);

  if (loteLinks.length === 0) {
    logger.info(`[Conta Médica] ${operadora.text} - ${monthLink.text}: sem lotes disponíveis.`);
    return;
  }

  const destDir = downloadUtils.operadoraDir(config.paths.contaMedicaDir, operadora.text);

  for (const lote of loteLinks) {
    const loteId = new URL(lote.absoluteUrl).searchParams.get('num_grd') || lote.text;

    if (state.isDownloaded(STATE_KEY, loteId)) {
      logger.info(`[Conta Médica] Lote ${loteId} já baixado anteriormente, pulando.`);
      continue;
    }

    await downloadLote(sisAmilPage, frame, destDir, lote, loteId, operadora, monthLink);
  }
}

async function downloadLote(sisAmilPage, frame, destDir, lote, loteId, operadora, monthLink) {
  logger.info(`[Conta Médica] ${operadora.text} - ${monthLink.text} - Lote ${loteId}: baixando XML...`);
  await frameUtils.gotoWithRetry(frame, lote.absoluteUrl);

  try {
    await downloadUtils.downloadViaAction({
      page: sisAmilPage,
      context: sisAmilPage.context(),
      destDir,
      filename: `lote-${loteId}.xml`,
      // O ícone "Gerar Arquivo .XML" fica na barra de ferramentas, num frame separado do
      // conteúdo — por isso buscamos em todos os frames em vez de usar o `frame` do conteúdo.
      triggerAction: () => frameUtils.clickInAnyFrame(sisAmilPage, selectors.gerarXmlIcon),
    });
    state.markDownloaded(STATE_KEY, loteId);
  } catch (err) {
    logger.error(`[Conta Médica] Falha ao baixar lote ${loteId}: ${err.message}`);
  }
}

module.exports = { run };
