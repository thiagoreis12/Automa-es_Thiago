import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PASTAS = {
  faturamento: 'Faturamento',
} as const;

export const config = {
  portalUrl: process.env.PORTAL_URL || '',
  browser: {
    headless: process.env.HEADLESS !== 'false',
    timeout: parseInt(process.env.TIMEOUT || '30000', 10),
  },
  paths: {
    root: path.resolve(__dirname, '../..'),
    downloads: path.resolve(__dirname, '../../downloads'),
    logs: path.resolve(__dirname, '../../logs'),
    screenshots: path.resolve(__dirname, '../../screenshots'),
  },
  log: { level: process.env.LOG_LEVEL || 'info' },
  uiPort: parseInt(process.env.UI_PORT || '3847', 10),
  /** Janela maxima de dias no filtro do portal */
  maxDiasJanela: 90,
  /** 3 = LIBERADO PARA PAGAMENTO (Lotes de Faturamento) */
  statusProtocolo: process.env.STATUS_PROTOCOLO || '3',
  tpOperacao: process.env.TP_OPERACAO || '1',
};

/** downloads/{Operadora}/{Unidade}/Faturamento/ */
export function pastaFaturamento(operadoraName: string, unidadeId: string): string {
  return path.join(config.paths.downloads, operadoraName, unidadeId, PASTAS.faturamento);
}

export function garantirPastaFaturamento(operadoraName: string, unidadeId: string): string {
  const dir = pastaFaturamento(operadoraName, unidadeId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getPeriodoFromEnv(): { inicio: string; fim: string } {
  return {
    inicio: process.env.PERIODO_INICIAL || '01/01/2025',
    fim: process.env.PERIODO_FINAL || '31/07/2026',
  };
}
