/**
 * Configuracao de datas para busca
 */

export type DateMode = 'today' | 'custom';

/**
 * Retorna o modo de data configurado
 */
export function getDateMode(): DateMode {
  const mode = process.env.DATE_MODE?.toLowerCase();
  return mode === 'custom' ? 'custom' : 'today';
}

/**
 * Formata data no padrao DD/MM/YYYY
 */
function formatDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Retorna as datas de busca baseado no modo configurado
 */
export function getSearchDates(): { initial: string; final: string } {
  const mode = getDateMode();

  if (mode === 'custom') {
    const initial = process.env.DATE_INITIAL || '';
    const final = process.env.DATE_FINAL || '';

    if (!initial || !final) {
      throw new Error('DATE_MODE=custom requer DATE_INITIAL e DATE_FINAL no .env');
    }

    return { initial, final };
  }

  // Modo today: usa data atual para ambos
  const today = formatDate(new Date());
  return { initial: today, final: today };
}

/**
 * Parseia DD/MM/YYYY em { dia, mes, ano }
 */
function parseDate(dateStr: string): { dia: number; mes: number; ano: number } {
  const [dia, mes, ano] = dateStr.split('/').map((n) => parseInt(n, 10));
  return { dia, mes, ano };
}

/**
 * Retorna o ultimo dia do mes (mes 1-12)
 */
function ultimoDiaDoMes(mes: number, ano: number): number {
  // new Date(ano, mes, 0) => ultimo dia do mes anterior a (mes+1), ou seja, do mes informado
  return new Date(ano, mes, 0).getDate();
}

/**
 * Fatia o periodo de busca (DATE_INITIAL a DATE_FINAL) em intervalos por MES
 * fechado. O portal Bradesco trava o filtro da Analise de Conta Medica por mes:
 * so aceita buscar dentro de um unico mes por vez.
 *
 * Ex.: 01/01/2026 a 30/06/2026 =>
 *   [01/01-31/01], [01/02-28/02], [01/03-31/03], [01/04-30/04], [01/05-31/05], [01/06-30/06]
 *
 * O primeiro mes comeca no dia de DATE_INITIAL; o ultimo termina no dia de
 * DATE_FINAL; meses intermediarios sao integrais (dia 1 ao ultimo dia).
 * Retorna [] se DATE_FINAL for anterior a DATE_INITIAL.
 */
export function getMonthlySearchRanges(): Array<{ initial: string; final: string }> {
  const { initial, final } = getSearchDates();
  const ini = parseDate(initial);
  const fim = parseDate(final);

  const ranges: Array<{ initial: string; final: string }> = [];

  let mes = ini.mes;
  let ano = ini.ano;

  while (ano < fim.ano || (ano === fim.ano && mes <= fim.mes)) {
    const ehPrimeiro = mes === ini.mes && ano === ini.ano;
    const ehUltimo = mes === fim.mes && ano === fim.ano;

    const diaIni = ehPrimeiro ? ini.dia : 1;
    const diaFim = ehUltimo ? fim.dia : ultimoDiaDoMes(mes, ano);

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
