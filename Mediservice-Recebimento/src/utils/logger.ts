import winston from 'winston';
import path from 'path';
import { config } from '@config/index';

const { combine, timestamp, printf, errors } = winston.format;

/**
 * Cores ANSI para terminal
 */
const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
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
};

/**
 * Formato para console
 */
const consoleFormat = printf(({ level, message, timestamp: ts }) => {
  const time = `${colors.gray}${ts}${colors.reset}`;
  let icon = icons.info;

  if (level === 'warn') icon = icons.warn;
  else if (level === 'error') icon = icons.error;
  else if (level === 'debug') icon = icons.debug;

  const msg = String(message);

  if (msg.includes('═') || msg.includes('─')) {
    return `${colors.gray}${msg}${colors.reset}`;
  }

  if (msg.includes('sucesso')) {
    return `${time} ${colors.green}${colors.bold}✓ ${msg}${colors.reset}`;
  }

  if (level === 'error') {
    return `${time} ${icon} ${colors.red}${msg}${colors.reset}`;
  }

  if (level === 'warn') {
    return `${time} ${icon} ${colors.yellow}${msg}${colors.reset}`;
  }

  return `${time} ${icon} ${msg}`;
});

/**
 * Formato para arquivo
 */
const fileFormat = printf(({ level, message, timestamp: ts, stack }) => {
  return `${ts} [${level.toUpperCase()}] ${stack || message}`;
});

/**
 * Logger profissional com Winston
 */
export const logger = winston.createLogger({
  level: config.logLevel,
  format: combine(
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    errors({ stack: true })
  ),
  transports: [
    new winston.transports.Console({
      format: combine(
        timestamp({ format: 'HH:mm:ss' }),
        consoleFormat
      )
    }),
    new winston.transports.File({
      filename: path.join(config.logsDir, 'app.log'),
      format: fileFormat,
      maxsize: 5242880,
      maxFiles: 5
    }),
    new winston.transports.File({
      filename: path.join(config.logsDir, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 5242880,
      maxFiles: 5
    })
  ],
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(config.logsDir, 'exceptions.log')
    })
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(config.logsDir, 'rejections.log')
    })
  ]
});

export const logHeader = (text: string): void => {
  console.log(`\n${colors.cyan}${colors.bold}${'═'.repeat(50)}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}  ${text}${colors.reset}`);
  console.log(`${colors.cyan}${colors.bold}${'═'.repeat(50)}${colors.reset}\n`);
};

export const logSection = (text: string): void => {
  console.log(`\n${colors.gray}${'─'.repeat(40)}${colors.reset}`);
  console.log(`${colors.white}${colors.bold}  ${text}${colors.reset}`);
  console.log(`${colors.gray}${'─'.repeat(40)}${colors.reset}`);
};

export const logSuccess = (text: string): void => {
  const now = new Date();
  const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
  console.log(`${colors.gray}${time}${colors.reset} ${colors.green}${colors.bold}✓ ${text}${colors.reset}`);
};

export function showSeparator(): void {
  console.log(`${colors.gray}${'─'.repeat(50)}${colors.reset}`);
}

/** Marcador de ETAPA de alto nivel no terminal: "▶ Etapa N/T: texto". */
export function logEtapa(atual: number, total: number, texto: string): void {
  console.log(`\n${colors.cyan}${colors.bold}▶ Etapa ${atual}/${total}: ${texto}${colors.reset}`);
}
