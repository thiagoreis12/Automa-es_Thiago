import winston from 'winston';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '@config/index.js';

if (!fs.existsSync(config.paths.logs)) {
  fs.mkdirSync(config.paths.logs, { recursive: true });
}

const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  white: '\x1b[37m',
};

const icons = {
  info: `${colors.green}✓${colors.reset}`,
  warn: `${colors.yellow}⚠${colors.reset}`,
  error: `${colors.red}✗${colors.reset}`,
};

const consoleFormat = winston.format.printf(({ level, message, timestamp }) => {
  const time = `${colors.gray}${timestamp}${colors.reset}`;
  const msg = String(message);
  let icon = icons.info;

  if (level === 'warn') icon = icons.warn;
  if (level === 'error') icon = icons.error;

  if (msg.includes('═') || msg.includes('─')) {
    return `${colors.gray}${msg}${colors.reset}`;
  }

  if (level === 'error') return `${time} ${icon} ${colors.red}${msg}${colors.reset}`;
  if (level === 'warn') return `${time} ${icon} ${colors.yellow}${msg}${colors.reset}`;
  return `${time} ${icon} ${msg}`;
});

const fileFormat = winston.format.printf(({ level, message, timestamp, stack }) => {
  return `${timestamp} [${level.toUpperCase()}] ${stack || message}`;
});

export const logger = winston.createLogger({
  level: config.log.level,
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true })
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.timestamp({ format: 'HH:mm:ss' }),
        consoleFormat
      ),
    }),
    new winston.transports.File({
      filename: path.join(config.paths.logs, 'app.log'),
      format: fileFormat,
      maxsize: 5242880,
      maxFiles: 5,
    }),
    new winston.transports.File({
      filename: path.join(config.paths.logs, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 5242880,
      maxFiles: 5,
    }),
  ],
});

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

export const logEtapa = (atual: number, total: number, texto: string) => {
  console.log(`\n${colors.cyan}${colors.bold}▶ Etapa ${atual}/${total}: ${texto}${colors.reset}`);
};
