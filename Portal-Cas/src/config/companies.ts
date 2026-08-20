import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

export interface Unidade {
  id: string;
  /** Texto parcial para local (#localAtendimento) ou autorizador — vazio se o portal nao exibe selecao */
  match: string;
  autorizadorMatch?: string;
}

export interface RelatorioConfig {
  selectId?: string;
  value: string;
  label: string;
  filePrefix?: string;
  pasta: 'pagamento' | 'analiseConta';
}

export const RELATORIO_PAGAMENTO: RelatorioConfig = {
  value: '7',
  label: 'Rel. Pag. Prestador',
  filePrefix: 'pagamento',
  pasta: 'pagamento',
};

export const RELATORIO_ANALISE: RelatorioConfig = {
  value: '4',
  label: 'Rel. Det. Lotes',
  filePrefix: 'analise_conta',
  pasta: 'analiseConta',
};

export const RELATORIOS_EXTRATO: RelatorioConfig[] = [RELATORIO_PAGAMENTO, RELATORIO_ANALISE];

export interface Operadora {
  id: string;
  name: string;
  portalUrl: string;
  usuario: string;
  senha: string;
  unidades: Unidade[];
  relatorio?: Partial<RelatorioConfig>;
}

/** @deprecated use RELATORIO_PAGAMENTO */
export const RELATORIO_PADRAO = RELATORIO_PAGAMENTO;

export function getRelatorio(op: Operadora): RelatorioConfig {
  return { ...RELATORIO_PAGAMENTO, ...op.relatorio };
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
  return list.find((o) => o.id === id.toLowerCase());
}
