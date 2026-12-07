const fs = require('fs');
const path = require('path');
const config = require('../../config/config');
const logger = require('../utils/logger');
const {
  downloadXmlFromLote,
  isExecutarXmlResponse,
  looksLikeXml,
  parseExecutarHtml,
} = require('./xmlDownloadApi');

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

async function saveBuffer(dest, buffer) {
  fs.writeFileSync(dest, buffer);
  logger.success(`Arquivo salvo: ${dest}`);
  return dest;
}

async function trySaveFromExecutarResponse(response, dest, referer, context) {
  const html = await response.text();
  const parsed = parseExecutarHtml(html, response.url());
  if (!parsed) return null;

  if (parsed.kind === 'xml') {
    const buf = Buffer.from(parsed.xml, 'utf-8');
    if (!looksLikeXml(buf)) return null;
    return saveBuffer(dest, buf);
  }

  const fileResp = await context.request.get(parsed.url, {
    headers: { referer },
    timeout: 120000,
  });
  if (!fileResp.ok()) return null;
  const buf = Buffer.from(await fileResp.body());
  if (!looksLikeXml(buf)) return null;
  return saveBuffer(dest, buf);
}

/**
 * Download XML via POST prs0300f.asp -> parse download.asp da resposta -> GET direto.
 * Fallback: intercepta resposta no clique ou evento download/popup do browser.
 */
async function downloadXmlViaAction({
  page,
  context,
  triggerAction,
  destDir,
  filename,
  loteUrl,
  timeoutMs,
}) {
  const dest = path.join(batchedDir(destDir, filename), filename);
  const timeout = timeoutMs || config.timeouts.download;

  if (loteUrl) {
    try {
      await downloadXmlFromLote(context, loteUrl, dest);
      logger.success(`Arquivo salvo (via API prs0300f): ${dest}`);
      return dest;
    } catch (apiErr) {
      logger.warn(`Download via API falhou (${apiErr.message}) — tentando clique/rede...`);
    }
  }

  const responsePromise = page
    .waitForResponse((r) => isExecutarXmlResponse(r), { timeout })
    .catch(() => null);
  const browserPromise = waitForDownloadOrPopup(page, context, timeout);

  await triggerAction();

  const networkResp = await responsePromise;
  if (networkResp) {
    try {
      const saved = await trySaveFromExecutarResponse(
        networkResp,
        dest,
        loteUrl || page.url(),
        context
      );
      if (saved) {
        logger.success(`Arquivo salvo (via resposta prs0300f no clique): ${saved}`);
        return saved;
      }
    } catch (err) {
      logger.warn(`Parse da resposta prs0300f falhou: ${err.message}`);
    }
  }

  const result = await browserPromise;
  if (!result) {
    throw new Error('Nenhum download, popup ou resposta prs0300f detectados após a ação.');
  }

  if (result.type === 'download') {
    await result.value.saveAs(dest);
    logger.success(`Arquivo salvo (via evento download): ${dest}`);
    return dest;
  }

  const popup = result.value;
  const popupDownload = await popup
    .waitForEvent('download', { timeout: config.timeouts.download })
    .catch(() => null);

  if (popupDownload) {
    await popupDownload.saveAs(dest);
    await popup.close().catch(() => {});
    logger.success(`Arquivo salvo (via popup download): ${dest}`);
    return dest;
  }

  await popup.waitForLoadState('networkidle').catch(() => {});
  try {
    await popup.pdf({ path: dest });
    logger.success(`Arquivo salvo (PDF da pagina popup): ${dest}`);
  } finally {
    await popup.close().catch(() => {});
  }
  return dest;
}

/** Mantido para compatibilidade — delega ao fluxo XML hibrido quando loteUrl presente. */
async function downloadViaAction(opts) {
  return downloadXmlViaAction(opts);
}

// A Aleevia importa no máximo 20 PDFs / 200 XMLs por vez, então cada pasta de
// demonstrativo é dividida em "Pasta 1", "Pasta 2"... com até esse limite de arquivos.
const LIMITE_POR_PASTA = { '.pdf': 20, '.xml': 200 };

function batchedDir(destDir, filename) {
  const ext = path.extname(filename).toLowerCase();
  const limite = LIMITE_POR_PASTA[ext];
  if (!limite) {
    fs.mkdirSync(destDir, { recursive: true });
    return destDir;
  }
  fs.mkdirSync(destDir, { recursive: true });
  const lotes = fs
    .readdirSync(destDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^Pasta \d+$/.test(e.name))
    .map((e) => Number(e.name.slice(6)))
    .sort((a, b) => a - b);

  // Rebaixar o mesmo arquivo substitui onde ele já está, sem duplicar.
  for (const n of lotes) {
    const dir = path.join(destDir, `Pasta ${n}`);
    if (fs.existsSync(path.join(dir, filename))) return dir;
  }

  const ultimo = lotes.length ? lotes[lotes.length - 1] : 1;
  const ultimoDir = path.join(destDir, `Pasta ${ultimo}`);
  const ocupados = fs.existsSync(ultimoDir)
    ? fs.readdirSync(ultimoDir).filter((f) => f.toLowerCase().endsWith(ext)).length
    : 0;
  const alvo = ocupados < limite ? ultimo : ultimo + 1;
  const dir = path.join(destDir, `Pasta ${alvo}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function savePageAsPdf(page, destDir, filename) {
  const dest = path.join(batchedDir(destDir, filename), filename);
  // printBackground + A4: o frameset do SisAmil cortava o demonstrativo quando
  // page.pdf() rodava na aba principal; quem chama deve preferir uma página isolada.
  await page.pdf({
    path: dest,
    format: 'A4',
    printBackground: true,
    margin: { top: '8mm', bottom: '8mm', left: '8mm', right: '8mm' },
  });
  logger.success(`Arquivo salvo: ${dest}`);
  return dest;
}

module.exports = {
  downloadViaAction,
  downloadXmlViaAction,
  savePageAsPdf,
  batchedDir,
  operadoraDir,
  sanitizeName,
};
