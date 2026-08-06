import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './index.js';

export interface Company {
  id: string;
  name: string;
  usuario: string;
  senha: string;
}

const COMPANIES_FILE = path.join(ROOT_DIR, 'companies.local.json');

let cache: Company[] | null = null;

export function loadCompanies(): Company[] {
  if (cache) return cache;

  if (!fs.existsSync(COMPANIES_FILE)) {
    throw new Error(
      `Arquivo ${COMPANIES_FILE} nao encontrado. Copie companies.local.example.json ` +
        'para companies.local.json e preencha as credenciais das clinicas.'
    );
  }

  const raw = fs.readFileSync(COMPANIES_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as Company[];

  for (const company of parsed) {
    if (!company.id || !company.usuario || !company.senha) {
      throw new Error(
        `Empresa invalida em companies.local.json: ${JSON.stringify(company)}. ` +
          'Campos obrigatorios: id, name, usuario, senha.'
      );
    }
  }

  cache = parsed;
  return parsed;
}

export function getCompanyById(id: string): Company {
  const companies = loadCompanies();
  const company = companies.find((c) => c.id === id);
  if (!company) {
    throw new Error(`Empresa "${id}" nao encontrada em companies.local.json`);
  }
  return company;
}
