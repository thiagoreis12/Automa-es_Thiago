import { writeFileSync, existsSync, mkdirSync } from 'fs';
import path from 'path';
import type { LinhaAnalise, LinhaPagamento } from './HtmlParser.js';

export interface Falha { acesso: string; prestador: string; tipo: 'analise' | 'pagamento' | 'pdf'; motivo: string; }
const esc = (s: string) => (s ?? '').replace(/[;\r\n]+/g, ' ').trim();
function escrever(destDir: string, nome: string, header: string, linhas: string[]): string {
  if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
  const file = path.join(destDir, nome);
  writeFileSync(file, [header, ...linhas].join('\r\n') + '\r\n', 'latin1');
  return file;
}
export function escreverCsvAnalise(linhas: LinhaAnalise[], destDir: string): string {
  return escrever(destDir, 'analise.csv', 'lote;protocolo;mesComp;tipoGuia;vlApresentado;vlLiberado;status',
    linhas.map(l => [l.lote,l.protocolo,l.mesComp,l.tipoGuia,l.vlApresentado,l.vlLiberado,l.status].map(esc).join(';')));
}
export function escreverCsvPagamento(linhas: LinhaPagamento[], destDir: string): string {
  return escrever(destDir, 'pagamento.csv', 'lote;competencia;periodo;titulo;dtVencimento;vlLiquido',
    linhas.map(l => [l.lote,l.competencia,l.periodo,l.titulo,l.dtVencimento,l.vlLiquido].map(esc).join(';')));
}
export function escreverRelatorioFalhas(falhas: Falha[], destDir: string): string {
  return escrever(destDir, 'relatorio-falhas.csv', 'acesso;prestador;tipo;motivo',
    falhas.map(f => [f.acesso,f.prestador,f.tipo,f.motivo].map(esc).join(';')));
}
