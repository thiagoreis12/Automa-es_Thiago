/**
 * Utilitarios de parsing do HTML do portal ASSIM (Cache CSP), para o fluxo HTTP.
 */

export interface ParsedForm {
  action: string;
  fields: Record<string, string>;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  if (!m) return undefined;
  return decodeEntities(m[1] ?? m[2] ?? m[3] ?? '');
}

/**
 * Extrai um form pelo atributo name, com todos os inputs (name -> value).
 * Inclui hidden/text/password/submit. Checkbox so entra se marcado (checked).
 */
export function parseForm(html: string, formName: string): ParsedForm | null {
  const nameEsc = formName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // O portal usa nome de form SEM aspas (ex.: <form name=login ...>); aceita as 3 formas.
  const openRe = new RegExp(
    `<form\\b[^>]*\\bname\\s*=\\s*(?:"${nameEsc}"|'${nameEsc}'|${nameEsc}(?=[\\s/>]))[^>]*>`,
    'i'
  );
  const openMatch = html.match(openRe);
  if (!openMatch || openMatch.index === undefined) return null;

  const start = openMatch.index + openMatch[0].length;
  const closeIdx = html.indexOf('</form', start);
  const block = closeIdx >= 0 ? html.slice(start, closeIdx) : html.slice(start);

  const action = attr(openMatch[0], 'action') || '';
  const fields: Record<string, string> = {};

  const inputRe = /<input\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = inputRe.exec(block)) !== null) {
    const tag = m[0];
    const name = attr(tag, 'name');
    if (!name) continue;
    const type = (attr(tag, 'type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      if (/\bchecked\b/i.test(tag)) fields[name] = attr(tag, 'value') || 'on';
      continue;
    }
    fields[name] = attr(tag, 'value') || '';
  }

  return { action, fields };
}

/**
 * Raspa os tokens de HyperEvent (por-sessao) do JS da tela de demonstrativo:
 *  - itemToken: usado por retornaDemonstrativoAnaliseConta(cred, protocolo)
 *  - listToken: usado pelo handler do botao Buscar (#btBscAlCt) para listar o mes
 */
export function extractAnaliseTokens(html: string): { itemToken?: string; listToken?: string } {
  const itemMatch = html.match(
    /retornaDemonstrativoAnaliseConta\s*\([^)]*\)\s*\{[\s\S]*?cspHttpServerMethod\('([^']+)'/
  );
  const listMatch = html.match(
    /#btBscAlCt['"]\s*\)\s*\.click\([\s\S]*?cspHttpServerMethod\('([^']+)'/
  );
  return { itemToken: itemMatch?.[1], listToken: listMatch?.[1] };
}

/**
 * Extrai o VALOR DE RETORNO de uma resposta do broker Cache (%CSP.Broker.cls).
 * O envelope do HyperEvent e linha a linha (CRLF):
 *   <linha header>\r\n  #R\r\n  \r\n  #OK\r\n  <VALOR>\r\n
 * O valor vem logo apos a linha "#OK" (ate a proxima linha que comece com '#').
 * Fallback: ultima linha nao-marcador (nao comeca com '#') e nao-header.
 */
export function extractBrokerReturn(responseText: string): string {
  const lines = responseText.split(/\r\n|\n/);
  const okIdx = lines.findIndex((l) => l.trim() === '#OK' || l.trim().startsWith('#O'));
  if (okIdx >= 0) {
    const parts: string[] = [];
    for (let i = okIdx + 1; i < lines.length; i++) {
      if (lines[i].startsWith('#')) break;
      parts.push(lines[i]);
    }
    return parts.join('').trim();
  }
  // Fallback: primeira linha e header; pega a ultima linha "de dado"
  const candidatas = lines.filter((l, i) => i > 0 && l && !l.startsWith('#'));
  return (candidatas[candidatas.length - 1] || '').trim();
}

export interface LinhaLista {
  protocolo: string;
  tipoGuia: string;
  numeroDemonstrativo: string;
  anoMes: string;
  lote: string;
  sequencial: string;
}

/**
 * Parseia a lista bruta de Analise que o broker devolve.
 * Formato por linha (separador '^'), campos separados por '#':
 *   protocolo # tipoGuia # numeroDemonstrativo # p # anoMes # (vazio) # lote # sequencial
 */
export function parseAnaliseList(raw: string): LinhaLista[] {
  const out: LinhaLista[] = [];
  if (!raw) return out;
  for (const linha of raw.split('^')) {
    if (!linha) continue;
    const d = linha.split('#');
    if (!d[0]) continue;
    out.push({
      protocolo: d[0] || '',
      tipoGuia: d[1] || '',
      numeroDemonstrativo: d[2] || '',
      anoMes: d[4] || '',
      lote: d[6] || '',
      sequencial: d[7] || '',
    });
  }
  return out;
}
