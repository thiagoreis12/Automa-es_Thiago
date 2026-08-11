import 'dotenv/config';
import { getArg } from '../utils/cli.js';

/** Normaliza data para AAAA-MM-DD. Aceita DD/MM/AAAA ou AAAA-MM-DD. */
export function normalizarData(v: string): string | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

function isoHoje(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoDiasAtras(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Periodo (dt_Inicial/dt_Final em AAAA-MM-DD). Prioridade:
 *   CLI --inicio/--fim  >  .env PERIODO_INICIAL/PERIODO_FINAL  >  ultimos 30 dias.
 */
export function getPeriodo(): { dtInicial: string; dtFinal: string } {
  const ci = getArg('inicio');
  const cf = getArg('fim');
  const ini = (ci && normalizarData(ci)) || (process.env.PERIODO_INICIAL && normalizarData(process.env.PERIODO_INICIAL)) || null;
  const fim = (cf && normalizarData(cf)) || (process.env.PERIODO_FINAL && normalizarData(process.env.PERIODO_FINAL)) || null;

  return {
    dtInicial: ini || isoDiasAtras(30),
    dtFinal: fim || isoHoje(),
  };
}
