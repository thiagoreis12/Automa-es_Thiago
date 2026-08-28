/**
 * Configuracao de periodo para busca
 *
 * PERIODO=AUTO       → usa o mes atual (default)
 * PERIODO=MM/YYYY    → um mes customizado (ex: 02/2026)
 *
 * Intervalo (varre mes a mes) — tem prioridade quando ambos estao setados:
 * PERIODO_INICIAL=MM/YYYY + PERIODO_FINAL=MM/YYYY  (ex: 01/2026 a 06/2026)
 */

export interface Periodo {
  mes: number;
  ano: number;
  competencia: string; // formato YYYYMM
  display: string; // formato MM/YYYY
}

/** Monta um Periodo a partir de mes/ano. */
function montarPeriodo(mes: number, ano: number): Periodo {
  return {
    mes,
    ano,
    competencia: `${ano}${String(mes).padStart(2, '0')}`,
    display: `${String(mes).padStart(2, '0')}/${ano}`,
  };
}

/** Faz parse de "MM/YYYY" -> {mes, ano} (lanca se invalido). */
function parseMesAno(str: string): { mes: number; ano: number } {
  const parts = str.trim().split('/');
  if (parts.length !== 2) {
    throw new Error(`Periodo deve ser MM/YYYY (ex: 05/2025), recebido: "${str}"`);
  }
  const mes = parseInt(parts[0], 10);
  const ano = parseInt(parts[1], 10);
  if (isNaN(mes) || isNaN(ano) || mes < 1 || mes > 12 || parts[1].length !== 4 || ano < 2000 || ano > 2100) {
    throw new Error(`Periodo invalido "${str}". Use MM/YYYY (ex: 05/2025)`);
  }
  return { mes, ano };
}

/**
 * Retorna o periodo configurado no .env
 * PERIODO=AUTO (ou vazio) → mes atual
 * PERIODO=MM/YYYY → periodo customizado
 */
export function getPeriodo(): Periodo {
  const periodoStr = (process.env.PERIODO || '').trim();

  if (!periodoStr || periodoStr.toUpperCase() === 'AUTO') {
    // Mes atual
    const now = new Date();
    const mes = now.getMonth() + 1;
    const ano = now.getFullYear();
    return {
      mes,
      ano,
      competencia: `${ano}${String(mes).padStart(2, '0')}`,
      display: `${String(mes).padStart(2, '0')}/${ano}`
    };
  }

  // Parse MM/YYYY
  const parts = periodoStr.split('/');
  if (parts.length !== 2) {
    throw new Error('PERIODO deve ser AUTO ou formato MM/YYYY (ex: 05/2025)');
  }

  const mes = parseInt(parts[0], 10);
  const ano = parseInt(parts[1], 10);

  if (isNaN(mes) || isNaN(ano) || mes < 1 || mes > 12) {
    throw new Error('PERIODO invalido. Use AUTO ou formato MM/YYYY (ex: 05/2025)');
  }

  return {
    mes,
    ano,
    competencia: `${ano}${String(mes).padStart(2, '0')}`,
    display: periodoStr
  };
}

/**
 * Retorna a lista de periodos a processar, VARRENDO MES A MES.
 *
 * - Se PERIODO_INICIAL e PERIODO_FINAL (MM/YYYY) estao setados, retorna um
 *   Periodo por mes do intervalo (inclusive). Ex.: 01/2026 a 06/2026 -> 6 meses.
 * - Caso contrario, retorna [getPeriodo()] (AUTO = mes atual, ou PERIODO=MM/YYYY).
 */
export function getPeriodos(): Periodo[] {
  const iniStr = (process.env.PERIODO_INICIAL || '').trim();
  const fimStr = (process.env.PERIODO_FINAL || '').trim();

  if (!iniStr || !fimStr) {
    return [getPeriodo()];
  }

  const ini = parseMesAno(iniStr);
  const fim = parseMesAno(fimStr);

  if (ini.ano > fim.ano || (ini.ano === fim.ano && ini.mes > fim.mes)) {
    throw new Error(`PERIODO_INICIAL (${iniStr}) e posterior a PERIODO_FINAL (${fimStr})`);
  }

  const periodos: Periodo[] = [];
  let mes = ini.mes;
  let ano = ini.ano;
  while (ano < fim.ano || (ano === fim.ano && mes <= fim.mes)) {
    periodos.push(montarPeriodo(mes, ano));
    mes++;
    if (mes > 12) {
      mes = 1;
      ano++;
    }
  }

  return periodos;
}
