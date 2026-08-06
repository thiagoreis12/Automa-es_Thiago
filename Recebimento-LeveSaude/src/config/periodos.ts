import 'dotenv/config';

/** Normaliza 'DD/MM/AAAA' ou 'AAAA-MM-DD' para 'DD/MM/AAAA'. null se invalido. */
export function normalizarData(v: string): string | null {
  const s = (v || '').trim();
  let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); // DD/MM/AAAA
  if (m) return `${m[1]}/${m[2]}/${m[3]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); // AAAA-MM-DD
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return null;
}

function ddmmaaaa(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Periodo em DD/MM/AAAA. Prioridade: CLI > .env (PERIODO_INICIAL/FINAL) > ultimos 30 dias. */
export function getPeriodo(cli?: { inicio?: string; fim?: string }): { dtInicial: string; dtFinal: string } {
  const ci = cli?.inicio ? normalizarData(cli.inicio) : null;
  const cf = cli?.fim ? normalizarData(cli.fim) : null;
  if (ci && cf) return { dtInicial: ci, dtFinal: cf };

  const ei = process.env.PERIODO_INICIAL ? normalizarData(process.env.PERIODO_INICIAL) : null;
  const ef = process.env.PERIODO_FINAL ? normalizarData(process.env.PERIODO_FINAL) : null;
  if (ei && ef) return { dtInicial: ei, dtFinal: ef };

  const hoje = new Date();
  const trintaDiasAtras = new Date(hoje.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { dtInicial: ddmmaaaa(trintaDiasAtras), dtFinal: ddmmaaaa(hoje) };
}

/** 'DD/MM/AAAA','DD/MM/AAAA' -> 'DD-MM-AAAA_a_DD-MM-AAAA' (nome de pasta). */
export function slugPeriodo(dtInicial: string, dtFinal: string): string {
  const s = (d: string) => d.replace(/\//g, '-');
  return `${s(dtInicial)}_a_${s(dtFinal)}`;
}

function parseDDMMAAAA(d: string): Date {
  const [dd, mm, aaaa] = d.split('/').map(Number);
  return new Date(aaaa, mm - 1, dd);
}

/**
 * Fatia [dtInicial, dtFinal] (DD/MM/AAAA) em blocos mensais (DD/MM/AAAA cada).
 * O portal Leve Saude so retorna as primeiras ~10 linhas por consulta — pedir o
 * intervalo inteiro de uma vez faz perder pagamentos fora dessa janela. Buscar
 * mes a mes mantem cada consulta abaixo do limite (mesmo padrao dos outros bots).
 */
export function getMonthlyRanges(dtInicial: string, dtFinal: string): { dtInicial: string; dtFinal: string }[] {
  const ini = parseDDMMAAAA(dtInicial);
  const fim = parseDDMMAAAA(dtFinal);
  const ranges: { dtInicial: string; dtFinal: string }[] = [];

  let ano = ini.getFullYear();
  let mes = ini.getMonth();
  while (ano < fim.getFullYear() || (ano === fim.getFullYear() && mes <= fim.getMonth())) {
    const inicioMes = new Date(ano, mes, 1);
    const fimMes = new Date(ano, mes + 1, 0);
    const de = inicioMes < ini ? ini : inicioMes;
    const ate = fimMes > fim ? fim : fimMes;
    ranges.push({ dtInicial: ddmmaaaa(de), dtFinal: ddmmaaaa(ate) });
    mes++;
    if (mes > 11) { mes = 0; ano++; }
  }
  return ranges;
}
