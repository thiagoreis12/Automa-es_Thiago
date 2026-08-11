/**
 * Utilitarios de parsing do HTML do portal Solus (Leve Saude), para o fluxo HTTP.
 */

export interface ParsedForm {
  action: string;
  fields: Record<string, string>;
}
export interface CongenereOpt {
  nome: string;
  value: string;
}
export interface Pagamento {
  idPagamento: string;
  vencimento: string;
  lote: string;
  credito: string;
  debito: string;
  glosas: string;
  liquido: string;
  dataPagamento: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&(?:eacute|Eacute);/g, 'e').replace(/&(?:ecirc);/g, 'e');
}
function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : undefined;
}

/** Extrai um form por name OU id, com inputs hidden/text/etc (name->value). */
export function parseForm(html: string, formNameOrId: string): ParsedForm | null {
  const esc = formNameOrId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const openRe = new RegExp(
    `<form\\b[^>]*\\b(?:name|id)\\s*=\\s*(?:"${esc}"|'${esc}'|${esc}(?=[\\s/>]))[^>]*>`,
    'i'
  );
  const open = html.match(openRe);
  if (!open || open.index === undefined) return null;
  const start = open.index + open[0].length;
  const closeIdx = html.indexOf('</form', start);
  const block = closeIdx >= 0 ? html.slice(start, closeIdx) : html.slice(start);
  const action = attr(open[0], 'action') || '';
  const fields: Record<string, string> = {};
  const inputRe = /<input\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = inputRe.exec(block)) !== null) {
    const name = attr(m[0], 'name');
    if (!name) continue;
    const type = (attr(m[0], 'type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      if (/\bchecked\b/i.test(m[0])) fields[name] = attr(m[0], 'value') || 'on';
      continue;
    }
    fields[name] = attr(m[0], 'value') || '';
  }
  return { action, fields };
}

/** Le o valor do hidden csrf_token (primeiro que aparecer). */
export function parseCsrfToken(html: string): string | null {
  const m = html.match(/name\s*=\s*["']?csrf_token["']?[^>]*\bvalue\s*=\s*["']([^"']+)["']/i)
    || html.match(/\bvalue\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']?csrf_token/i);
  return m ? m[1] : null;
}

/** Le as congeneres do <select name=congenere> (ignora a option sem value = "Todas"). */
export function parseCongeneres(html: string): CongenereOpt[] {
  const sel = html.match(/<select\b[^>]*\bname\s*=\s*["']?congenere["']?[^>]*>([\s\S]*?)<\/select>/i);
  if (!sel) return [];
  const out: CongenereOpt[] = [];
  const optRe = /<option\b[^>]*\bvalue\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi;
  let m: RegExpExecArray | null;
  while ((m = optRe.exec(sel[1])) !== null) {
    const value = m[1].trim();
    if (!value) continue; // "Todas as congeneres"
    out.push({ value, nome: decodeEntities(m[2].replace(/<[^>]*>/g, '').trim()) });
  }
  return out;
}

/**
 * Extrai um Pagamento por linha da tabela. A ancora e o onclick
 * demonstrativoPgtoXML('<id>') (assinatura confirmada ao vivo). As colunas de
 * texto sao lidas das <td> da MESMA linha (<tr>) que contem esse onclick.
 * dedupe por idPagamento.
 */
export function parsePagamentos(html: string): Pagamento[] {
  const out: Pagamento[] = [];
  const vistos = new Set<string>();
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let row: RegExpExecArray | null;
  while ((row = rowRe.exec(html)) !== null) {
    const rowHtml = row[1];
    const idM = rowHtml.match(/demonstrativoPgtoXML\(\s*['"](\d+)['"]/);
    if (!idM) continue;
    const idPagamento = idM[1];
    if (vistos.has(idPagamento)) continue;
    vistos.add(idPagamento);
    const cells = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
      decodeEntities(c[1].replace(/<[^>]*>/g, '').trim())
    );
    // Ordem confirmada: [check], Vencimento, Lote, Referencia, Credito, Debito, Glosas, Liquido, DataPagamento, [acoes]
    out.push({
      idPagamento,
      vencimento: cells[1] || '',
      lote: cells[2] || '',
      credito: cells[4] || '',
      debito: cells[5] || '',
      glosas: cells[6] || '',
      liquido: cells[7] || '',
      dataPagamento: cells[8] || '',
    });
  }
  return out;
}
