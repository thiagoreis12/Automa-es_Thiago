import { existsSync, readFileSync } from 'fs';
import { isAbsolute, join } from 'path';
import { logger } from '../utils/logger.js';

/**
 * Empresa/prestador para acesso ao portal ASSIM.
 * O login e o numero do CREDENCIADO (ex.: "20346"), NAO o CNPJ.
 * `cnpj`/`name` sao usados so para as colunas "Clinic" do XLSX.
 */
export interface Company {
  id: string;
  name: string;
  credenciado: string;
  password: string;
  cnpj: string;
  dental: boolean;
}

interface CompanyFileEntry {
  id?: string;
  name: string;
  credenciado: string;
  password: string;
  cnpj?: string;
  dental?: boolean;
}

const companiesMap = new Map<string, Company>();

export const COMPANIES_FILE = process.env.COMPANIES_FILE
  ? isAbsolute(process.env.COMPANIES_FILE)
    ? process.env.COMPANIES_FILE
    : join(process.cwd(), process.env.COMPANIES_FILE)
  : join(process.cwd(), 'companies.local.json');

function derivarId(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '');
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
    if (!raw || !raw.name) {
      logger.warn('Entrada de empresa sem "name" ignorada');
      continue;
    }

    let id = raw.id ? raw.id.toLowerCase() : derivarId(raw.name);
    // Evita colisao de id (ex.: duas empresas com o mesmo id no arquivo) — senao
    // uma sobrescreveria a outra no Map e sumiria silenciosamente.
    if (companiesMap.has(id)) {
      const credenciado = String(raw.credenciado || '').trim();
      const novo = `${id}-${credenciado}`;
      logger.warn(`Id duplicado "${id}" — renomeando "${raw.name}" para "${novo}" (ajuste o companies.local.json)`);
      id = novo;
    }

    const company: Company = {
      id,
      name: raw.name,
      credenciado: String(raw.credenciado || '').trim(),
      password: raw.password || '',
      cnpj: raw.cnpj || '',
      dental: raw.dental === true,
    };

    companiesMap.set(company.id, company);
    logger.info(`  -> ${company.name} (${company.id}, credenciado ${company.credenciado})`);
  }

  logger.info(`Credenciais carregadas de arquivo local: ${companiesMap.size} empresa(s)`);
}

/** Empresas com credenciais completas (credenciado + senha). */
export function getConfiguredCompanies(): Company[] {
  return Array.from(companiesMap.values()).filter((c) => c.credenciado && c.password);
}

export function getAllCompanies(): Company[] {
  return Array.from(companiesMap.values());
}

export function getCompanyById(id: string): Company | null {
  return companiesMap.get(id.toLowerCase()) || null;
}
