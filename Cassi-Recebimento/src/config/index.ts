import 'dotenv/config';
import * as path from 'path';

function resolveDownloadsDir(): string {
  const env = process.env.DOWNLOADS_DIR?.trim();
  if (!env) return path.join(process.cwd(), 'downloads');
  return path.isAbsolute(env) ? env : path.join(process.cwd(), env);
}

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
    downloads: resolveDownloadsDir(),
    screenshots: path.join(process.cwd(), 'screenshots'),
  },

  log: {
    level: process.env.LOG_LEVEL || 'info',
  },
} as const;

export function isDevelopment(): boolean {
  return config.env === 'development';
}
