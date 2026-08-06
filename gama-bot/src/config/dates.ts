import { dateRangeConfig } from './index.js';

export interface MesAno {
  mes: string; // sempre com 2 digitos, ex: "01"
  ano: string; // 4 digitos, ex: "2026"
  label: string; // "01/2026", igual ao texto exibido no link mes-ano-ref
}

function parseMesAno(value: string): { mes: number; ano: number } {
  const [mes, ano] = value.split('/').map((v) => Number(v));
  if (!mes || !ano || mes < 1 || mes > 12) {
    throw new Error(`Data invalida "${value}". Use o formato MM/YYYY.`);
  }
  return { mes, ano };
}

/**
 * Gera a lista de meses/anos entre `initial` e `final` (inclusive),
 * na ordem cronologica. Ex.: 01/2026 -> 06/2026 gera 6 itens.
 */
export function buildMonthRange(
  initial: string = dateRangeConfig.initial,
  final: string = dateRangeConfig.final
): MesAno[] {
  const start = parseMesAno(initial);
  const end = parseMesAno(final);

  const result: MesAno[] = [];
  let { mes, ano } = start;

  while (ano < end.ano || (ano === end.ano && mes <= end.mes)) {
    const mesStr = String(mes).padStart(2, '0');
    result.push({ mes: mesStr, ano: String(ano), label: `${mesStr}/${ano}` });

    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
  }

  if (result.length === 0) {
    throw new Error(
      `Intervalo invalido: ${initial} e posterior a ${final}. Verifique DATE_INITIAL/DATE_FINAL.`
    );
  }

  return result;
}
