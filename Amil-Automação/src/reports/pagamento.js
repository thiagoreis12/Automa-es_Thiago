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

// Trocar operadora/referência dispara reload do frame; em headless o reload chega depois
// do waitForTimeout e a leitura seguinte cai em "Execution context was destroyed".
async function selectAndSettle(sisAmilPage, frame, selector, value) {
  await frame.locator(selector).selectOption(value);
  await sisAmilPage.waitForTimeout(1200);
  await frame.waitForLoadState('domcontentloaded').catch(() => {});
  await frame.locator(selector).first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
}

async function readOptionsWithRetry(sisAmilPage, frame, selector, attempts = 3) {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return await frameUtils.readSelectOptions(frame, selector);
    } catch (err) {
      if (i === attempts) throw err;
      await sisAmilPage.waitForTimeout(1500);
      await frame.waitForLoadState('domcontentloaded').catch(() => {});
    }
  }
  return [];
}

async function processOperadoraMeses(sisAmilPage, frame, baseUrl, operadora) {
  await frameUtils.gotoWithRetry(frame, baseUrl);
  await selectAndSettle(sisAmilPage, frame, selectors.operadoraSelect, operadora.value);

  const meses = await readOptionsWithRetry(sisAmilPage, frame, selectors.mesAnoRefSelect);

  for (const mes of meses) {
    if (!mes.value) continue;
    if (!dateUtils.isWithinConfiguredRange(mes.text, config.dateRange)) continue;

    logger.info(`[Pagamento] ${operadora.text} - ${mes.text}: verificando pagamentos...`);

    // Garante que operadora + mês seguem selecionados no estado atual do frame antes de ler as datas.
    const currentOperadora = await frame.locator(selectors.operadoraSelect).inputValue().catch(() => null);
    if (currentOperadora !== operadora.value) {
      await selectAndSettle(sisAmilPage, frame, selectors.operadoraSelect, operadora.value);
    }
    await selectAndSettle(sisAmilPage, frame, selectors.mesAnoRefSelect, mes.value);
    // onchange="CarregaDataReferencia()" recarrega a lista; em headless demora mais que 1,2s.
    await frame
      .locator(selectors.dateLinkPattern)
      .first()
      .waitFor({ state: 'attached', timeout: 15000 })
      .catch(() => {});

    const dateLinks = await frameUtils.extractLinksFromFrame(frame, selectors.dateLinkPattern);

    if (dateLinks.length === 0) {
      logger.info(`[Pagamento] ${operadora.text} - ${mes.text}: sem pagamentos disponíveis.`);
      continue;
    }

    logger.info(
      `[Pagamento] ${operadora.text} - ${mes.text}: ${dateLinks.length} data(s) de pagamento.`
    );

    const destDir = downloadUtils.operadoraDir(config.paths.pagamentoDir, operadora.text);

    for (const dateLink of dateLinks) {
      await processDataPagamento(sisAmilPage, frame, destDir, dateLink, operadora, mes);
    }

    await frameUtils.gotoWithRetry(frame, baseUrl);
    await selectAndSettle(sisAmilPage, frame, selectors.operadoraSelect, operadora.value);
  }
}

async function processDataPagamento(sisAmilPage, frame, destDir, dateLink, operadora, mes) {
  const np =
    new URL(dateLink.absoluteUrl).searchParams.get('np') ||
    new URL(dateLink.absoluteUrl).searchParams.get('num_pagamento_ts') ||
    dateLink.text;

  logger.info(
    `[Pagamento] ${operadora.text} - ${mes.text} - ${dateLink.text}: abrindo (np=${np}), buscando protocolos...`
  );
  await frameUtils.gotoWithRetry(frame, dateLink.absoluteUrl);
  await sisAmilPage.waitForTimeout(800);

  const protocolLinks = await frameUtils.extractLinksFromFrame(frame, selectors.protocolLinkPattern);

  if (protocolLinks.length === 0) {
    logger.warn(
      `[Pagamento] ${operadora.text} - ${mes.text} - ${dateLink.text}: nenhum protocolo encontrado, pulando.`
    );
    return;
  }

  logger.info(
    `[Pagamento] ${operadora.text} - ${mes.text} - ${dateLink.text}: ${protocolLinks.length} protocolo(s).`
  );

  for (const protocolLink of protocolLinks) {
    const protocolo =
      new URL(protocolLink.absoluteUrl).searchParams.get('num_protocolo') || protocolLink.text;
    // Mesma data pode ter vários arquivos; o protocolo identifica cada um.
    const id = `${np}-${protocolo}`;

    if (state.isDownloaded(STATE_KEY, id)) {
      logger.info(`[Pagamento] Protocolo ${protocolo} já baixado anteriormente, pulando.`);
      continue;
    }

    await downloadProtocolo(sisAmilPage, frame, destDir, protocolLink, id, protocolo, operadora, mes, dateLink);
  }
}

async function downloadProtocolo(
  sisAmilPage,
  frame,
  destDir,
  protocolLink,
  id,
  protocolo,
  operadora,
  mes,
  dateLink
) {
  logger.info(
    `[Pagamento] ${operadora.text} - ${mes.text} - ${dateLink.text} - protocolo ${protocolo}: gerando PDF...`
  );

  // Abre o demonstrativo fora do frameset do SisAmil. page.pdf() na aba principal
  // capturava menu/ícones e cortava o conteúdo rolável — PDF “quebrado”.
  const printPage = await sisAmilPage.context().newPage();
  try {
    await printPage.goto(protocolLink.absoluteUrl, {
      waitUntil: 'domcontentloaded',
      timeout: config.timeouts.navigation,
    });
    await printPage.waitForTimeout(1000);
    await printPage
      .addStyleTag({
        content: 'img.barimg, img[src*="printer_c.gif"] { display: none !important; }',
      })
      .catch(() => {});

    await downloadUtils.savePageAsPdf(printPage, destDir, `pagamento-${id}.pdf`);
    state.markDownloaded(STATE_KEY, id);
  } catch (err) {
    logger.error(`[Pagamento] Falha ao baixar protocolo ${protocolo}: ${err.message}`);
  } finally {
    await printPage.close().catch(() => {});
  }
}

module.exports = { run };
