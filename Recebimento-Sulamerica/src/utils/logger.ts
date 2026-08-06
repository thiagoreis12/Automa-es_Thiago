import winston from 'winston';
import path from 'path';
import fs from 'fs';
import { config } from '../config/index.js';

// Cores ANSI
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
};

// Ícones por nível
const icons = {
  error: `${colors.red}[X]${colors.reset}`,
  warn: `${colors.yellow}[!]${colors.reset}`,
  info: `${colors.blue}[i]${colors.reset}`,
  debug: `${colors.gray}[D]${colors.reset}`,
};

// Garante que o diretório de logs existe
const logsDir = config.paths.logs;
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Formato customizado para console
const consoleFormat = winston.format.printf(({ level, message, timestamp }) => {
  const icon = icons[level as keyof typeof icons] || '[?]';
  const time = `${colors.gray}${timestamp}${colors.reset}`;
  return `${time} ${icon} ${message}`;
});

// Formato para arquivos
const fileFormat = winston.format.printf(({ level, message, timestamp }) => {
  return `${timestamp} [${level.toUpperCase()}] ${message}`;
});

export const logger = winston.createLogger({
  level: config.log.level,
  transports: [
    // Console com cores
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.timestamp({ format: 'HH:mm:ss' }),
        consoleFormat
      ),
    }),
    // Arquivo de log geral
    new winston.transports.File({
      filename: path.join(logsDir, 'app.log'),
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        fileFormat
      ),
    }),
    // Arquivo somente para erros
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        fileFormat
      ),
    }),
  ],
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'exceptions.log'),
    }),
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'rejections.log'),
    }),
  ],
});

/** Marcador de ETAPA de alto nivel no terminal: "▶ Etapa N/T: texto". */
export const logEtapa = (atual: number, total: number, texto: string) => {
  const bold = '\x1b[1m';
  console.log(`\n${colors.cyan}${bold}▶ Etapa ${atual}/${total}: ${texto}${colors.reset}`);
};

// Helper para logs com contexto de empresa
export const createCompanyLogger = (companyId: string) => {
  return {
    info: (message: string) => logger.info(`[${companyId}] ${message}`),
    warn: (message: string) => logger.warn(`[${companyId}] ${message}`),
    error: (message: string) => logger.error(`[${companyId}] ${message}`),
    debug: (message: string) => logger.debug(`[${companyId}] ${message}`),
  };
};
