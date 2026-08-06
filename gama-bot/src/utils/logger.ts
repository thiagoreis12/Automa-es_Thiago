import winston from 'winston';
import path from 'node:path';
import { env, dirs } from '@config/index.js';

export const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
      const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
      return `[${timestamp}] ${level.toUpperCase()}: ${message}${metaStr}`;
    })
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: path.join(dirs.logs, 'gama-bot.log') }),
    new winston.transports.File({
      filename: path.join(dirs.logs, 'gama-bot-error.log'),
      level: 'error',
    }),
  ],
});
