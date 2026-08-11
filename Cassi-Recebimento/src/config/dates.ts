export interface DateRange {
  initial: string;
  final: string;
}

export type DateMode = 'today' | 'custom';

function formatDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function getToday(): string {
  return formatDate(new Date());
}

export function getDateMode(): DateMode {
  const mode = process.env.DATE_MODE?.toLowerCase();
  return mode === 'custom' ? 'custom' : 'today';
}

export function getDateRange(): DateRange {
  const mode = getDateMode();

  if (mode === 'custom') {
    return {
      initial: process.env.DATE_INITIAL || getToday(),
      final: process.env.DATE_FINAL || getToday(),
    };
  }

  const today = getToday();
  return {
    initial: today,
    final: today,
  };
}

/**
 * Retorna o ultimo dia do mes (mes 1-12).
 */
function ultimoDiaDoMes(mes: number, ano: number): number {
  return new Date(ano, mes, 0).getDate();
}

/**
 * Fatia o periodo de busca (DATE_INITIAL a DATE_FINAL) em intervalos por MES
 * fechado. O portal Cassi limita o filtro por periodo (buscas longas, ex.:
 * 6 meses, voltam vazias), entao varremos mes a mes e agregamos.
 *
 * Ex.: 01/01/2026 a 30/06/2026 =>
 *   [01/01-31/01], [01/02-28/02], [01/03-31/03], [01/04-30/04], [01/05-31/05], [01/06-30/06]
 *
 * O primeiro mes comeca no dia de DATE_INITIAL; o ultimo termina no dia de
 * DATE_FINAL; meses intermediarios sao integrais. Retorna [] se DATE_FINAL for
 * anterior a DATE_INITIAL. No modo "today" retorna um unico intervalo do dia.
 */
export function getMonthlySearchRanges(): DateRange[] {
  const { initial, final } = getDateRange();
  const ini = initial.split('/').map((n) => parseInt(n, 10)); // [dia, mes, ano]
  const fim = final.split('/').map((n) => parseInt(n, 10));
  const [iniDia, iniMes, iniAno] = ini;
  const [fimDia, fimMes, fimAno] = fim;

  const ranges: DateRange[] = [];
  let mes = iniMes;
  let ano = iniAno;

  while (ano < fimAno || (ano === fimAno && mes <= fimMes)) {
    const ehPrimeiro = mes === iniMes && ano === iniAno;
    const ehUltimo = mes === fimMes && ano === fimAno;

    const diaIni = ehPrimeiro ? iniDia : 1;
    const diaFim = ehUltimo ? fimDia : ultimoDiaDoMes(mes, ano);

    const mm = String(mes).padStart(2, '0');
    ranges.push({
      initial: `${String(diaIni).padStart(2, '0')}/${mm}/${ano}`,
      final: `${String(diaFim).padStart(2, '0')}/${mm}/${ano}`,
    });

    mes++;
    if (mes > 12) {
      mes = 1;
      ano++;
    }
  }

  return ranges;
}

export function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;

  // DD/MM/YYYY
  if (dateStr.includes('/')) {
    const [day, month, year] = dateStr.split('/');
    return new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
  }

  // YYYY-MM-DD
  if (dateStr.includes('-')) {
    return new Date(dateStr);
  }

  return null;
}
