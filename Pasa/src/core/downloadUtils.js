const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

const RETRY_WAIT_MS = Number(process.env.DOWNLOAD_RETRY_WAIT_MS || 5000);
// Pausa após cada "Baixar XML" antes de trocar competência/protocolo: o portal ainda está
// conversando com a operadora e responde "Arquivo não localizado" se o filtro muda cedo.
const WAIT_AFTER_CLICK_MS = Number(process.env.WAIT_AFTER_CLICK_MS || 4000);
const MAX_CLICKS = 2;

function parseApiError(body) {
  const rawData = body ? String(body.Data) : '';
  return rawData && rawData !== 'null'
    ? rawData.replace(/^"|"$/g, '')
    : 'nenhum demonstrativo retornado pela operadora para esse filtro';
}

// A API /BaixarXml devolve Success:true e Data com a URL do XML (string JSON escapada).
function parseDownloadUrl(body, pageUrl) {
  if (!body || body.Data == null) return null;

  let raw = body.Data;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'string') raw = parsed;
    } catch {
      // Data já é a URL ou mensagem de erro em texto
    }
  }

  let url = String(raw).trim().replace(/^"|"$/g, '');
  if (!url || url === 'null') return null;

  if (url.startsWith('/')) {
    const origin = new URL(pageUrl).origin;
    url = `${origin}${url}`;
  } else if (!/^https?:\/\//i.test(url)) {
    return null;
  }

  return url;
}

function looksLikeXml(buffer) {
  const head = buffer.slice(0, 200).toString('utf-8').trim();
  return head.startsWith('<?xml') || head.includes('<ans:mensagemTISS') || head.includes('<mensagemTISS');
}

async function saveFromUrl(page, url, dest) {
  const response = await page.request.get(url, { timeout: 120000 });
  if (!response.ok()) {
    throw new Error(`HTTP ${response.status()} ao buscar XML em ${url}`);
  }

  const buffer = Buffer.from(await response.body());
  if (!looksLikeXml(buffer)) {
    throw new Error('Resposta da URL não parece ser um XML TISS válido.');
  }

  fs.writeFileSync(dest, buffer);
  logger.success(`Arquivo salvo (via URL da API): ${dest}`);
  return dest;
}

async function consumeBrowserDownload(popupPromise, pageDownloadPromise, contextDownloadPromise, popupDownloadWaitMs) {
  const popup = await popupPromise.catch(() => null);

  if (popup) {
    try {
      const download = await popup.waitForEvent('download', { timeout: popupDownloadWaitMs });
      await popup.close().catch(() => {});
      return download;
    } catch {
      await popup.close().catch(() => {});
    }
  }

  const pageDownload = await pageDownloadPromise.catch(() => null);
  if (pageDownload) return pageDownload;
  return contextDownloadPromise.catch(() => null);
}

async function saveFromBrowserDownload(download, dest) {
  const tmp = `${dest}.parcial`;
  await download.saveAs(tmp);
  if (!looksLikeXml(fs.readFileSync(tmp))) {
    fs.rmSync(tmp, { force: true });
    throw new Error('Arquivo baixado pelo popup não parece ser um XML TISS válido.');
  }
  fs.renameSync(tmp, dest);
  logger.success(`Arquivo salvo (via popup): ${dest}`);
  return dest;
}

// Clica em Baixar XML, lê /BaixarXml e baixa pelo link retornado (fallback: popup do browser).
async function clickAndDownload(opts) {
  try {
    return await clickAndDownloadOnce(opts);
  } finally {
    await opts.page.waitForTimeout(WAIT_AFTER_CLICK_MS);
  }
}

async function clickAndDownloadOnce({ page, context, clickSelector, destDir, filename, timeoutMs }) {
  fs.mkdirSync(destDir, { recursive: true });
  const button = page.locator(clickSelector);
  const dest = path.join(destDir, filename);
  let lastError = null;

  for (let attempt = 1; attempt <= MAX_CLICKS; attempt += 1) {
    const apiTimeout = attempt === 1 ? 120000 : timeoutMs;
    const downloadWaitMs = attempt === 1 ? RETRY_WAIT_MS : Math.max(timeoutMs - RETRY_WAIT_MS, 30000);

    const popupPromise = context.waitForEvent('page', { timeout: downloadWaitMs });
    const pageDownloadPromise = page.waitForEvent('download', { timeout: downloadWaitMs });
    const contextDownloadPromise = context.waitForEvent('download', { timeout: downloadWaitMs });
    void popupPromise.catch(() => {});
    void pageDownloadPromise.catch(() => {});
    void contextDownloadPromise.catch(() => {});

    try {
      if (attempt > 1) {
        await page.waitForTimeout(WAIT_AFTER_CLICK_MS);
        logger.info(`Download não iniciou em ${RETRY_WAIT_MS / 1000}s — segundo clique em Baixar XML...`);
      }

      const responsePromise = page.waitForResponse((r) => /\/BaixarXml/i.test(r.url()), { timeout: apiTimeout });

      await button.click();

      const response = await responsePromise;
      if (!response.ok()) {
        throw new Error(`API BaixarXml respondeu HTTP ${response.status()}.`);
      }
      const body = await response.json().catch(() => null);

      if (!body) {
        throw new Error('API BaixarXml devolveu resposta ilegível (não é JSON).');
      }
      if (!body.Success) {
        throw new Error(parseApiError(body));
      }

      const downloadUrl = parseDownloadUrl(body, page.url());
      if (downloadUrl) {
        try {
          return await saveFromUrl(page, downloadUrl, dest);
        } catch (urlErr) {
          logger.warn(`Falha ao baixar pela URL da API (${downloadUrl}): ${urlErr.message}`);
        }
      } else {
        logger.warn('API confirmou Success mas não retornou URL utilizável — tentando popup do browser...');
      }

      const download = await consumeBrowserDownload(
        popupPromise,
        pageDownloadPromise,
        contextDownloadPromise,
        downloadWaitMs
      );
      if (download) {
        return await saveFromBrowserDownload(download, dest);
      }

      if (attempt < MAX_CLICKS) {
        logger.info('Operadora confirmou o XML, mas o download ainda não começou — tentando novo clique...');
        continue;
      }

      throw new Error('Operadora confirmou o arquivo, mas o download não iniciou após dois cliques.');
    } catch (err) {
      lastError = err;
      const earlyDownload = await consumeBrowserDownload(
        popupPromise,
        pageDownloadPromise,
        contextDownloadPromise,
        downloadWaitMs
      ).catch(() => null);
      if (earlyDownload) {
        return await saveFromBrowserDownload(earlyDownload, dest);
      }
      const msg = err.message || '';

      if (
        attempt === 1 &&
        !msg.includes('Timeout') &&
        !msg.includes('download') &&
        !msg.includes('popup') &&
        !msg.includes('URL') &&
        !msg.includes('dois cliques') &&
        !/não localizado/i.test(msg)
      ) {
        throw err;
      }

      if (attempt >= MAX_CLICKS) throw err;
    }
  }

  throw lastError || new Error('Falha no download.');
}

module.exports = { clickAndDownload };
