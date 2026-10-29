const fs = require('fs');
const { isForceRedownload } = require('../../../lib/forceRedownload.js');
const path = require('path');
const config = require('../../config/config');
const logger = require('../utils/logger');
const dateUtils = require('../core/dateUtils');
const downloadUtils = require('../core/downloadUtils');
const select2 = require('../core/select2');
const monthPicker = require('../core/monthPicker');
const protocoloUtils = require('../core/protocoloUtils');
const selectors = require('../selectors/demonstrativos.selectors');

const DEMONSTRATIVO_LABEL = 'Demonstrativo de Pagamento';

function pagamentoFilename(mesAno) {
  return `Pagamento_${mesAno.replace('/', '-')}.xml`;
}

// Baixa o Demonstrativo de Pagamento (por competência) das operadoras do dropdown que casam
// com OPERADORA_FILTRO, para o período configurado. Retorna { [operadoraText]: Set<protocolo> }
// coletado dos XMLs baixados, para alimentar o Demonstrativo de Análise de Conta em seguida.
async function run(page, context) {
  logger.info('=== Demonstrativo de Pagamento ===');
  await page.goto(config.urls.pagamento, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);

  const todas = await select2.listOperadoras(page, selectors);
  logger.info(`Operadoras no dropdown: ${todas.map((o) => o.text).join(', ')}`);
  const filtro = config.operadoraFiltro.toLowerCase();
  const operadoras = filtro ? todas.filter((o) => o.text.toLowerCase().includes(filtro)) : todas;
  if (!operadoras.length) {
    throw new Error(
      filtro
        ? `Nenhuma operadora com "${config.operadoraFiltro}" no dropdown desta conta`
        : 'Dropdown de operadoras vazio'
    );
  }
  logger.info(`Varredura select2: ${operadoras.length} operadora(s) — ${operadoras.map((o) => o.shortName).join(', ')}`);

  const protocolosPorOperadora = {};
  const falhas = [];

  for (const operadora of operadoras) {
    protocolosPorOperadora[operadora.text] = new Set();
    const falhasOperadora = await processOperadora(page, context, operadora, protocolosPorOperadora[operadora.text]);
    falhas.push(...falhasOperadora.map((mesAno) => `Pagamento ${operadora.text} - ${mesAno}`));
  }

  if (falhas.length) {
    logger.warn(`[Pagamento] Concluído com ${falhas.length} competência(s) sem download.`);
  } else {
    logger.success('[Pagamento] Concluído para todas as operadoras.');
  }
  return { protocolosPorOperadora, falhas };
}

async function processOperadora(page, context, operadora, protocoloSet) {
  logger.info(`[Pagamento] Operadora: ${operadora.text}`);

  const meses = dateUtils.listMonthsInRange(config.dateRange);
  const destDir = config.demonstrativoDir(operadora.shortName, DEMONSTRATIVO_LABEL);

  const naoLocalizados = [];
  const falhas = [];

  for (const mesAno of meses) {
    const destPath = path.join(destDir, pagamentoFilename(mesAno));

    if (!isForceRedownload() && fs.existsSync(destPath)) {
      logger.info(`[Pagamento] ${operadora.text} - ${mesAno}: já baixado, reaproveitando arquivo.`);
      protocoloUtils.extractProtocolos(destPath).forEach((p) => protocoloSet.add(p));
      continue;
    }

    const resultado = await baixarMes(page, context, operadora, mesAno, destDir, protocoloSet);
    if (resultado === 'nao-localizado') naoLocalizados.push(mesAno);
    else if (resultado === 'falha') falhas.push(mesAno);
  }

  // O portal às vezes responde "Arquivo não localizado" para competência que tem arquivo;
  // escolher a competência de novo mais tarde costuma resolver.
  for (const mesAno of naoLocalizados) {
    logger.info(`[Pagamento] ${operadora.text} - ${mesAno}: nova tentativa no fim da lista...`);
    const resultado = await baixarMes(page, context, operadora, mesAno, destDir, protocoloSet);
    if (resultado === 'nao-localizado' || resultado === 'falha') falhas.push(mesAno);
  }

  return falhas;
}

async function baixarMes(page, context, operadora, mesAno, destDir, protocoloSet) {
  const [mm, yyyy] = mesAno.split('/').map(Number);

  logger.info(`[Pagamento] ${operadora.text} - ${mesAno}: selecionando operadora e competência...`);

  const filename = pagamentoFilename(mesAno);

  try {
    await page.goto(config.urls.pagamento, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    await select2.selectOperadora(page, selectors, operadora.text);
    await page.locator(selectors.competenciaTabLink).click();
    await page.waitForTimeout(400);
    await monthPicker.pickCompetencia(page, selectors, mm, yyyy);

    const savedPath = await downloadUtils.clickAndDownload({
      page,
      context,
      clickSelector: selectors.baixarXmlButton,
      destDir,
      filename,
      timeoutMs: config.timeouts.download,
    });

    const protocolos = protocoloUtils.extractProtocolos(savedPath);
    protocolos.forEach((p) => protocoloSet.add(p));
    logger.success(
      `[Pagamento] ${operadora.text} - ${mesAno}: baixado (protocolo(s): ${protocolos.join(', ') || 'nenhum'}).`
    );
    return 'ok';
  } catch (err) {
    logger.warn(`[Pagamento] ${operadora.text} - ${mesAno}: ${err.message}`);
    const msg = err.message || '';
    if (/nenhum demonstrativo retornado/i.test(msg)) return 'sem-demonstrativo';
    return /não localizado/i.test(msg) ? 'nao-localizado' : 'falha';
  }
}

module.exports = { run };
