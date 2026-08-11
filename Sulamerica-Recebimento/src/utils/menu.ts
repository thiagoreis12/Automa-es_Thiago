import * as readline from 'readline';
import { companies, ICompany } from '../config/companies.js';

export async function showMenu(): Promise<ICompany[]> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const companiesList = Array.from(companies.values());

  console.log('\n╔══════════════════════════════════════╗');
  console.log('║   SulAmérica Recebimento - Menu      ║');
  console.log('╠══════════════════════════════════════╣');

  companiesList.forEach((company, index) => {
    console.log(`║  ${index + 1}. ${company.name.padEnd(30)}   ║`);
  });

  console.log(`║  ${companiesList.length + 1}. ${'Todas as empresas'.padEnd(30)}   ║`);
  console.log(`║  0. ${'Sair'.padEnd(30)}   ║`);
  console.log('╚══════════════════════════════════════╝');

  return new Promise((resolve) => {
    rl.question('\nEscolha uma opção: ', (answer) => {
      rl.close();

      const choice = parseInt(answer.trim(), 10);

      if (choice === 0) {
        console.log('Saindo...');
        process.exit(0);
      }

      if (choice === companiesList.length + 1) {
        resolve(companiesList);
        return;
      }

      if (choice >= 1 && choice <= companiesList.length) {
        resolve([companiesList[choice - 1]]);
        return;
      }

      console.log('Opção inválida. Saindo...');
      process.exit(1);
    });
  });
}
