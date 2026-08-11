const fs = require('fs');
const path = require('path');
const config = require('../../config/config');
const logger = require('../utils/logger');

function sanitizeName(name) {
  return name.replace(/[\\/:*?"<>|]/g, '-').trim();
}

function operadoraDir(baseDir, operadoraName) {
  if (config.downloadLayout === 'flat') {
    fs.mkdirSync(baseDir, { recursive: true });
    return baseDir;
  }
  const dir = path.join(baseDir, sanitizeName(operadoraName));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Aguarda o evento 'download' na página OU uma nova aba/popup, o que vier primeiro.
// Só desiste quando AMBOS derem timeout (o site às vezes baixa direto, às vezes abre
// uma nova aba que em seguida dispara o download).
function waitForDownloadOrPopup(page, context, timeoutMs) {
  return new Promise((resolve) => {
    let pending = 2;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const onExhausted = () => {
      pending -= 1;
      if (pending === 0) finish(null);
    };

    page
      .waitForEvent('download', { timeout: timeoutMs })
      .then((download) => finish({ type: 'download', value: download }))
      .catch(onExhausted);

    context
      .waitForEvent('page', { timeout: timeoutMs })
      .then((popup) => finish({ type: 'popup', value: popup }))
      .catch(onExhausted);
  });
}

async function downloadViaAction({ page, context, triggerAction, destDir, filename }) {
  fs.mkdirSync(destDir, { recursive: true });

  const resultPromise = waitForDownloadOrPopup(page, context, config.timeouts.download);
  await triggerAction();
  const result = await resultPromise;

  if (!result) {
    throw new Error('Nenhum download ou popup detectado após a ação (timeout).');
  }

  if (result.type === 'download') {
    const dest = path.join(destDir, filename || result.value.suggestedFilename());
    await result.value.saveAs(dest);
    logger.success(`Arquivo salvo: ${dest}`);
    return dest;
  }

  const popup = result.value;
  const popupDownload = await popup
    .waitForEvent('download', { timeout: config.timeouts.download })
    .catch(() => null);

  if (popupDownload) {
    const dest = path.join(destDir, filename || popupDownload.suggestedFilename());
    await popupDownload.saveAs(dest);
    await popup.close().catch(() => {});
    logger.success(`Arquivo salvo: ${dest}`);
    return dest;
  }

  // Fallback: a aba abriu uma página pronta para impressão (ex: PDF renderizado), sem
  // disparar um download real — salvamos o conteúdo da própria página como PDF.
  await popup.waitForLoadState('networkidle').catch(() => {});
  const dest = path.join(destDir, filename || `arquivo-${Date.now()}.pdf`);
  try {
    await popup.pdf({ path: dest });
    logger.success(`Arquivo salvo (PDF da página): ${dest}`);
  } finally {
    await popup.close().catch(() => {});
  }
  return dest;
}

// Usado quando o "botão" de download na verdade aciona o diálogo nativo de impressão do
// navegador (window.print()), que o Playwright não consegue controlar. Em vez de clicar nele,
// geramos o PDF diretamente a partir do conteúdo já carregado na página via CDP.
async function savePageAsPdf(page, destDir, filename) {
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, filename);
  await page.pdf({ path: dest });
  logger.success(`Arquivo salvo: ${dest}`);
  return dest;
}

module.exports = { downloadViaAction, savePageAsPdf, operadoraDir, sanitizeName };
