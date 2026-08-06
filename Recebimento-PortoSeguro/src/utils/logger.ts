import winston from 'winston';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const logsDir = path.resolve(__dirname, '../../logs');

const colors = {
  error: '\x1b[31m',
  warn: '\x1b[33m',
  info: '\x1b[32m',
  debug: '\x1b[36m',
  reset: '\x1b[0m'
};

const icons = {
  error: '\u2717',
  warn: '\u26A0',
  info: '\u2713',
  debug: '\u25CF'
};

const consoleFormat = winston.format.printf(({ level, message, timestamp }) => {
  const color = colors[level as keyof typeof colors] || colors.reset;
  const icon = icons[level as keyof typeof icons] || '';
  return `${color}${icon} [${timestamp}] ${level.toUpperCase()}: ${message}${colors.reset}`;
});

const fileFormat = winston.format.printf(({ level, message, timestamp, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `[${timestamp}] ${level.toUpperCase()}: ${message}${metaStr}`;
});

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true })
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.timestamp({ format: 'HH:mm:ss' }),
        consoleFormat
      )
    }),
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        fileFormat
      ),
      maxsize: 5 * 1024 * 1024,
      maxFiles: 5
    }),
    new winston.transports.File({
      filename: path.join(logsDir, 'app.log'),
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        fileFormat
      ),
      maxsize: 5 * 1024 * 1024,
      maxFiles: 5
    })
  ],
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'exceptions.log')
    })
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'rejections.log')
    })
  ]
});

/**
 * Marcador de ETAPA de alto nivel no terminal: "▶ Etapa N/T: texto".
 * Ajuda a acompanhar em que fase o robo esta. So no terminal (o app.log ja
 * registra o passo-a-passo detalhado via logger.info).
 */
export function logEtapa(atual: number, total: number, texto: string): void {
  const CYAN = '\x1b[36m';
  const BOLD = '\x1b[1m';
  const RESET = '\x1b[0m';
  console.log(`\n${CYAN}${BOLD}▶ Etapa ${atual}/${total}: ${texto}${RESET}`);
}

export default logger;
