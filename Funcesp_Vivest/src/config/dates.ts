export interface DateRange {
  initial: string;
  final: string;
}

export interface Competencia {
  mes: number;
  ano: number;
  /** Primeiro dia do mes no formato DD/MM/YYYY */
  data: string;
  /** Rotulo MM/YYYY */
  label: string;
}

export type DateMode = 'today' | 'custom';

function formatDate(day: number, month: number, year: number): string {
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

function ultimoDiaDoMes(mes: number, ano: number): number {
  return new Date(ano, mes, 0).getDate();
}

export function getDateMode(): DateMode {
  return process.env.DATE_MODE?.toLowerCase() === 'custom' ? 'custom' : 'today';
}

export function getDateRange(): DateRange {
  const today = new Date();
  const hoje = formatDate(today.getDate(), today.getMonth() + 1, today.getFullYear());

  if (getDateMode() === 'custom') {
    return {
      initial: process.env.DATE_INITIAL || hoje,
      final: process.env.DATE_FINAL || hoje,
    };
  }

  return { initial: hoje, final: hoje };
}

/** Lista competencias (mes a mes) entre DATE_INITIAL e DATE_FINAL. */
export function getMonthlyCompetencias(): Competencia[] {
  const { initial, final } = getDateRange();
  const [iniDia, iniMes, iniAno] = initial.split('/').map((n) => parseInt(n, 10));
  const [fimDia, fimMes, fimAno] = final.split('/').map((n) => parseInt(n, 10));

  const competencias: Competencia[] = [];
  let mes = iniMes;
  let ano = iniAno;

  while (ano < fimAno || (ano === fimAno && mes <= fimMes)) {
    competencias.push({
      mes,
      ano,
      data: formatDate(1, mes, ano),
      label: `${String(mes).padStart(2, '0')}/${ano}`,
    });

    mes++;
    if (mes > 12) {
      mes = 1;
      ano++;
    }
  }

  return competencias;
}

export function getMonthlySearchRanges(): DateRange[] {
  return getMonthlyCompetencias().map((c) => ({
    initial: c.data,
    final: formatDate(ultimoDiaDoMes(c.mes, c.ano), c.mes, c.ano),
  }));
}
