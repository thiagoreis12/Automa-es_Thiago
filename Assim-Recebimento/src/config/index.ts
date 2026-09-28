import 'dotenv/config';
import * as path from 'path';
import { sanitizeForFilename } from '../utils/sanitize.js';

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { resolveDownloadsDir: resolveDownloadsDirShared } = require(path.join(process.cwd(), '..', 'lib', 'resolveDownloadsDir.js'));
const {
  pathDemonstrativoConta,
  resolveEmpresa,
} = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js'));

function resolveDownloadsDir(): string {
  return resolveDownloadsDirShared(process.cwd());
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

export function dirDemonstrativoConta(nomeEmpresa: string): string {
  if (process.env.DOWNLOADS_DIR?.trim()) {
    return path.join(config.paths.downloads, sanitizeForFilename(nomeEmpresa));
  }
  const { clinica, subclinica } = resolveEmpresa(sanitizeForFilename(nomeEmpresa));
  return pathDemonstrativoConta(clinica, 'Assim', subclinica);
}
