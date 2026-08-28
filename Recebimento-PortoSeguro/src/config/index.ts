import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Config } from '../types/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const config: Config = {
  env: process.env.NODE_ENV || 'development',

  browser: {
    headless: process.env.HEADLESS === 'true',
    slowMo: parseInt(process.env.SLOW_MO || '0', 10),
    timeout: parseInt(process.env.TIMEOUT || '30000', 10)
  },

  urls: {
    base: 'https://prestadores.portosaude.com.br',
    login: 'https://prestadores.portosaude.com.br/portal-prestador/'
  }
};

export default config;
