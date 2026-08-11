import winston from 'winston';
import * as path from 'path';
import { mkdirSync } from 'fs';
import { config } from '@config/index.js';

// Garante que o diretorio de logs exista antes dos File transports do Winston
// (evita ENOENT em ambientes onde logs/ ainda nao foi criado, ex.: primeira run/CI).
mkdirSync(config.paths.logs, { recursive: true });

const { combine, timestamp, printf, errors } = winston.format;

/**
 * Cores ANSI para terminal
 */
const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',

  // Cores
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  white: '\x1b[37m',
};

/**
 * Icones para diferentes tipos de log
 */
const icons = {
  info: `${colors.green}✓${colors.reset}`,
  warn: `${colors.yellow}⚠${colors.reset}`,
  error: `${colors.red}✗${colors.reset}`,
  debug: `${colors.cyan}●${colors.reset}`,
  success: `${colors.green}✓${colors.reset}`,
};

/**
 * Formato para console - limpo e profissional
 */
const consoleFormat = printf(({ level, message, timestamp }) => {
  const time = `${colors.gray}${timestamp}${colors.reset}`;

  let icon = icons.info;

  if (level === 'warn') {
    icon = icons.warn;
  } else if (level === 'error') {
    icon = icons.error;
  } else if (level === 'debug') {
    icon = icons.debug;
  }

  // Formata mensagens especiais
  const msg = String(message);

  // Headers/separadores
  if (msg.includes('═') || msg.includes('─') || msg.startsWith('==')) {
    return `${colors.gray}${msg}${colors.reset}`;
  }

  // Progresso de protocolos
  if (msg.match(/^Processando protocolo \d+ de \d+/)) {
    return `\n${colors.cyan}${colors.bold}▶ ${msg}${colors.reset}`;
  }

  // Sucesso final
  if (msg.includes('Processamento concluido') || msg.includes('processados com sucesso')) {
    return `${time} ${colors.green}${colors.bold}✓ ${msg}${colors.reset}`;
  }

  // Erros
  if (level === 'error') {
    return `${time} ${icon} ${colors.red}${msg}${colors.reset}`;
  }

  // Warnings
  if (level === 'warn') {
    return `${time} ${icon} ${colors.yellow}${msg}${colors.reset}`;
  }

  // Mensagens normais - mais compactas
  return `${time} ${icon} ${msg}`;
});

/**
 * Formato para arquivo - completo
 */
const fileFormat = printf(({ level, message, timestamp, stack }) => {
  return `${timestamp} [${level.toUpperCase()}] ${stack || message}`;
});

/**
 * Logger profissional com Winston
 */
export const logger = winston.createLogger({
  level: config.log.level,
  format: combine(
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    errors({ stack: true })
  ),
  transports: [
    // Console - formato limpo
    new winston.transports.Console({
      format: combine(
        timestamp({ format: 'HH:mm:ss' }),
        consoleFormat
      )
    }),
    // Arquivo de logs gerais
    new winston.transports.File({
      filename: path.join(config.paths.logs, 'app.log'),
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5
    }),
    // Arquivo separado para erros
    new winston.transports.File({
      filename: path.join(config.paths.logs, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 5242880,
      maxFiles: 5
    })
  ],
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(config.paths.logs, 'exceptions.log')
    })
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(config.paths.logs, 'rejections.log')
    })
  ]
});

/**
 * Funcoes auxiliares para logs formatados
 */
export const logHeader = (text: string) => {
  console.log(`\n${colors.cyan}${colors.bold}${'═'.repeat(50)}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}  ${text}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}${'═'.repeat(50)}${colors.reset}\n`);
};

export const logSection = (text: string) => {
  console.log(`\n${colors.gray}${'─'.repeat(40)}${colors.reset}`);
  console.log(`${colors.white}${colors.bold}  ${text}${colors.reset}`);
  console.log(`${colors.gray}${'─'.repeat(40)}${colors.reset}`);
};

export const logSuccess = (text: string) => {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  console.log(`${colors.gray}${time}${colors.reset} ${colors.green}${colors.bold}✓ ${text}${colors.reset}`);
};

/** Marcador de ETAPA de alto nivel no terminal: "▶ Etapa N/T: texto". */
export const logEtapa = (atual: number, total: number, texto: string) => {
  console.log(`\n${colors.cyan}${colors.bold}▶ Etapa ${atual}/${total}: ${texto}${colors.reset}`);
};
