/**
 * Configuracao de competencias para Demonstrativo de Pagamento
 *
 * Single Responsibility: Gerencia apenas configuracoes de competencias
 */

import { getSearchDates, getDateMode } from './dates.js';

export type Quinzena = '1' | '2';

export interface Competencia {
  mes: number;
  ano: number;
  formatted: string; // Ex: "01/2025"
}

/**
 * Parseia uma data DD/MM/YYYY e retorna mes e ano
 */
function parseDateToCompetencia(dateStr: string): { mes: number; ano: number } {
  const parts = dateStr.split('/');
  const mes = parseInt(parts[1], 10);
  const ano = parseInt(parts[2], 10);
  return { mes, ano };
}

/**
 * Retorna a competencia inicial baseada no DATE_INITIAL do .env
 */
export function getCompetenciaInicial(): Competencia {
  const mode = getDateMode();

  if (mode === 'custom') {
    const { initial } = getSearchDates();
    const { mes, ano } = parseDateToCompetencia(initial);
    return { mes, ano, formatted: `${String(mes).padStart(2, '0')}/${ano}` };
  }

  // Modo today: mes atual
  const now = new Date();
  const mes = now.getMonth() + 1;
  const ano = now.getFullYear();
  return { mes, ano, formatted: `${String(mes).padStart(2, '0')}/${ano}` };
}

/**
 * Retorna a competencia final baseada no DATE_FINAL do .env
 *
 * Em modo custom, deriva a competencia (MM/YYYY) da DATE_FINAL — assim o
 * periodo do demonstrativo respeita o mesmo intervalo da conta medica.
 * Em modo today, usa o mes atual.
 */
export function getCompetenciaFinal(): Competencia {
  const mode = getDateMode();

  if (mode === 'custom') {
    const { final } = getSearchDates();
    const { mes, ano } = parseDateToCompetencia(final);
    return { mes, ano, formatted: `${String(mes).padStart(2, '0')}/${ano}` };
  }

  // Modo today: mes atual
  const now = new Date();
  const mes = now.getMonth() + 1;
  const ano = now.getFullYear();
  return { mes, ano, formatted: `${String(mes).padStart(2, '0')}/${ano}` };
}

/**
 * Gera lista de todas as competencias entre inicial e final
 */
export function getCompetenciasRange(): Competencia[] {
  const inicial = getCompetenciaInicial();
  const final = getCompetenciaFinal();
  const competencias: Competencia[] = [];

  let currentMes = inicial.mes;
  let currentAno = inicial.ano;

  while (
    currentAno < final.ano ||
    (currentAno === final.ano && currentMes <= final.mes)
  ) {
    competencias.push({
      mes: currentMes,
      ano: currentAno,
      formatted: `${String(currentMes).padStart(2, '0')}/${currentAno}`
    });

    currentMes++;
    if (currentMes > 12) {
      currentMes = 1;
      currentAno++;
    }
  }

  return competencias;
}

/**
 * Retorna todas as quinzenas disponiveis
 */
export function getQuinzenas(): Quinzena[] {
  return ['1', '2'];
}

/**
 * Formata competencia para exibicao (ex: "Janeiro/2025")
 */
export function formatCompetenciaDisplay(competencia: Competencia): string {
  const meses = [
    'Janeiro', 'Fevereiro', 'Marco', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  return `${meses[competencia.mes - 1]}/${competencia.ano}`;
}
