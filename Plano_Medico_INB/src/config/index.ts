import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PASTAS = {
  analiseConta: 'Demonstrativo de Analise de Conta',
  pagamento: 'Demonstrativo de Pagamento',
} as const;

export type PastaTipo = keyof typeof PASTAS;

export const config = {
  loginUrl: process.env.LOGIN_URL || 'https://planomedico.inb.gov.br/PortalServicosPro/Login',
  baseUrl: 'https://planomedico.inb.gov.br',
  clinica: process.env.CLINICA || 'Santa Casa de Cruzeiro',
  operadoraNome: 'Plano_Medico_INB',
  credenciais: {
    usuario: process.env.INB_USUARIO || '',
    senha: process.env.INB_SENHA || '',
  },
  browser: {
    headless: process.env.HEADLESS !== 'false',
    timeout: parseInt(process.env.TIMEOUT || '60000', 10),
  },
  paths: {
    root: path.resolve(__dirname, '../..'),
    downloads: path.resolve(__dirname, '../../downloads'),
    logs: path.resolve(__dirname, '../../logs'),
    screenshots: path.resolve(__dirname, '../../screenshots'),
    debug: path.resolve(__dirname, '../../debug'),
  },
  log: { level: process.env.LOG_LEVEL || 'info' },
};

export function getPeriodoFromEnv(): { inicio: string; fim: string } {
  return {
    inicio: process.env.PERIODO_INICIAL || '01/2026',
    fim: process.env.PERIODO_FINAL || '31/12/2026',
  };
}

/** downloads/{Clinica}/Plano_Medico_INB/{Tipo}/ */
export function pastaDemonstrativo(tipo: string): string {
  return path.join(config.paths.downloads, config.clinica, config.operadoraNome, tipo);
}

export function garantirPastas(): Record<PastaTipo, string> {
  const dirs = {} as Record<PastaTipo, string>;
  for (const key of Object.keys(PASTAS) as PastaTipo[]) {
    const dir = pastaDemonstrativo(PASTAS[key]);
    fs.mkdirSync(dir, { recursive: true });
    dirs[key] = dir;
  }
  return dirs;
}
