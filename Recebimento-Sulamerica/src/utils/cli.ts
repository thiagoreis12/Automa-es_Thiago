import { companies, ICompany } from '../config/companies.js';

export interface CliArgs {
  company?: string;
  all?: boolean;
}

export function parseCliArgs(): CliArgs {
  const args = process.argv.slice(2);
  const result: CliArgs = {};

  for (const arg of args) {
    if (arg.startsWith('--company=')) {
      result.company = arg.split('=')[1];
    } else if (arg === '--all') {
      result.all = true;
    }
  }

  return result;
}

export function getCompaniesFromArgs(args: CliArgs): ICompany[] {
  if (args.all) {
    return Array.from(companies.values());
  }

  if (args.company) {
    const company = companies.get(args.company.toLowerCase());
    if (company) {
      return [company];
    }
    console.error(`Empresa não encontrada: ${args.company}`);
    console.log('Empresas disponíveis:', Array.from(companies.keys()).join(', '));
    process.exit(1);
  }

  return [];
}
