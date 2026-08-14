const fs = require('fs');
const config = require('../../config/config');
const logger = require('../utils/logger');

function sanitizeName(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '-').trim();
}

// O botão de download (Angular "as-botao-download"/"download-loader") às vezes dispara o
// evento 'download' direto na página, às vezes abre uma popup que dispara o download dentro
// dela. Corremos as duas possibilidades e usamos a que resolver primeiro.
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

  const path = require('path');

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

  await popup.close().catch(() => {});
  throw new Error('Popup abriu mas nenhum download disparou dentro dela.');
}

module.exports = { downloadViaAction, sanitizeName };
