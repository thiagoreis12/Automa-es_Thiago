import winston from 'winston';
import path from 'path';
import { config } from '../config/index.js';

const logDir = config.paths.logs;

export const logger = winston.createLogger({
  level: config.log.level,
  format: winston.format.combine(
    winston.format.timestamp({ format: 'HH:mm:ss' }),
    winston.format.printf(({ timestamp, level, message }) => {
      const c = level === 'error' ? '\x1b[31m' : level === 'warn' ? '\x1b[33m' : level === 'info' ? '\x1b[34m' : '\x1b[90m';
      return `${c}[${timestamp}]\x1b[0m ${message}`;
    })
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: path.join(logDir, 'app.log') }),
    new winston.transports.File({ filename: path.join(logDir, 'error.log'), level: 'error' }),
  ],
});

export function logHeader(title: string): void {
  logger.info('\n' + '═'.repeat(50));
  logger.info(`  ${title}`);
  logger.info('═'.repeat(50));
}

export function logEtapa(n: number, total: number, msg: string): void {
  logger.info(`\n▶ Etapa ${n}/${total}: ${msg}`);
}
