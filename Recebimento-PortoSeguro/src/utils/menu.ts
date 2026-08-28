import readline from 'readline';
import { COMPANIES_FILE, getAllCompanies, getConfiguredCompanies } from '../config/companies.js';
import { logger } from './logger.js';
import type { Company } from '../types/index.js';

/**
 * Exibe menu interativo para selecao de empresa
 */
export async function showCompanyMenu(): Promise<Company[]> {
  const allCompanies = getAllCompanies();
  const configuredCompanies = getConfiguredCompanies();

  console.log('\n');
  console.log('╔═══════════════════════════════════════════╗');
  console.log('║  RECEBIMENTO PORTO SEGURO - Selec. Empresa║');
  console.log('╠═══════════════════════════════════════════╣');

  allCompanies.forEach((company, index) => {
    const hasCredentials = company.login && company.password;
    const status = hasCredentials ? '✓' : '✗ (s/creden.)';
    console.log(`║   ${index + 1}. ${company.name.padEnd(20)} ${status.padEnd(16)}║`);
  });

  console.log('║                                           ║');
  console.log(`║   ${allCompanies.length + 1}. Todas as empresas                    ║`);
  console.log('║   0. Sair                                 ║');
  console.log('╚═══════════════════════════════════════════╝');
  console.log('');

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question('Escolha uma opcao: ', (answer) => {
      rl.close();

      const trimmed = answer.trim();
      if (!/^\d+$/.test(trimmed)) {
        logger.error('Opcao invalida');
        resolve([]);
        return;
      }

      const choice = parseInt(trimmed, 10);

      // Sair
      if (choice === 0) {
        resolve([]);
        return;
      }

      // Todas as empresas
      if (choice === allCompanies.length + 1) {
        if (configuredCompanies.length === 0) {
          logger.error(`Nenhuma empresa configurada. Preencha as credenciais em ${COMPANIES_FILE}`);
          resolve([]);
          return;
        }
        resolve(configuredCompanies);
        return;
      }

      // Empresa especifica
      if (choice >= 1 && choice <= allCompanies.length) {
        const selectedCompany = allCompanies[choice - 1];

        if (!selectedCompany.login || !selectedCompany.password) {
          logger.error(`Empresa ${selectedCompany.name} nao tem credenciais configuradas em ${COMPANIES_FILE}`);
          resolve([]);
          return;
        }

        resolve([selectedCompany]);
        return;
      }

      // Opcao invalida
      logger.error('Opcao invalida');
      resolve([]);
    });
  });
}
