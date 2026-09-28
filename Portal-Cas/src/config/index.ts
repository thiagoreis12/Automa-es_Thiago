import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { resolveDownloadsRoot, pathClinicaConvenio } = require(path.join(path.resolve(__dirname, '../..'), '..', 'lib', 'clinicaDownloads.js'));
export const { isForceRedownload } = require(
  path.join(path.resolve(__dirname, '../..'), '..', 'lib', 'forceRedownload.js')
) as { isForceRedownload: () => boolean };

export const PASTAS = {
  faturamento: 'Faturamento',
  pagamento: 'Demonstrativo de Pagamento',
  analiseConta: 'Demonstrativo de Conta',
} as const;

export type PastaTipo = keyof typeof PASTAS;

export const config = {
  portalUrl: process.env.PORTAL_URL || '',
  clinica: process.env.CLINICA || 'Fibroendoscopia',
  browser: {
    headless: process.env.HEADLESS !== 'false',
    timeout: parseInt(process.env.TIMEOUT || '45000', 10),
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
  uiPort: parseInt(process.env.UI_PORT || '3848', 10),
  /** Janela maxima de dias no filtro do Extrato de Pagamento */
  maxDiasJanela: 90,
  /** 3 = LIBERADO PARA PAGAMENTO (Lotes de Faturamento) */
  statusProtocolo: process.env.STATUS_PROTOCOLO || '3',
  tpOperacao: process.env.TP_OPERACAO || '1',
};

export function getPeriodoFromEnv(): { inicio: string; fim: string } {
  return {
    inicio: process.env.PERIODO_INICIAL || '01/01/2026',
    fim: process.env.PERIODO_FINAL || '31/07/2026',
  };
}

/** downloads/{Clinica}/{Operadora}/{Tipo}/ */
export function pastaDemonstrativo(operadoraName: string, tipo: string): string {
  if (process.env.DOWNLOADS_DIR?.trim()) {
    return path.join(config.paths.downloads, config.clinica, operadoraName, tipo);
  }
  return pathClinicaConvenio(config.clinica, operadoraName, tipo);
}

/** Cria sempre as 3 pastas padrao, mesmo sem arquivo. */
export function garantirPastas(operadoraName: string): Record<PastaTipo, string> {
  const dirs = {} as Record<PastaTipo, string>;
  for (const key of Object.keys(PASTAS) as PastaTipo[]) {
    const dir = pastaDemonstrativo(operadoraName, PASTAS[key]);
    fs.mkdirSync(dir, { recursive: true });
    dirs[key] = dir;
  }
  return dirs;
}
