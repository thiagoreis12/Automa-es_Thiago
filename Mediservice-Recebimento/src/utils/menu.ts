import readline from 'readline';
import { getAllCompanies, getConfiguredCompanies, Company } from '@config/companies';
import { logger } from './logger.js';

/**
 * Exibe menu interativo para selecao de empresa
 */
export async function showCompanyMenu(): Promise<Company[]> {
  const allCompanies = getAllCompanies();
  const configuredCompanies = getConfiguredCompanies();

  console.log('\n');
  console.log('╔═══════════════════════════════════════════╗');
  console.log('║     MEDISERVICE BOT - Selecione Empresa   ║');
  console.log('╠═══════════════════════════════════════════╣');

  allCompanies.forEach((company, index) => {
    const hasCredentials = company.login && company.password;
    const status = hasCredentials ? '✓' : '✗ (sem credenciais)';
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

      const choice = parseInt(answer, 10);

      // Sair
      if (choice === 0) {
        logger.info('Saindo...');
        resolve([]);
        return;
      }

      // Todas as empresas
      if (choice === allCompanies.length + 1) {
        if (configuredCompanies.length === 0) {
          logger.error('Nenhuma empresa configurada. Preencha as credenciais no .env');
          resolve([]);
          return;
        }
        logger.info(`Selecionadas: ${configuredCompanies.map(c => c.name).join(', ')}`);
        resolve(configuredCompanies);
        return;
      }

      // Empresa especifica
      if (choice >= 1 && choice <= allCompanies.length) {
        const selectedCompany = allCompanies[choice - 1];

        if (!selectedCompany.login || !selectedCompany.password) {
          logger.error(`Empresa ${selectedCompany.name} nao tem credenciais configuradas no .env`);
          resolve([]);
          return;
        }

        logger.info(`Selecionada: ${selectedCompany.name}`);
        resolve([selectedCompany]);
        return;
      }

      // Opcao invalida
      logger.error('Opcao invalida');
      resolve([]);
    });
  });
}

/**
 * Parseia argumentos da CLI
 */
export function parseCliArgs(): Company[] | null {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    return null;
  }

  const configuredCompanies = getConfiguredCompanies();

  if (args.includes('--all') || args.includes('-a')) {
    return configuredCompanies;
  }

  const companyArg = args.find(a => a.startsWith('--company=') || a.startsWith('-c='));
  if (companyArg) {
    const ids = companyArg
      .split('=')[1]
      .split(',')
      .map((id) => id.trim().replace(/^["']|["']$/g, '').toLowerCase());
    return configuredCompanies.filter((c) => ids.includes(c.id));
  }

  const companyId = args[0]?.toLowerCase();
  if (companyId) {
    const company = configuredCompanies.find(c => c.id === companyId);
    if (company) {
      return [company];
    }
  }

  return null;
}
