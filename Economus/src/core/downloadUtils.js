const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

// O botão "Baixar XML" dispara um POST para uma rota "BaixarXml" que responde
// {"Success": true, "Data": "\"<url>\""} (o site então abre essa URL em nova aba, o que
// dispara o download) ou {"Success": false, "Data": "..."} quando a operadora não retornou
// nada para aquele filtro (protocolo inválido, ou nenhum demonstrativo disponível para a
// competência escolhida). Nesse segundo caso o site NÃO mostra nenhum aviso na tela - por
// isso lemos a resposta da API diretamente em vez de esperar por algo aparecer na página.
async function clickAndDownload({ page, context, clickSelector, destDir, filename, timeoutMs }) {
  fs.mkdirSync(destDir, { recursive: true });

  const responsePromise = page.waitForResponse((r) => /\/BaixarXml/i.test(r.url()), { timeout: timeoutMs });
  const popupPromise = context.waitForEvent('page', { timeout: timeoutMs }).catch(() => null);

  await page.locator(clickSelector).click();

  const response = await responsePromise;
  const body = await response.json().catch(() => null);

  if (!body || !body.Success) {
    const rawData = body ? String(body.Data) : '';
    const message =
      rawData && rawData !== 'null' ? rawData.replace(/^"|"$/g, '') : 'nenhum demonstrativo retornado pela operadora para esse filtro';
    throw new Error(message);
  }

  const popup = await popupPromise;
  if (!popup) {
    throw new Error('Operadora confirmou o arquivo, mas a aba de download não abriu a tempo.');
  }

  const download = await popup.waitForEvent('download', { timeout: timeoutMs });
  const dest = path.join(destDir, filename);
  await download.saveAs(dest);
  logger.success(`Arquivo salvo: ${dest}`);
  return dest;
}

module.exports = { clickAndDownload };
