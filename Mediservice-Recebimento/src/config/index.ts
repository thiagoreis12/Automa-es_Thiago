import dotenv from 'dotenv';
import path from 'path';

const rootDir = process.cwd();

// Carregar .env PRIMEIRO
dotenv.config({ path: path.join(rootDir, '.env') });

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
  downloadsDir: (() => {
    const env = process.env.DOWNLOADS_DIR?.trim();
    if (!env) return path.join(rootDir, 'downloads');
    return path.isAbsolute(env) ? env : path.join(rootDir, env);
  })(),

  // Browser
  browser: {
    headless: process.env.HEADLESS === 'true',
    slowMo: parseInt(process.env.SLOW_MO || '0', 10),
    timeout: parseInt(process.env.TIMEOUT || '30000', 10)
  },

  // URLs
  urls: {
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
