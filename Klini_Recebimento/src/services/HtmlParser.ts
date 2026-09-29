/** Parsing do HTML do portal Klini (Struts, server-rendered). */
export interface ParsedForm { action: string; fields: Record<string, string>; }
export interface LinhaAnalise extends Record<string, string> { lote: string; protocolo: string; mesComp: string; tipoGuia: string; vlApresentado: string; vlLiberado: string; status: string; }
export interface LinhaPagamento extends Record<string, string> { lote: string; competencia: string; periodo: string; titulo: string; dtVencimento: string; vlLiquido: string; }
export interface PrestadorOpt { value: string; nome: string; }

export interface PrestadorConta { id: string; nome: string; }

export interface PdfAnaliseRef { protocolo: string; prestador: string; args: string; }
export interface XmlPagamentoRef { protocolo: string; pagPrestador: string; }

/**
 * Chamadas de PDF por guia na tela de analise: `montarRelatorioAnaliseConta(<protocolo>, <prest>, '<T>')`.
 * Retorna {protocolo (1o arg, p/ nome do arquivo), prestador (2o arg, nr_seq_prestador), args}.
 * Ignora a linha-template (1o arg nao-numerico). dedupe por protocolo.
 *
 * O `prestador` daqui e a UNICA fonte confiavel desse numero: os hidden nr_seq_prestador_<i> da
 * tela existem no carregamento limpo, mas SOMEM quando a analise e aberta depois do pagamento
 * (medido: qntCheckbox=8 e zero nr_seq_protocolo_<i>). O ZIP de "Baixar Selecionados" precisa dos
 * dois numeros, entao ele se monta a partir daqui, nao do DOM.
 */
export function parsePdfAnalise(html: string): PdfAnaliseRef[] {
  const out: PdfAnaliseRef[] = [];
  const seen = new Set<string>();
  const re = /montarRelatorioAnaliseConta\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const args = m[1].replace(/\s+/g, ' ').trim();
    const proto = (args.match(/^(\d+)/) || [])[1];
    if (!proto || seen.has(proto)) continue;
    seen.add(proto);
    const seg = (args.split(',')[1] || '').trim().replace(/['"]/g, '');
    out.push({ protocolo: proto, prestador: /^\d+$/.test(seg) ? seg : '', args });
  }
  return out;
}

/**
 * Prestadores da conta na tela de selecao POS-login (pls_montarDadosPrestador.action).
 * Cada prestador tem um `atualizaPrestador(<id>)`; o nome (ex.: "... Ltda") aparece na mesma
 * linha, ANTES do onclick. Extrai {id, nome} (nome = ultima razao social antes do onclick).
 */
export function parseSelecaoPrestadores(html: string): PrestadorConta[] {
  const out: PrestadorConta[] = [];
  const seen = new Set<string>();
  const re = /atualizaPrestador\(\s*(\d+)\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const win = decodeEntities(html.slice(Math.max(0, m.index - 1500), m.index).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
    const nomes = [...win.matchAll(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ&.\-/ ]{5,60}?(?:Ltda|LTDA|S\/A|S\.?A\.?|EIRELI|ME|MEI))\b/g)];
    out.push({ id, nome: nomes.length ? nomes[nomes.length - 1][1].trim() : `prestador-${id}` });
  }
  return out;
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ')
    .replace(/&ccedil;/g,'c').replace(/&(?:atilde|aacute|agrave|acirc|atilde);/g,'a').replace(/&(?:eacute|ecirc|egrave);/g,'e')
    .replace(/&(?:iacute);/g,'i').replace(/&(?:oacute|otilde|ocirc);/g,'o').replace(/&(?:uacute);/g,'u');
}
function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : undefined;
}
function cellText(td: string): string { return decodeEntities(td.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim()); }
function rowsOf(html: string): string[] { return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => m[1]); }
function cellsOf(rowHtml: string): string[] { return [...rowHtml.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => cellText(c[1])); }

export function parseForm(html: string, formNameOrId: string): ParsedForm | null {
  const esc = formNameOrId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const openRe = new RegExp(`<form\\b[^>]*\\b(?:name|id)\\s*=\\s*(?:"${esc}"|'${esc}'|${esc}(?=[\\s/>]))[^>]*>`, 'i');
  const open = html.match(openRe);
  if (!open || open.index === undefined) return null;
  const start = open.index + open[0].length;
  const closeIdx = html.indexOf('</form', start);
  const block = closeIdx >= 0 ? html.slice(start, closeIdx) : html.slice(start);
  const action = attr(open[0], 'action') || '';
  const fields: Record<string, string> = {};
  for (const m of block.matchAll(/<input\b[^>]*>/gi)) {
    const name = attr(m[0], 'name'); if (!name) continue;
    const type = (attr(m[0], 'type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') { if (/\bchecked\b/i.test(m[0])) fields[name] = attr(m[0], 'value') || 'on'; continue; }
    fields[name] = attr(m[0], 'value') || '';
  }
  return { action, fields };
}

/**
 * Parser header-driven: acha a tabela cujo cabecalho casa >=metade dos matchers, mapeia
 * rotulo->indice, e extrai as linhas de dados (cujo campo `chave` e numerico). dedupe por chave.
 */
function parseTabela<T extends Record<string, string>>(
  html: string, colMatchers: { [K in keyof T]: RegExp }, chave: keyof T
): T[] {
  const fields = Object.keys(colMatchers) as (keyof T)[];
  const rows = rowsOf(html);
  // 1) achar a linha de cabecalho (casa a maioria dos matchers)
  let headerIdx = -1, colIndex: Partial<Record<keyof T, number>> = {};
  for (let i = 0; i < rows.length; i++) {
    const cells = cellsOf(rows[i]);
    if (cells.length < 2) continue;
    const map: Partial<Record<keyof T, number>> = {};
    let hits = 0;
    for (const f of fields) { const idx = cells.findIndex(c => colMatchers[f].test(c)); if (idx >= 0 && map[f] === undefined) { map[f] = idx; hits++; } }
    if (hits >= Math.ceil(fields.length / 2)) { headerIdx = i; colIndex = map; break; }
  }
  if (headerIdx < 0) return [];
  // 2) extrair linhas de dados apos o cabecalho
  const out: T[] = []; const vistos = new Set<string>();
  const chaveIdx = colIndex[chave];
  if (chaveIdx === undefined) return [];
  const maxIdx = Math.max(...Object.values(colIndex).filter((v): v is number => v !== undefined));
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const cells = cellsOf(rows[i]);
    if (cells.length <= maxIdx) continue;            // linha curta (rodape/chrome) -> ignora
    const chaveVal = cells[chaveIdx] || '';
    if (!/^\d+$/.test(chaveVal)) continue;
    if (vistos.has(chaveVal)) continue;
    vistos.add(chaveVal);
    const obj = {} as T;
    for (const f of fields) { const idx = colIndex[f]; (obj[f] as string) = idx !== undefined ? (cells[idx] ?? '') : ''; }
    out.push(obj);
  }
  return out;
}

export function parseAnalise(html: string): LinhaAnalise[] {
  return parseTabela<LinhaAnalise>(html, {
    lote: /^lote$/i, protocolo: /^protocolo$/i, mesComp: /m[eê]s\s*comp/i, tipoGuia: /tipo\s*de\s*guia/i,
    vlApresentado: /apresent/i, vlLiberado: /liberad/i, status: /status/i,
  }, 'protocolo');
}
export function parsePagamento(html: string): LinhaPagamento[] {
  return parseTabela<LinhaPagamento>(html, {
    lote: /^lote$/i, competencia: /compet[eê]ncia/i, periodo: /per[ií]odo/i, titulo: /t[ií]tulo/i,
    dtVencimento: /venciment/i, vlLiquido: /l[ií]quido/i,
  }, 'lote');
}

/** Options do <select name="prestador"> do form de login (ignora value vazio). */
export function parsePrestadores(html: string): PrestadorOpt[] {
  const sel = html.match(/<select\b[^>]*\bname\s*=\s*["']?prestador["']?[^>]*>([\s\S]*?)<\/select>/i);
  if (!sel) return [];
  const out: PrestadorOpt[] = [];
  for (const m of sel[1].matchAll(/<option\b[^>]*\bvalue\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi)) {
    const value = m[1].trim(); if (!value) continue;
    out.push({ value, nome: decodeEntities(m[2].replace(/<[^>]*>/g, '').trim()) });
  }
  return out;
}

/**
 * Protocolos da tela (oculta) de download de XML do pagamento —
 * `pls_montarTelaDemonstrativoPagDownloadXml30100.action?nrSeqLote=<lote>&ieTipoDemonstrativo=7`.
 * Cada linha chama `downloadProtocolo('<nrSeqPagPrestador>', '<protocolo>', 7, 'N', 'C', '<ieFuncao>')`.
 *
 * O 3o argumento e o ieTipoDemonstrativo: 7 = pagamento, 8 = analise. Nao existe um tipo de
 * recurso de glosa — por isso a linha de recurso passa pelo 7 e volta vazia (ver extrairXmlPagamento).
 * A ultima chamada da tela e o botao "baixar tudo" (`downloadProtocolo('', 0, 7, 'S', '', '')`),
 * que o filtro de \d+ ja descarta: ele exige NR_SEQ_PRESTADOR, que vem vazio, e o servidor recusa.
 */
export function parseRefsXmlPagamento(html: string): XmlPagamentoRef[] {
  const out: XmlPagamentoRef[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/downloadProtocolo\('(\d+)',\s*'(\d+)',\s*7,/g)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    out.push({ pagPrestador: m[1], protocolo: m[2] });
  }
  return out;
}
