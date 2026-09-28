import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const {
  resolveDownloadsRoot,
  pathDemonstrativoPagamento,
  pathFaturamento,
  resolveEmpresa,
} = require(path.join(path.resolve(__dirname, '../..'), '..', 'lib', 'clinicaDownloads.js'));

export const PASTAS = {
  faturamento: 'Faturamento',
} as const;

export const config = {
  portalUrl: process.env.PORTAL_URL || '',
  browser: {
    headless: process.env.HEADLESS !== 'false',
    timeout: parseInt(process.env.TIMEOUT || '30000', 10),
  },
  paths: {
    root: path.resolve(__dirname, '../..'),
    downloads: (() => {
      const env = process.env.DOWNLOADS_DIR?.trim();
      const root = path.resolve(__dirname, '../..');
      if (env) return path.isAbsolute(env) ? env : path.join(root, env);
      return resolveDownloadsRoot(root);
    })(),
    logs: path.resolve(__dirname, '../../logs'),
    screenshots: path.resolve(__dirname, '../../screenshots'),
  },
  log: { level: process.env.LOG_LEVEL || 'info' },
  uiPort: parseInt(process.env.UI_PORT || '3847', 10),
  /** Janela maxima de dias no filtro do portal */
  maxDiasJanela: 90,
  /** 3 = LIBERADO PARA PAGAMENTO (Lotes de Faturamento) */
  statusProtocolo: process.env.STATUS_PROTOCOLO || '3',
  tpOperacao: process.env.TP_OPERACAO || '1',
};

export const CONVENIO = process.env.CONVENIO?.trim() || 'Sagrada Família';

function usaLayoutLegado(): boolean {
  return Boolean(process.env.DOWNLOADS_DIR?.trim());
}

/** {Clínica}/Sagrada Família/{Unidade}/... — sem "subclinica" no JSON, a unidade (Osasco, Itapevi) é a subclínica. */
function clinicaEUnidade(nomeEmpresa: string, unidadeId: string): [string, string] {
  const { clinica, subclinica } = resolveEmpresa(nomeEmpresa);
  return [clinica, subclinica || unidadeId.charAt(0).toUpperCase() + unidadeId.slice(1)];
}

export function pastaFaturamento(operadoraName: string, unidadeId: string): string {
  if (usaLayoutLegado()) {
    return path.join(config.paths.downloads, operadoraName, unidadeId, PASTAS.faturamento);
  }
  const [clinica, unidade] = clinicaEUnidade(operadoraName, unidadeId);
  return pathFaturamento(clinica, CONVENIO, unidade);
}

export function pastaExtrato(operadoraName: string, unidadeId: string): string {
  if (usaLayoutLegado()) {
    return path.join(config.paths.downloads, operadoraName, unidadeId);
  }
  const [clinica, unidade] = clinicaEUnidade(operadoraName, unidadeId);
  return pathDemonstrativoPagamento(clinica, CONVENIO, unidade);
}

export function garantirPastaFaturamento(operadoraName: string, unidadeId: string): string {
  const dir = pastaFaturamento(operadoraName, unidadeId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getPeriodoFromEnv(): { inicio: string; fim: string } {
  return {
    inicio: process.env.PERIODO_INICIAL || '01/01/2025',
    fim: process.env.PERIODO_FINAL || '31/07/2026',
  };
}
