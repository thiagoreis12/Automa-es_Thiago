const fs = require('fs');
const { isForceRedownload } = require('../../../lib/forceRedownload.js');
const path = require('path');
const config = require('../../config/config');
const logger = require('../utils/logger');
const downloadUtils = require('../core/downloadUtils');
const select2 = require('../core/select2');
const selectors = require('../selectors/demonstrativos.selectors');

const DEMONSTRATIVO_LABEL = 'Demonstrativo de Conta';

function analiseContaFilename(protocolo) {
  return `AnaliseConta_${protocolo}.xml`;
}

// Para cada operadora, baixa o Demonstrativo de Análise de Conta de cada protocolo
// coletado no Demonstrativo de Pagamento (esse número só existe dentro do XML de Pagamento -
// não tem como pedir a Análise de Conta sem ele).
async function run(page, context, protocolosPorOperadora) {
  logger.info('=== Demonstrativo de Análise de Conta ===');
  const falhas = [];

  for (const [operadoraShortName, operadoraText, protocoloSet] of normalizar(protocolosPorOperadora)) {
    const protocolos = [...protocoloSet];

    if (protocolos.length === 0) {
      logger.info(`[Análise de Conta] ${operadoraText}: nenhum protocolo encontrado nos pagamentos baixados.`);
      continue;
    }

    logger.info(`[Análise de Conta] ${operadoraText}: ${protocolos.length} protocolo(s) a processar.`);
    const destDir = config.demonstrativoDir(operadoraShortName, DEMONSTRATIVO_LABEL);

    await page.goto(config.urls.analiseConta, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    await select2.selectOperadora(page, selectors, operadoraText);

    const naoLocalizados = [];
    for (const protocolo of protocolos) {
      const resultado = await baixarProtocolo(page, context, operadoraText, protocolo, destDir);
      if (resultado === 'nao-localizado') naoLocalizados.push(protocolo);
      else if (resultado === 'falha') falhas.push(`Análise ${operadoraText} - protocolo ${protocolo}`);
    }

    for (const protocolo of naoLocalizados) {
      logger.info(`[Análise de Conta] ${operadoraText} - protocolo ${protocolo}: nova tentativa no fim da lista...`);
      const resultado = await baixarProtocolo(page, context, operadoraText, protocolo, destDir);
      if (resultado === 'nao-localizado' || resultado === 'falha') {
        falhas.push(`Análise ${operadoraText} - protocolo ${protocolo}`);
      }
    }
  }

  if (falhas.length) {
    logger.warn(`[Análise de Conta] Concluído com ${falhas.length} protocolo(s) sem download.`);
  } else {
    logger.success('[Análise de Conta] Concluído para todas as operadoras.');
  }
  return falhas;
}

async function baixarProtocolo(page, context, operadoraText, protocolo, destDir) {
  const filename = analiseContaFilename(protocolo);
  const destPath = path.join(destDir, filename);

  if (!isForceRedownload() && fs.existsSync(destPath)) {
    logger.info(`[Análise de Conta] ${operadoraText} - protocolo ${protocolo}: já baixado, pulando.`);
    return;
  }

  try {
    // Garante que a operadora certa segue selecionada (a página não deveria resetar entre
    // downloads, mas o site já mostrou comportamentos assim em outras telas parecidas).
    await select2.selectOperadora(page, selectors, operadoraText);
    await page.locator(selectors.protocoloInput).waitFor({ state: 'visible', timeout: 8000 });
    await page.locator(selectors.protocoloInput).fill(protocolo);

    await downloadUtils.clickAndDownload({
      page,
      context,
      clickSelector: selectors.baixarXmlButton,
      destDir,
      filename,
      timeoutMs: config.timeouts.download,
    });
    logger.success(`[Análise de Conta] ${operadoraText} - protocolo ${protocolo}: baixado.`);
    return 'ok';
  } catch (err) {
    logger.warn(`[Análise de Conta] ${operadoraText} - protocolo ${protocolo}: ${err.message}`);
    return /não localizado/i.test(err.message || '') ? 'nao-localizado' : 'falha';
  }
}

function normalizar(protocolosPorOperadora) {
  // protocolosPorOperadora vem como { [operadoraText]: Set<protocolo> }; o shortName
  // (usado só pra nome de pasta) é recalculado aqui do mesmo jeito que em select2.listOperadoras.
  return Object.entries(protocolosPorOperadora).map(([operadoraText, protocoloSet]) => [
    operadoraText.split(' - ')[0].trim(),
    operadoraText,
    protocoloSet,
  ]);
}

module.exports = { run };
