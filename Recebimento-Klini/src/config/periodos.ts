import 'dotenv/config';
export interface Competencia { mesIni: string; mesFim: string; deData: string; ateData: string; }

export function normalizarCompetencia(v: string): string | null {
  const s = (v || '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) { const mm = m[1].padStart(2, '0'); return +mm >= 1 && +mm <= 12 ? `${mm}/${m[2]}` : null; }
  m = s.match(/^(\d{4})-(\d{2})$/);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? `${m[2]}/${m[1]}` : null;
  return null;
}
function ultimoDia(mesAAAA: string): string {
  const [mm, aaaa] = mesAAAA.split('/').map(Number);
  const d = new Date(aaaa, mm, 0).getDate();
  return `${String(d).padStart(2, '0')}/${String(mm).padStart(2, '0')}/${aaaa}`;
}
function comp(mesIni: string, mesFim: string): Competencia {
  return { mesIni, mesFim, deData: `01/${mesIni}`, ateData: ultimoDia(mesFim) };
}
export function getCompetencia(cli?: { competencia?: string; de?: string; ate?: string }): Competencia {
  const u = cli?.competencia ? normalizarCompetencia(cli.competencia) : null;
  if (u) return comp(u, u);
  const d = cli?.de ? normalizarCompetencia(cli.de) : null;
  const a = cli?.ate ? normalizarCompetencia(cli.ate) : null;
  if (d && a) return comp(d, a);
  const eu = process.env.COMPETENCIA ? normalizarCompetencia(process.env.COMPETENCIA) : null;
  if (eu) return comp(eu, eu);
  const ed = process.env.COMP_DE ? normalizarCompetencia(process.env.COMP_DE) : null;
  const ea = process.env.COMP_ATE ? normalizarCompetencia(process.env.COMP_ATE) : null;
  if (ed && ea) return comp(ed, ea);
  const h = new Date();
  const mes = `${String(h.getMonth() + 1).padStart(2, '0')}/${h.getFullYear()}`;
  return comp(mes, mes);
}
export function slugCompetencia(c: Competencia): string {
  const s = (m: string) => m.replace('/', '-');
  return c.mesIni === c.mesFim ? s(c.mesIni) : `${s(c.mesIni)}_a_${s(c.mesFim)}`;
}
