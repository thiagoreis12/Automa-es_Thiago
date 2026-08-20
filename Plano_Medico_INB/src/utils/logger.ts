import winston from 'winston';
import { config } from '../config/index.js';

export const logger = winston.createLogger({
  level: config.log.level,
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.printf(({ timestamp, level, message }) => `${timestamp} [${level.toUpperCase()}] ${message}`)
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: `${config.paths.logs}/app.log` }),
    new winston.transports.File({ filename: `${config.paths.logs}/error.log`, level: 'error' }),
  ],
});
