import dotenv from 'dotenv';
import path from 'path';
import { createRequire } from 'module';

const rootDir = process.cwd();
const require = createRequire(path.join(rootDir, 'package.json'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const clinicaDownloads = require(path.join(rootDir, '..', 'lib', 'clinicaDownloads.js'));

dotenv.config({ path: path.join(rootDir, '.env') });

function resolveDownloadsDir(): string {
  const env = process.env.DOWNLOADS_DIR?.trim();
  if (env) return path.isAbsolute(env) ? env : path.join(rootDir, env);
  return clinicaDownloads.getClinicasRoot();
}

const legacyDownloads = Boolean(process.env.DOWNLOADS_DIR?.trim());

export interface OutputDirs {
  flat: boolean;
  conta: string;
  pagamento: string;
}

/**
 * Legado (DOWNLOADS_DIR): downloads/XML/{empresa} e downloads/XML-Demonstrativo/{empresa}.
 * Padrao: {Clínica}/Bradesco/[{Subclínica}/]Demonstrativo de Conta|Pagamento, com a clínica
 * vinda do campo "clinica" da empresa no companies.local.json (ou CLINICA do .env).
 */
export function outputDirsEmpresa(nomeEmpresa: string): OutputDirs {
  if (legacyDownloads) {
    return {
      flat: false,
      conta: path.join(resolveDownloadsDir(), 'XML'),
      pagamento: path.join(resolveDownloadsDir(), 'XML-Demonstrativo'),
    };
  }
  const { clinica, subclinica } = clinicaDownloads.resolveEmpresa(nomeEmpresa, rootDir);
  return {
    flat: true,
    conta: clinicaDownloads.pathDemonstrativoConta(clinica, 'Bradesco', subclinica),
    pagamento: clinicaDownloads.pathDemonstrativoPagamento(clinica, 'Bradesco', subclinica),
  };
}

const outputDirs = outputDirsEmpresa(process.env.CLINICA || 'Bradesco');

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
  downloadsDir: resolveDownloadsDir(),
  protocolosDir: path.join(legacyDownloads ? resolveDownloadsDir() : rootDir, 'Protocolos'),
  screenshotsDir: path.join(rootDir, 'screenshots'),
  /** Conta vs pagamento — alinhado a Arquivos_Dowloads_Clínicas quando sem DOWNLOADS_DIR */
  outputDirs,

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

  // reCAPTCHA do site Bradesco-Recebimento
  recaptcha: {
    siteKey: '6LeptHcrAAAAAAB5ccXFCFLQdsFT_XOZLzOZQWLs',
    isInvisible: true
  },

  // Logs
  logLevel: process.env.LOG_LEVEL || 'info'
} as const;
