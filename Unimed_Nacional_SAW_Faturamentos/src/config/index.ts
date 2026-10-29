import 'dotenv/config';
import * as path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { resolveDownloadsRoot } = require(
  path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js')
);

export const CONVENIO = 'Unimed nacional';

export const config = {
  env: process.env.NODE_ENV || 'development',

  browser: {
    headless: process.env.HEADLESS !== 'false',
    slowMo: parseInt(process.env.SLOW_MO || '0', 10),
    timeout: parseInt(process.env.TIMEOUT || '60000', 10),
  },

  urls: {
    login: 'https://saw.trixti.com.br/saw/Logar.do?method=abrirSAW',
    demonstrativos:
      'https://saw.trixti.com.br/saw/ManterXmlDeRetorno.do?comando=abrirTelaDeUploadDeXmlDeRetorno',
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
