import { existsSync, readFileSync } from 'fs';
import { isAbsolute, join } from 'path';
import { config } from './index';
import { logger } from '@utils/logger';

/**
 * Interface da empresa (credenciais de acesso ao portal Bradesco)
 */
export interface Company {
  id: string;
  name: string;
  cpf: string;
  cnpj: string;
  password: string;
  cdReferencia: string[];
}

/**
 * Formato de cada entrada no companies.local.json (id e cdReferencia opcionais)
 */
interface CompanyFileEntry {
  id?: string;
  name: string;
  cpf: string;
  cnpj: string;
  password: string;
  cdReferencia?: string[];
}

const companiesMap = new Map<string, Company>();

/**
 * Caminho do arquivo local de credenciais (gitignored).
 */
export const COMPANIES_FILE = process.env.COMPANIES_FILE
  ? isAbsolute(process.env.COMPANIES_FILE)
    ? process.env.COMPANIES_FILE
    : join(config.rootDir, process.env.COMPANIES_FILE)
  : join(config.rootDir, 'companies.local.json');

/**
 * Deriva um id estavel a partir do nome (minusculo, sem espacos).
 */
function derivarId(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '');
}

/**
 * Carrega as credenciais das empresas de um arquivo local JSON.
 * Substitui o antigo carregamento via Admin API.
 */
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
    if (!raw || !raw.name) {
      logger.warn('Entrada de empresa sem "name" ignorada');
      continue;
    }

    const company: Company = {
      id: raw.id ? raw.id.toLowerCase() : derivarId(raw.name),
      name: raw.name,
      cpf: raw.cpf || '',
      cnpj: raw.cnpj || '',
      password: raw.password || '',
      cdReferencia: Array.isArray(raw.cdReferencia) ? raw.cdReferencia : [],
    };

    companiesMap.set(company.id, company);
    logger.info(`  -> ${company.name} (${company.id})`);
  }

  logger.info(`Credenciais carregadas de arquivo local: ${companiesMap.size} empresa(s)`);
}

/**
 * Retorna lista de empresas com credenciais preenchidas
 */
export function getConfiguredCompanies(): Company[] {
  return Array.from(companiesMap.values()).filter(
    (company) => company.cpf && company.cnpj && company.password
  );
}

/**
 * Retorna todas as empresas (mesmo sem credenciais)
 */
export function getAllCompanies(): Company[] {
  return Array.from(companiesMap.values());
}

/**
 * Busca empresa por ID
 */
export function getCompanyById(id: string): Company | null {
  return companiesMap.get(id.toLowerCase()) || null;
}
