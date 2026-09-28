import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { resolveDownloadsDir: resolveDownloadsDirShared } = require(path.join(process.cwd(), '..', 'lib', 'resolveDownloadsDir.js'));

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
    base: 'https://saude.sulamericaseguros.com.br',
    login: 'https://saude.sulamericaseguros.com.br/prestador/',
  },

  paths: {
    root: path.resolve(__dirname, '../..'),
    downloads: resolveDownloadsDir(),
    logs: path.resolve(__dirname, '../../logs'),
    screenshots: path.resolve(__dirname, '../../screenshots'),
  },

  log: {
    level: process.env.LOG_LEVEL || 'info',
  },

  convenio: process.env.CONVENIO || 'SULAMERICA',

  // Datas para pesquisa de demonstrativos
  // DATE_MODE: 'today' = usa data atual, 'custom' = usa DATE_INITIAL e DATE_FINAL
  demonstrativo: {
    mode: process.env.DATE_MODE || 'today',
    // Formato de entrada: DD/MM/YYYY
    dateInitial: process.env.DATE_INITIAL || '',
    dateFinal: process.env.DATE_FINAL || '',
  },
};

/**
 * Converte data de DD/MM/YYYY para YYYY-MM-DD
 */
function parseDate(dateStr: string): string {
  const [dia, mes, ano] = dateStr.split('/');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Retorna a data atual no formato YYYY-MM-DD
 */
function getToday(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Obtém as datas de pesquisa baseado no DATE_MODE
 */
export function getDatasConsulta(): { dataInicio: string; dataFim: string } {
  if (config.demonstrativo.mode === 'today') {
    const today = getToday();
    return { dataInicio: today, dataFim: today };
  }

  // Mode 'custom'
  return {
    dataInicio: parseDate(config.demonstrativo.dateInitial),
    dataFim: parseDate(config.demonstrativo.dateFinal),
  };
}

/**
 * Fatia o periodo (DATE_INITIAL..DATE_FINAL, formato DD/MM/YYYY) em intervalos
 * por MES fechado, retornando datas em YYYY-MM-DD (formato que as APIs da
 * Sulamerica esperam). Varremos mes a mes para nao depender de a busca por um
 * periodo longo funcionar (padrao alinhado com Bradesco/Cassi).
 *
 * O primeiro mes comeca no dia de DATE_INITIAL; o ultimo termina no dia de
 * DATE_FINAL; meses intermediarios sao integrais. No modo 'today' retorna um
 * unico intervalo com o dia atual.
 */
export function getMonthlySearchRanges(): Array<{ dataInicio: string; dataFim: string }> {
  if (config.demonstrativo.mode === 'today') {
    const today = getToday();
    return [{ dataInicio: today, dataFim: today }];
  }

  const [iniDia, iniMes, iniAno] = config.demonstrativo.dateInitial.split('/').map((n) => parseInt(n, 10));
  const [fimDia, fimMes, fimAno] = config.demonstrativo.dateFinal.split('/').map((n) => parseInt(n, 10));

  const pad = (n: number) => String(n).padStart(2, '0');
  const ultimoDia = (mes: number, ano: number) => new Date(ano, mes, 0).getDate();

  const ranges: Array<{ dataInicio: string; dataFim: string }> = [];
  let mes = iniMes;
  let ano = iniAno;

  while (ano < fimAno || (ano === fimAno && mes <= fimMes)) {
    const ehPrimeiro = mes === iniMes && ano === iniAno;
    const ehUltimo = mes === fimMes && ano === fimAno;
    const dIni = ehPrimeiro ? iniDia : 1;
    const dFim = ehUltimo ? fimDia : ultimoDia(mes, ano);

    ranges.push({
      dataInicio: `${ano}-${pad(mes)}-${pad(dIni)}`,
      dataFim: `${ano}-${pad(mes)}-${pad(dFim)}`,
    });

    mes++;
    if (mes > 12) {
      mes = 1;
      ano++;
    }
  }

  return ranges;
}

export const isDevelopment = config.env === 'development';
export const isProduction = config.env === 'production';
