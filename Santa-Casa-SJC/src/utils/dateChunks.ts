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

/**
 * Fatia um periodo em janelas de 1 mes-calendario cada.
 * O filtro do Extrato de Pagamento (TOTVS Autorizador) trabalha por competencia:
 * janelas que cruzam a virada do mes trazem a mesma competencia repetida.
 * Consultar mes a mes = cada competencia aparece uma unica vez.
 */
export function fatiarPorMes(inicioBr: string, fimBr: string): JanelaDatas[] {
  const ini = parseBr(inicioBr);
  const fim = parseBr(fimBr);
  const out: JanelaDatas[] = [];

  let y = ini.getFullYear();
  let m = ini.getMonth(); // 0-based
  let primeiro = true;

  while (y < fim.getFullYear() || (y === fim.getFullYear() && m <= fim.getMonth())) {
    const ultimoDiaDoMes = new Date(y, m + 1, 0).getDate();
    const diaIni = primeiro ? ini.getDate() : 1;
    const ehUltimoMes = y === fim.getFullYear() && m === fim.getMonth();
    const diaFim = ehUltimoMes ? Math.min(fim.getDate(), ultimoDiaDoMes) : ultimoDiaDoMes;

    out.push({ inicio: fmtBr(new Date(y, m, diaIni)), fim: fmtBr(new Date(y, m, diaFim)) });

    primeiro = false;
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return out;
}
