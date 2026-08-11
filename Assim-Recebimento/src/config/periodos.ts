import 'dotenv/config';

/**
 * Competencias (anoMes = YYYYMM) a varrer, lidas do .env:
 *   - PERIODO_INICIAL + PERIODO_FINAL (YYYYMM): varre mes a mes (inclusive).
 *   - PERIODO (YYYYMM): um mes so.
 *   - nada: usa o mes corrente.
 * Aceita tambem MM/YYYY por conveniencia.
 */

export interface PeriodoOverride {
  periodo?: string | null;
  inicio?: string | null;
  fim?: string | null;
}

export function normalizar(valor: string): string | null {
  const v = valor.trim();
  let m = v.match(/^(\d{4})(\d{2})$/); // YYYYMM
  if (m) return `${m[1]}${m[2]}`;
  m = v.match(/^(\d{2})\/(\d{4})$/); // MM/YYYY
  if (m) return `${m[2]}${m[1]}`;
  return null;
}

export function anoMesCorrente(): string {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Resolve um override (CLI ou resposta do menu) em lista de anoMes. [] se vazio. */
export function resolverOverride(ov: PeriodoOverride): string[] {
  const ini = ov.inicio ? normalizar(ov.inicio) : null;
  const fim = ov.fim ? normalizar(ov.fim) : null;
  const uni = ov.periodo ? normalizar(ov.periodo) : null;
  if (ini && fim) return rangeMeses(ini, fim);
  if (uni) return [uni];
  if (ini) return [ini];
  return [];
}

/**
 * Resolve os periodos com prioridade CLI > .env, indicando a fonte.
 * fonte 'nenhum' -> chamador decide (menu interativo ou mes corrente).
 */
export function resolverPeriodos(cli?: PeriodoOverride): { meses: string[]; fonte: 'cli' | 'env' | 'nenhum' } {
  if (cli) {
    const m = resolverOverride(cli);
    if (m.length) return { meses: m, fonte: 'cli' };
  }
  const env = resolverOverride({
    inicio: process.env.PERIODO_INICIAL,
    fim: process.env.PERIODO_FINAL,
    periodo: process.env.PERIODO,
  });
  if (env.length) return { meses: env, fonte: 'env' };
  return { meses: [], fonte: 'nenhum' };
}

/** Gera a lista YYYYMM de inicio a fim (inclusive). */
export function rangeMeses(inicio: string, fim: string): string[] {
  let ai = parseInt(inicio.slice(0, 4), 10);
  let mi = parseInt(inicio.slice(4, 6), 10);
  const af = parseInt(fim.slice(0, 4), 10);
  const mf = parseInt(fim.slice(4, 6), 10);

  const out: string[] = [];
  let guard = 0;
  while ((ai < af || (ai === af && mi <= mf)) && guard++ < 600) {
    out.push(`${ai}${String(mi).padStart(2, '0')}`);
    mi++;
    if (mi > 12) {
      mi = 1;
      ai++;
    }
  }
  return out;
}

export function getPeriodos(): string[] {
  const ini = process.env.PERIODO_INICIAL ? normalizar(process.env.PERIODO_INICIAL) : null;
  const fim = process.env.PERIODO_FINAL ? normalizar(process.env.PERIODO_FINAL) : null;

  if (ini && fim) return rangeMeses(ini, fim);
  if (ini) return [ini];

  const unico = process.env.PERIODO ? normalizar(process.env.PERIODO) : null;
  if (unico) return [unico];

  return [anoMesCorrente()];
}
