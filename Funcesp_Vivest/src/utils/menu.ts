import readline from 'readline';
import { getConfiguredCompanies, type Company } from '@config/companies.js';
import { logger } from './logger.js';

export async function showCompanyMenu(): Promise<Company[]> {
  const configured = getConfiguredCompanies();

  console.log('\n╔═══════════════════════════════════════════╗');
  console.log('║     FUNCESP/VIVEST BOT - Selecione Empresa  ║');
  console.log('╚═══════════════════════════════════════════╝\n');

  configured.forEach((company, index) => {
    console.log(`  ${index + 1}. ${company.name}`);
  });
  console.log(`  ${configured.length + 1}. Todas`);
  console.log('  0. Sair\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  return new Promise((resolve) => {
    rl.question('Escolha uma opcao: ', (answer) => {
      rl.close();
      const choice = parseInt(answer, 10);

      if (choice === 0) return resolve([]);
      if (choice === configured.length + 1) return resolve(configured);
      if (choice >= 1 && choice <= configured.length) return resolve([configured[choice - 1]]);
      logger.error('Opcao invalida');
      resolve([]);
    });
  });
}
