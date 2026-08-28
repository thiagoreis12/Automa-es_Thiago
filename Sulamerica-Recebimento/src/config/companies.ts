import 'dotenv/config';
import { existsSync, readFileSync } from 'fs';
import { isAbsolute, join } from 'path';
import { logger } from '../utils/logger.js';

export interface ICompany {
  id: string;
  name: string;
  code: string;
  user: string;
  password: string;
  cnpj: string;
}

/**
 * Formato de cada entrada no companies.local.json (id/code opcionais).
 */
interface CompanyFileEntry {
  id?: string;
  name: string;
  code?: string;
  user: string;
  password: string;
  cnpj: string;
}

export const companies: Map<string, ICompany> = new Map();

/**
 * Caminho do arquivo local de credenciais (gitignored).
 */
export const COMPANIES_FILE = process.env.COMPANIES_FILE
  ? isAbsolute(process.env.COMPANIES_FILE)
    ? process.env.COMPANIES_FILE
    : join(process.cwd(), process.env.COMPANIES_FILE)
  : join(process.cwd(), 'companies.local.json');

function derivarId(name: string): string {
  return name.toLowerCase().replace(/[.\s]+/g, '');
}

/**
 * Carrega as credenciais das empresas de um arquivo local JSON.
 * Substitui o antigo carregamento via Admin API.
 */
export function loadCompanies(filePath: string = COMPANIES_FILE): void {
  companies.clear();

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
    if (!raw || !raw.name) {
      logger.warn('Entrada de empresa sem "name" ignorada');
      continue;
    }

    const company: ICompany = {
      id: raw.id ? raw.id.toLowerCase() : derivarId(raw.name),
      name: raw.name.toUpperCase(),
      code: raw.code || '',
      user: raw.user || '',
      password: raw.password || '',
      cnpj: raw.cnpj || '',
    };

    companies.set(company.id, company);
    logger.info(`  -> ${company.name} (${company.id})`);
  }

  logger.info(`Credenciais carregadas de arquivo local: ${companies.size} empresa(s)`);
}

export const getCompany = (id: string): ICompany | undefined => {
  return companies.get(id);
};

export const getAllCompanies = (): ICompany[] => {
  return Array.from(companies.values());
};
