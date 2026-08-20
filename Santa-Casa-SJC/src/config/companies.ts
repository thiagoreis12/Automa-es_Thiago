import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { logger } from '../utils/logger.js';

export interface Unidade {
  id: string;
  /** Texto parcial para local (#localAtendimento) ou autorizador */
  match: string;
  /** Se definido, usa apos escolher o local (ex.: FATURAMENTO) */
  autorizadorMatch?: string;
}

export interface RelatorioConfig {
  /** ex.: ext-relatorios-9 — se omitido, busca select com a option do relatorio */
  selectId?: string;
  /** value da option no select */
  value: string;
  label: string;
  filePrefix?: string;
}

export interface Operadora {
  id: string;
  name: string;
  portalUrl: string;
  usuario: string;
  senha: string;
  unidades: Unidade[];
  relatorio?: RelatorioConfig;
}

export const RELATORIO_PADRAO: RelatorioConfig = {
  value: '7',
  label: 'Rel. Pag. Prestador',
  filePrefix: 'pag_prestador',
};

export function getRelatorio(op: Operadora): RelatorioConfig {
  return { ...RELATORIO_PADRAO, ...op.relatorio };
}

export const COMPANIES_FILE = join(process.cwd(), 'companies.local.json');

export function loadOperadoras(filePath: string = COMPANIES_FILE): Operadora[] {
  if (!existsSync(filePath)) {
    throw new Error(
      `Arquivo nao encontrado: ${filePath}\nCopie companies.local.example.json e preencha usuario/senha.`
    );
  }
  const raw = JSON.parse(readFileSync(filePath, 'utf-8')) as Operadora[];
  if (!Array.isArray(raw)) throw new Error('companies.local.json deve ser um array');
  return raw;
}

export function getOperadoraById(list: Operadora[], id: string): Operadora | undefined {
  const needle = id.trim().toLowerCase();
  return list.find(
    (o) =>
      o.id.toLowerCase() === needle ||
      o.name.toLowerCase() === needle ||
      o.name.toLowerCase().replace(/\s+/g, '-') === needle.replace(/\s+/g, '-')
  );
}
