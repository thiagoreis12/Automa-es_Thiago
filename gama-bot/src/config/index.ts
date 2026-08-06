import 'dotenv/config';
import path from 'node:path';

const asBool = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true';
};

const asInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const ROOT_DIR = path.resolve(process.cwd());

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  isProduction: (process.env.NODE_ENV ?? 'development') === 'production',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'info',
};

export const browserConfig = {
  headless: asBool(process.env.HEADLESS, true),
  slowMo: asInt(process.env.SLOW_MO, 0),
  timeout: asInt(process.env.TIMEOUT, 30000),
};

export const loginConfig = {
  maxAttempts: asInt(process.env.LOGIN_MAX_ATTEMPTS, 3),
};

export const urls = {
  base: (process.env.BASE_URL ?? 'https://gama.topsaudehub.com.br/PortalCredenciado').replace(/\/$/, ''),
  get login(): string {
    return this.base;
  },
};

export const dateRangeConfig = {
  initial: process.env.DATE_INITIAL ?? '01/2026',
  final: process.env.DATE_FINAL ?? '06/2026',
};

export const dirs = {
  downloads: path.join(ROOT_DIR, 'downloads'),
  logs: path.join(ROOT_DIR, 'logs'),
  screenshots: path.join(ROOT_DIR, 'screenshots'),
};

// Os dois tipos de demonstrativo disponiveis no menu suspenso do portal.
// O href do "Demonstrativo de Conta Medica" foi confirmado inspecionando o
// portal. O de "Demonstrativo de Pagamento" segue o mesmo padrao de URL
// (mesma controller/acao, trocando o nome) - confirme no portal antes do
// primeiro uso e ajuste aqui se necessario.
export const DEMONSTRATIVOS = {
  CONTA_MEDICA: {
    tipo: 'ContaMedica',
    label: 'Demonstrativo de Conta Médica',
    dataHref:
      '/PortalCredenciado/HomePortalCredenciado/Demonstrativos/DemonstrativoContaMedica?tituloFuncao=Demonstrativo de Conta Médica',
  },
  PAGAMENTO: {
    tipo: 'Pagamento',
    label: 'Demonstrativo de Pagamento',
    // TODO: confirmar o data-href exato no menu do portal (este e um "melhor
    // palpite" seguindo o padrao do Conta Medica).
    dataHref:
      '/PortalCredenciado/HomePortalCredenciado/Demonstrativos/DemonstrativoPagamento?tituloFuncao=Demonstrativo de Pagamento',
  },
} as const;

export type DemonstrativoKey = keyof typeof DEMONSTRATIVOS;
