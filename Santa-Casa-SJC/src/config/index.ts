import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { resolveDownloadsRoot, pathDemonstrativoPagamento, resolveEmpresa } = require(path.join(path.resolve(__dirname, '../..'), '..', 'lib', 'clinicaDownloads.js'));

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
};

export const CONVENIO = process.env.CONVENIO?.trim() || 'Santa Casa SJC';

/** Cada empresa do companies.local.json é a clínica; a operadora é o convênio. */
export function pastaExtrato(nomeEmpresa: string, unidadeId: string): string {
  if (process.env.DOWNLOADS_DIR?.trim()) {
    return path.join(config.paths.downloads, nomeEmpresa, unidadeId);
  }
  const { clinica, subclinica } = resolveEmpresa(nomeEmpresa);
  return pathDemonstrativoPagamento(clinica, CONVENIO, subclinica);
}

export function getPeriodoFromEnv(): { inicio: string; fim: string } {
  return {
    inicio: process.env.PERIODO_INICIAL || '01/01/2025',
    fim: process.env.PERIODO_FINAL || '31/07/2026',
  };
}
