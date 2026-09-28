import dotenv from 'dotenv';
import path from 'path';
import { createRequire } from 'module';

const rootDir = process.cwd();
const require = createRequire(import.meta.url);
const clinicaDownloads = require(path.join(rootDir, '..', 'lib', 'clinicaDownloads.js'));

dotenv.config({ path: path.join(rootDir, '.env') });

function resolveMediserviceDownloadsDir(): string {
  const env = process.env.DOWNLOADS_DIR?.trim();
  if (env) return path.isAbsolute(env) ? env : path.join(rootDir, env);
  const clinica = clinicaDownloads.resolveClinicaFolderName(process.env.CLINICA || 'Clinica');
  return clinicaDownloads.pathClinicaConvenio(clinica, 'Mediservice');
}

/**
 * Configuracoes centralizadas da aplicacao
 */
export const config = {
  // Ambiente
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',

  // Diretorios
  rootDir,
  logsDir: path.join(rootDir, 'logs'),
  screenshotsDir: path.join(rootDir, 'screenshots'),
  downloadsDir: resolveMediserviceDownloadsDir(),

  /** Subpastas alinhadas à árvore manual em Arquivos_Dowloads_Clínicas */
  pastasDemonstrativo: {
    conta: 'Demonstrativo de Conta',
    pagamento: 'Demonstrativo de Pagamento',
  },

  // Browser
  browser: {
    headless: process.env.HEADLESS === 'true',
    slowMo: parseInt(process.env.SLOW_MO || '0', 10),
    timeout: parseInt(process.env.TIMEOUT || '30000', 10),
    /** Navegação inicial (portal Mediservice costuma demorar). */
    portalNavTimeout: parseInt(process.env.PORTAL_NAV_TIMEOUT || process.env.TIMEOUT || '180000', 10)
  },

  // URLs
  urls: {
    portalHome:
      'https://www.mediservice.com.br/wps/portal/mediservice/mediservice/home',
    login: 'https://www.mediservice.com.br/wps/portal/mediservice/mediservice/credenciado/login/'
  },

  // Gemini (solver principal)
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: 'gemini-2.0-flash',
  },

  // CapMonster (fallback)
  capmonster: {
    apiKey: process.env.CAPMOSTER_API_KEY || '',
    apiUrl: 'https://api.capmonster.cloud'
  },

  // Logs
  logLevel: process.env.LOG_LEVEL || 'info'
} as const;
