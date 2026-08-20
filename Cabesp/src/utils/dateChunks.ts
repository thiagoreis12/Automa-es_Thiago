/** Fatia um periodo DD/MM/AAAA..DD/MM/AAAA em janelas de ate maxDias. */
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

/** Janela rolante do portal Cabesp (~3 meses a partir de hoje). */
export function limitePortalCabesp(diasJanela = parseInt(process.env.CABESP_JANELA_DIAS || '90', 10)): {
  min: Date;
  max: Date;
} {
  const max = new Date();
  max.setHours(0, 0, 0, 0);
  const min = new Date(max);
  min.setDate(min.getDate() - diasJanela + 1);
  return { min, max };
}

export interface PeriodoPortalAjustado {
  janelas: JanelaDatas[];
  avisos: string[];
}

/**
 * Fatia o periodo em meses dentro da janela permitida pelo portal.
 * Cada POST usa DataInicial >= minPortal — evita busca "zerada" quando o inicio e anterior ao limite.
 */
export function fatiarPeriodoMensalNoPortal(
  inicioBr: string,
  fimBr: string,
  diasJanela?: number
): PeriodoPortalAjustado {
  const avisos: string[] = [];
  const { min, max } = limitePortalCabesp(diasJanela);
  const reqIni = parseBr(inicioBr);
  const reqFim = parseBr(fimBr);

  if (reqFim < min) {
    avisos.push(
      `Periodo ${inicioBr}-${fimBr} esta antes da janela do portal (${fmtBr(min)}-${fmtBr(max)}). Nada disponivel via portal.`
    );
    return { janelas: [], avisos };
  }

  if (reqIni < min) {
    avisos.push(
      `Parte do periodo (${inicioBr}-${fmtBr(new Date(min.getTime() - 86400000))}) esta fora da janela do portal — consultando a partir de ${fmtBr(min)}.`
    );
  }

  const effIni = reqIni < min ? min : reqIni;
  const effFim = reqFim > max ? max : reqFim;
  const janelas: JanelaDatas[] = [];

  let cur = new Date(effIni.getFullYear(), effIni.getMonth(), 1);
  while (cur <= effFim) {
    const monthStart = new Date(cur.getFullYear(), cur.getMonth(), 1);
    const monthEnd = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
    const chunkIni = monthStart < effIni ? effIni : monthStart;
    const chunkFim = monthEnd > effFim ? effFim : monthEnd;
    if (chunkIni <= chunkFim) {
      janelas.push({ inicio: fmtBr(chunkIni), fim: fmtBr(chunkFim) });
    }
    cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
  }

  return { janelas, avisos };
}
