import 'dotenv/config';
import * as path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { resolveDownloadsRoot } = require(
  path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js')
);

export const CONVENIO = 'CAPESESP';

const BASE = 'https://servicosn.capesesp.com.br/novo/dist';

export const config = {
  env: process.env.NODE_ENV || 'development',

  browser: {
    headless: process.env.HEADLESS !== 'false',
    slowMo: parseInt(process.env.SLOW_MO || '0', 10),
    timeout: parseInt(process.env.TIMEOUT || '60000', 10),
  },

  urls: {
    login: `${BASE}/login/login.php?tipoLogin=4`,
    pagamento: `${BASE}/credenciado/demonstrativo_pagamento/index.php`,
    analise: `${BASE}/credenciado/demonstrativo_faturamento/index.php`,
  },

  /** Competências no formato do portal (YYYY-MM). */
  periodo: {
    inicial: process.env.COMPETENCIA_INICIAL || '2026-01',
    final: process.env.COMPETENCIA_FINAL || '',
  },

  /**
   * Por padrao so Analise: o XML da tela de Pagamentos no portal tambem vem como
   * DEMONSTRATIVO_ANALISE_CONTA. Para reativar Pagamento: TIPOS=pagamento,analise.
   */
  tipos: (process.env.TIPOS || 'analise').toLowerCase(),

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
