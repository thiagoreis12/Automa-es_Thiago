import dotenv from 'dotenv';
import path from 'path';

const rootDir = process.cwd();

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
  downloadsDir: path.join(rootDir, 'downloads'),
  protocolosDir: path.join(rootDir, 'downloads', 'Protocolos'),
  screenshotsDir: path.join(rootDir, 'screenshots'),

  // Browser
  browser: {
    headless: process.env.HEADLESS === 'true',
    slowMo: parseInt(process.env.SLOW_MO || '0', 10),
    timeout: parseInt(process.env.TIMEOUT || '30000', 10),
    viewport: {
      width: 1920,
      height: 1080
    }
  },

  // URLs
  urls: {
    login: 'https://wwws.bradescosaude.com.br/PCBS-GerenciadorPortal/td/loginReferenciado.do'
  },

  // Capsolver (reCAPTCHA solver)
  capsolver: {
    apiKey: process.env.CAPSOLVER_API || '',
    apiUrl: 'https://api.capsolver.com'
  },

  // reCAPTCHA do site Recebimento-Bradesco
  recaptcha: {
    siteKey: '6LeptHcrAAAAAAB5ccXFCFLQdsFT_XOZLzOZQWLs',
    isInvisible: true
  },

  // Logs
  logLevel: process.env.LOG_LEVEL || 'info'
} as const;
