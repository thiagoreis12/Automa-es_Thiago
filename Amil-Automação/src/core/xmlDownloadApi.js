const { URL } = require('url');

/** Params extraidos de prs0300c.asp?num_grd=... */
function parseLoteUrl(loteAbsoluteUrl) {
  const u = new URL(loteAbsoluteUrl);
  return {
    num_grd: u.searchParams.get('num_grd') || '',
    prestador: u.searchParams.get('cod_prestador') || '',
    operador: u.searchParams.get('cod_operadora') || '1',
    mesanoref: u.searchParams.get('mes_ano_ref') || '',
    sVersaoGuiaTISS: u.searchParams.get('sVersaoGuiaTISS') || '4.01.00',
    referer: loteAbsoluteUrl,
  };
}

function buildExecutarXmlRequest(loteAbsoluteUrl) {
  const p = parseLoteUrl(loteAbsoluteUrl);
  const base = new URL(loteAbsoluteUrl);
  const execUrl = new URL('prs0300f.asp', base);
  execUrl.searchParams.set('acao', 'executar');
  execUrl.searchParams.set('pt', '');
  execUrl.searchParams.set('prestador', p.prestador);
  execUrl.searchParams.set('operador', p.operador);
  execUrl.searchParams.set('mesanoref', p.mesanoref);
  execUrl.searchParams.set('num_grd', p.num_grd);
  execUrl.searchParams.set('sVersaoGuiaTISS', p.sVersaoGuiaTISS);

  return {
    url: execUrl.toString(),
    multipart: {
      origem: '',
      sVersaoGuiaTISS: p.sVersaoGuiaTISS,
      p_versao: '1.9',
    },
    params: p,
  };
}

function looksLikeXml(buffer) {
  const head = buffer.slice(0, 200).toString('utf-8').trim();
  return head.startsWith('<?xml') || head.includes('<ans:mensagemTISS') || head.includes('<mensagemTISS');
}

/** Tenta extrair URL de download ou XML embutido do HTML retornado por prs0300f.asp. */
function parseExecutarHtml(html, baseUrl) {
  const trimmed = html.trim();
  if (looksLikeXml(Buffer.from(trimmed))) {
    return { kind: 'xml', xml: trimmed };
  }

  const openConcat = html.match(
    /window\.open\(\s*['"]([^'"]*download\.asp[^'"]*)['"]\s*\+\s*['"]([^'"]+)['"]\s*\)/i
  );
  if (openConcat) {
    const rel = `${openConcat[1]}${openConcat[2]}`;
    return { kind: 'url', url: new URL(rel, baseUrl).toString() };
  }

  const openSingle = html.match(/window\.open\(\s*['"]([^'"]*download\.asp[^'"]+)['"]/i);
  if (openSingle) {
    return { kind: 'url', url: new URL(openSingle[1], baseUrl).toString() };
  }

  const hrefMatch = html.match(/href=["']([^"']*download\.asp[^"']*)["']/i);
  if (hrefMatch) {
    return { kind: 'url', url: new URL(hrefMatch[1], baseUrl).toString() };
  }

  const locMatch = html.match(/window\.location(?:\.href)?\s*=\s*["']([^"']+)["']/i);
  if (locMatch && /\.xml|download\.asp/i.test(locMatch[1])) {
    return { kind: 'url', url: new URL(locMatch[1], baseUrl).toString() };
  }

  return null;
}

async function downloadXmlFromLote(context, loteAbsoluteUrl, destPath) {
  const req = buildExecutarXmlRequest(loteAbsoluteUrl);
  const resp = await context.request.post(req.url, {
    multipart: req.multipart,
    headers: { referer: loteAbsoluteUrl },
    timeout: 120000,
  });

  if (!resp.ok()) {
    throw new Error(`POST prs0300f.asp falhou: HTTP ${resp.status()}`);
  }

  const html = await resp.text();
  const parsed = parseExecutarHtml(html, req.url);
  if (!parsed) {
    throw new Error('Resposta prs0300f.asp sem URL/XML reconhecivel');
  }

  if (parsed.kind === 'xml') {
    const buf = Buffer.from(parsed.xml, 'utf-8');
    if (!looksLikeXml(buf)) throw new Error('Conteudo inline nao parece XML TISS');
    require('fs').writeFileSync(destPath, buf);
    return destPath;
  }

  const fileResp = await context.request.get(parsed.url, {
    headers: { referer: loteAbsoluteUrl },
    timeout: 120000,
  });
  if (!fileResp.ok()) {
    throw new Error(`GET download.asp falhou: HTTP ${fileResp.status()} (${parsed.url})`);
  }

  const buf = Buffer.from(await fileResp.body());
  if (!looksLikeXml(buf)) {
    throw new Error('Arquivo baixado via download.asp nao parece XML TISS');
  }
  require('fs').writeFileSync(destPath, buf);
  return destPath;
}

function isExecutarXmlResponse(response) {
  if (response.status() !== 200) return false;
  return /prs0300f\.asp/i.test(response.url()) && /acao=executar/i.test(response.url());
}

module.exports = {
  parseLoteUrl,
  buildExecutarXmlRequest,
  looksLikeXml,
  parseExecutarHtml,
  isExecutarXmlResponse,
  downloadXmlFromLote,
};
