import readline from 'node:readline/promises';
import type { Company } from '@config/companies.js';

export async function promptCompanySelection(companies: Company[]): Promise<string> {
  console.log('\nEmpresas disponiveis:');
  companies.forEach((c, i) => console.log(`  ${i + 1}. ${c.name} (${c.id})`));
  console.log(`  ${companies.length + 1}. Todas`);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('\nEscolha uma opcao (numero): ');
  rl.close();

  const index = Number(answer.trim());
  if (index === companies.length + 1) return 'all';

  const chosen = companies[index - 1];
  if (!chosen) {
    throw new Error('Opcao invalida.');
  }
  return chosen.id;
}
