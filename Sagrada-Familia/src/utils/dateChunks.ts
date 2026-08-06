/** Fatia um periodo DD/MM/AAAA..DD/MM/AAAA em janelas de ate maxDias (portal limita ~90). */
export interface JanelaDatas {
  inicio: string;
  fim: string;
}

function parseBr(s: string): Date {
  const [d, m, y] = s.split('/').map(Number);
  return new Date(y, m - 1, d);
}

function fmtBr(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function fatiarPeriodo(inicioBr: string, fimBr: string, maxDias = 90): JanelaDatas[] {
  const out: JanelaDatas[] = [];
  let cur = parseBr(inicioBr);
  const end = parseBr(fimBr);
  while (cur <= end) {
    const chunkEnd = new Date(cur);
    chunkEnd.setDate(chunkEnd.getDate() + maxDias - 1);
    const fimChunk = chunkEnd > end ? end : chunkEnd;
    out.push({ inicio: fmtBr(cur), fim: fmtBr(fimChunk) });
    const next = new Date(fimChunk);
    next.setDate(next.getDate() + 1);
    cur = next;
  }
  return out;
}

export function slugPeriodo(inicio: string, fim: string): string {
  const s = (d: string) => d.replace(/\//g, '-');
  return `${s(inicio)}_a_${s(fim)}`;
}
