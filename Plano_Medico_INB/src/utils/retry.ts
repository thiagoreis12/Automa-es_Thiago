import { logger } from './logger.js';

export function sanitizeForFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '_').replace(/\s+/g, '-').slice(0, 120);
}

export async function retry<T>(
  fn: () => Promise<T>,
  opts: { maxAttempts?: number; delayMs?: number; context?: string } = {}
): Promise<T> {
  const maxAttempts = opts.maxAttempts ?? 3;
  const delayMs = opts.delayMs ?? 2000;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        logger.warn(`${opts.context || 'retry'} tentativa ${attempt}/${maxAttempts} falhou: ${err}`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastError;
}

/** MM/YYYY -> Date (primeiro dia do mes) */
export function parseCompetencia(comp: string): Date | null {
  const m = comp.trim().match(/^(\d{2})\/(\d{4})$/);
  if (!m) return null;
  return new Date(parseInt(m[2], 10), parseInt(m[1], 10) - 1, 1);
}

/** dd/mm/yyyy ou MM/YYYY */
export function parseDataBr(val: string): Date | null {
  const v = val.trim();
  const m1 = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m1) return new Date(parseInt(m1[3], 10), parseInt(m1[2], 10) - 1, parseInt(m1[1], 10));
  return parseCompetencia(v);
}

export function referenciaNoPeriodo(
  row: { competencia: string; dataPagamento: string; dataSolicitacao: string },
  inicio: string,
  fim: string
): boolean {
  const di = parseCompetencia(inicio);
  const df = parseCompetencia(fim);
  if (!di || !df) return true;

  const refs = [row.competencia, row.dataPagamento, row.dataSolicitacao.split(' ')[0]].filter(Boolean);
  for (const ref of refs) {
    const d = parseDataBr(ref);
    if (!d) continue;
    const comp = new Date(d.getFullYear(), d.getMonth(), 1);
    if (comp >= di && comp <= df) return true;
  }
  return refs.length === 0;
}

export function formatCompetenciaFilename(comp: string): string {
  return comp.replace('/', '-');
}
