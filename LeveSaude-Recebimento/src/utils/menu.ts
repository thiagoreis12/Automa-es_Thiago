import { createInterface } from 'readline';
import type { Acesso } from '../config/companies.js';

/** Menu simples de seleção de prestador. Retorna id, '--all' ou null (cancelar). */
export async function selecionarPrestador(acessos: Acesso[]): Promise<string | null> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pergunta = (q: string) => new Promise<string>((res) => rl.question(q, res));
  console.log('\nPrestadores:');
  acessos.forEach((a, i) => console.log(`  ${i + 1}) ${a.name} (${a.id})`));
  console.log('  0) TODOS');
  const resp = (await pergunta('Escolha: ')).trim();
  rl.close();
  if (resp === '0') return '--all';
  const idx = parseInt(resp, 10) - 1;
  return acessos[idx] ? acessos[idx].id : null;
}
