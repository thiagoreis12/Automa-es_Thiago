const fs = require('fs');
const path = require('path');
const { URL_PORTAL } = require('./config.js');

const API_BASE = 'https://api.hapvida.com.br/provider-portal/web/api';

function looksLikeXml(text) {
  if (!text) return false;
  const head = String(text).trim().slice(0, 300);
  return head.startsWith('<?xml') || head.includes('<ans:mensagemTISS') || head.includes('<mensagemTISS');
}

function buildExportUrl(statementUuid) {
  return `${API_BASE}/v1/payment-statement/export-report?id=${encodeURIComponent(statementUuid)}&type=xml`;
}

function buildDownloadUrl(processNumber) {
  return `${API_BASE}/v1/reports/download?fileName=DemonstrativoPagamento-${processNumber}-0.xml&reportType=2`;
}

/** Escuta requisicoes ao api.hapvida.com.br e guarda headers (Authorization, etc.). */
function instalarCapturaHeadersApi(page) {
  const headersRef = { value: null };

  const handler = (request) => {
    const url = request.url();
    if (!/api\.hapvida\.com\.br\/provider-portal/i.test(url)) return;
    const h = request.headers();
    if (h.authorization || h.Authorization) {
      headersRef.value = { ...h };
    }
  };

  page.on('request', handler);
  return {
    get: () => headersRef.value,
    dispose: () => page.off('request', handler),
  };
}

async function obterHeadersApi(page, headersCapture) {
  const fromCapture = headersCapture?.get?.();
  if (fromCapture?.authorization || fromCapture?.Authorization) return fromCapture;

  return page.evaluate(() => {
    const storages = [localStorage, sessionStorage];
    for (const store of storages) {
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        const val = store.getItem(key);
        if (val && /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(val)) {
          return { authorization: val.startsWith('Bearer ') ? val : `Bearer ${val}` };
        }
        if (/token|auth|access/i.test(key) && val && val.length > 20) {
          return { authorization: val.startsWith('Bearer ') ? val : `Bearer ${val}` };
        }
      }
    }
    return null;
  });
}

async function fetchApiNoBrowser(page, url, headersCapture, method = 'GET') {
  const headers = await obterHeadersApi(page, headersCapture);
  if (!headers?.authorization && !headers?.Authorization) {
    throw new Error('Headers de autenticacao da API nao encontrados');
  }

  const cookies = await page.cookies('https://api.hapvida.com.br', URL_PORTAL.replace(/\/$/, ''));
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');

  const r = await fetch(url, {
    method,
    headers: {
      accept: 'application/json, application/octet-stream, text/plain, */*',
      ...headers,
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    },
  });

  const text = await r.text();
  if (!r.ok) {
    throw new Error(`HTTP ${r.status} em ${url}`);
  }
  return { ok: r.ok, status: r.status, text, contentType: r.headers.get('content-type') || '' };
}

function criarCapturaHeader(page) {
  let captured = null;

  const handler = async (response) => {
    if (captured) return;
    const url = response.url();
    const match = url.match(/\/payment-statement\/header\/([a-f0-9-]+)/i);
    if (!match || response.status() !== 200) return;
    try {
      const json = await response.json();
      captured = {
        uuid: match[1],
        processNumber: json?.content?.paymentStatament?.processNumber,
      };
    } catch {
      /* ignore */
    }
  };

  page.on('response', handler);

  return {
    get: () => captured,
    dispose: () => page.off('response', handler),
  };
}

async function dispararExportacao(page, statementUuid, headersCapture) {
  await fetchApiNoBrowser(page, buildExportUrl(statementUuid), headersCapture, 'GET');
}

async function baixarXmlPorProcessNumber(page, processNumber, headersCapture) {
  const result = await fetchApiNoBrowser(page, buildDownloadUrl(processNumber), headersCapture, 'GET');
  if (!looksLikeXml(result.text)) {
    throw new Error('Resposta download nao parece XML TISS');
  }
  return result.text;
}

async function baixarXmlViaApi(page, statementUuid, processNumber, pastaDownload, log = console.log, headersCapture = null) {
  if (!statementUuid || !processNumber) {
    throw new Error('uuid/processNumber ausentes para download via API');
  }

  log(`🌐 API: export-report id=${statementUuid} processo=${processNumber}`);
  await dispararExportacao(page, statementUuid, headersCapture);

  let lastErr;
  for (let t = 1; t <= 8; t += 1) {
    await new Promise((r) => setTimeout(r, t === 1 ? 1500 : 2000));
    try {
      const xml = await baixarXmlPorProcessNumber(page, processNumber, headersCapture);
      fs.mkdirSync(pastaDownload, { recursive: true });
      const nome = `api_${processNumber}_${Date.now()}.xml`;
      const caminho = path.join(pastaDownload, nome);
      fs.writeFileSync(caminho, xml, 'utf8');
      log(`✅ XML via API (${xml.length} chars): ${caminho}`);
      return { nome, caminho };
    } catch (err) {
      lastErr = err;
      log(`⚠️ API download tentativa ${t}/8: ${err.message}`);
    }
  }

  throw lastErr || new Error('Falha ao baixar XML via API');
}

module.exports = {
  API_BASE,
  looksLikeXml,
  buildExportUrl,
  buildDownloadUrl,
  instalarCapturaHeadersApi,
  criarCapturaHeader,
  baixarXmlViaApi,
};
