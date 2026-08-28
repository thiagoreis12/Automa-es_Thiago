import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import logger from '../utils/logger.js';
import type { Company } from '../types/index.js';

/**
 * Um prestador dentro de uma entrada agrupada (formato novo). O portal Porto
 * tem 1 login que da acesso a varios prestadores; aqui cada prestador tem seu
 * proprio codigo/nome/cnpj/cnes, compartilhando o login/senha da entrada-pai.
 */
interface PrestadorEntry {
  id?: string;
  name: string;
  providerCode?: string;
  cnpj?: string;
  cnes?: string;
}

/**
 * Formato de cada entrada no companies.local.json (id opcional).
 *
 * Suporta DOIS formatos:
 *  - FLAT (antigo): 1 entrada = 1 prestador (providerCode no topo).
 *  - AGRUPADO (novo): 1 entrada = 1 login com varios `prestadores`. Como o
 *    portal Porto exige login fresco + selecao por prestador (nao ha "trocar
 *    prestador"), cada prestador ainda vira uma Company propria (mesmo login),
 *    processada com seu proprio login+selecao. Evita repetir login/senha N vezes.
 */
interface CompanyFileEntry {
  id?: string;
  name?: string;
  login: string;
  password: string;
  providerCode?: string;
  cnpj?: string;
  cnes?: string;
  prestadores?: PrestadorEntry[];
}

const companiesMap = new Map<string, Company>();

/**
 * Caminho do arquivo local de credenciais (gitignored).
 */
export const COMPANIES_FILE = join(process.cwd(), 'companies.local.json');

/**
 * Deriva um id estavel a partir do nome (minusculo, sem pontos/espacos).
 */
function derivarId(name: string): string {
  return name.toLowerCase().replace(/[.\s]+/g, '');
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

  // Registra uma Company no mapa (dedup por id).
  const registrar = (company: Company): void => {
    let id = company.id;
    if (companiesMap.has(id)) {
      const suffix = company.providerCode || company.cnpj?.replace(/\D/g, '').slice(-6);
      if (suffix) {
        const uniqueId = `${id}-${suffix}`.toLowerCase();
        if (!companiesMap.has(uniqueId)) {
          company = { ...company, id: uniqueId };
          id = uniqueId;
        } else {
          logger.warn(`Duplicate company id "${company.id}" for "${company.name}" — entry ignored`);
          return;
        }
      } else {
        logger.warn(`Duplicate company id "${id}" for "${company.name}" — keeping existing entry`);
        return;
      }
    }
    companiesMap.set(id, company);
    logger.info(`  -> ${company.name} (${id})`);
  };

  for (const raw of parsed as CompanyFileEntry[]) {
    if (!raw) continue;

    // FORMATO AGRUPADO (novo): 1 login -> varios prestadores. Cada prestador
    // vira uma Company propria, herdando login/senha da entrada-pai.
    if (Array.isArray(raw.prestadores) && raw.prestadores.length > 0) {
      for (const p of raw.prestadores) {
        if (!p || !p.name) {
          logger.warn('Prestador sem "name" ignorado');
          continue;
        }
        registrar({
          id: p.id ? p.id.toLowerCase() : derivarId(p.name),
          name: p.name,
          login: raw.login || '',
          password: raw.password || '',
          providerCode: p.providerCode || '',
          cnpj: p.cnpj || '',
          cnes: p.cnes || '',
        });
      }
      continue;
    }

    // FORMATO FLAT (antigo): 1 entrada = 1 prestador.
    if (!raw.name) {
      logger.warn('Entrada de empresa sem "name" ignorada');
      continue;
    }
    registrar({
      id: raw.id ? raw.id.toLowerCase() : derivarId(raw.name),
      name: raw.name,
      login: raw.login || '',
      password: raw.password || '',
      providerCode: raw.providerCode || '',
      cnpj: raw.cnpj || '',
      cnes: raw.cnes || '',
    });
  }

  logger.info(`Credenciais carregadas de arquivo local: ${companiesMap.size} empresa(s)`);
}

/**
 * Retorna lista de empresas configuradas (com credenciais preenchidas)
 */
export function getConfiguredCompanies(): Company[] {
  return Array.from(companiesMap.values()).filter((company) =>
    company.login && company.password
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
