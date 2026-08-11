import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { logger } from '@utils/logger.js';

export interface Company {
  id: string;
  name: string;
  login: string;
  password: string;
}

interface CompanyFileEntry {
  id?: string;
  name: string;
  login: string;
  password: string;
}

const companiesMap = new Map<string, Company>();
export const COMPANIES_FILE = join(process.cwd(), 'companies.local.json');

function derivarId(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-');
}

export function loadCompanies(filePath: string = COMPANIES_FILE): void {
  companiesMap.clear();

  if (!existsSync(filePath)) {
    throw new Error(
      `Arquivo de credenciais nao encontrado: ${filePath}\n` +
        `Crie-o a partir de companies.local.example.json e preencha as credenciais.`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch (error) {
    throw new Error(`Falha ao ler/parsear ${filePath}: ${error instanceof Error ? error.message : error}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`${filePath} deve conter um array de empresas`);
  }

  for (const raw of parsed as CompanyFileEntry[]) {
    if (!raw?.name) {
      logger.warn('Entrada de empresa sem "name" ignorada');
      continue;
    }

    const company: Company = {
      id: raw.id ? raw.id.toLowerCase() : derivarId(raw.name),
      name: raw.name,
      login: raw.login || '',
      password: raw.password || '',
    };

    companiesMap.set(company.id, company);
    logger.info(`  -> ${company.name} (${company.id})`);
  }

  logger.info(`Credenciais carregadas de arquivo local: ${companiesMap.size} empresa(s)`);
}

export function getConfiguredCompanies(): Company[] {
  return Array.from(companiesMap.values()).filter((c) => c.login && c.password);
}

export function getCompanyById(id: string): Company | null {
  return companiesMap.get(id.toLowerCase()) || null;
}
