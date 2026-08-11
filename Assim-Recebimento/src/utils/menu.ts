import readline from 'readline';
import type { Company } from '../config/companies.js';
import type { PeriodoOverride } from '../config/periodos.js';

function pergunta(texto: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(texto, (r) => { rl.close(); resolve(r); }));
}

/**
 * Menu interativo de selecao de prestador. Retorna:
 *  - o id da empresa escolhida
 *  - '--all' para todas
 *  - null se a escolha for invalida/cancelada
 */
export async function selecionarPrestador(companies: Company[]): Promise<string | null> {
  console.log('\nSelecione o prestador (Assim):\n');
  companies.forEach((c, i) => {
    console.log(`  ${String(i + 1).padStart(2)}) ${c.name}  [credenciado ${c.credenciado}]`);
  });
  console.log(`  ${String(companies.length + 1).padStart(2)}) TODOS`);
  console.log(`   0) Cancelar\n`);

  const resposta = await pergunta('Numero: ');

  const n = parseInt(resposta.trim(), 10);
  if (n === 0 || Number.isNaN(n)) return null;
  if (n === companies.length + 1) return '--all';
  if (n >= 1 && n <= companies.length) return companies[n - 1].id;
  return null;
}

/**
 * Pergunta a competencia. Aceita:
 *   - "YYYYMM" ou "MM/YYYY"           -> um mes
 *   - "YYYYMM-YYYYMM" (ou "a"/" ate ") -> intervalo mes a mes
 *   - vazio (Enter)                    -> null (chamador usa o padrao = mes atual)
 */
export async function perguntarPeriodo(): Promise<PeriodoOverride | null> {
  const r = (await pergunta('\nCompetencia — YYYYMM, intervalo YYYYMM-YYYYMM, ou Enter p/ mes atual: ')).trim();
  if (!r) return null;

  const intervalo = r.match(/^(\d{4}\d{2}|\d{2}\/\d{4})\s*(?:-|a|ate|até|\s)\s*(\d{4}\d{2}|\d{2}\/\d{4})$/i);
  if (intervalo) return { inicio: intervalo[1], fim: intervalo[2] };
  return { periodo: r };
}
