import 'dotenv/config';
import * as path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { resolveDownloadsRoot, pathFaturamento, resolveEmpresa } = require(
  path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js')
);

export const config = {
  env: process.env.NODE_ENV || 'development',

  browser: {
    headless: process.env.HEADLESS === 'true',
    slowMo: parseInt(process.env.SLOW_MO || '0', 10),
    timeout: parseInt(process.env.TIMEOUT || '30000', 10),
  },

  urls: {
    login: 'https://servicosonline.cassi.com.br/GASC/v2/Usuario/Login/Participante',
    base: 'https://servicosonline.cassi.com.br',
  },

  paths: {
    logs: path.join(process.cwd(), 'logs'),
    downloads: resolveDownloadsRoot(process.cwd()),
    screenshots: path.join(process.cwd(), 'screenshots'),
  },

  log: {
    level: process.env.LOG_LEVEL || 'info',
  },
} as const;

export function isDevelopment(): boolean {
  return config.env === 'development';
}

/**
 * {Clínica}/{Operadora do lote}/[{Subclínica}/]Faturamento — sem pasta de periodo
 * (clinica/subclinica do acesso no companies.local.json).
 * Com DOWNLOADS_DIR (legado): downloads/{periodo}/{acesso}/{operadora}.
 */
export function pastaFaturamentoOperadora(conta: { id: string }, operadora: string, periodo: string): string {
  if (process.env.DOWNLOADS_DIR?.trim()) {
    return path.join(config.paths.downloads, periodo, conta.id, operadora);
  }
  const { clinica, subclinica } = resolveEmpresa(conta.id);
  return pathFaturamento(clinica, operadora, subclinica);
}
