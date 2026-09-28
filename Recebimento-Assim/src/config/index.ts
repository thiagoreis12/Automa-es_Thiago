import 'dotenv/config';
import * as path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { resolveDownloadsRoot } = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js'));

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
