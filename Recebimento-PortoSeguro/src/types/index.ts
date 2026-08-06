export interface Company {
  id: string;
  name: string;
  login: string;
  password: string;
  providerCode: string;
  cnpj: string;
  cnes: string;
}

export interface CapturedApi {
  method: string;
  url: string;
  headers: Record<string, string>;
  postData?: string;
  timestamp: string;
}

export interface CompaniesMap {
  [key: string]: Company;
}

export interface Config {
  env: string;
  browser: BrowserConfig;
  urls: Urls;
}

export interface BrowserConfig {
  headless: boolean;
  slowMo: number;
  timeout: number;
}

export interface Urls {
  base: string;
  login: string;
}

export interface LoginResult {
  success: boolean;
  message: string;
  error?: Error;
}

export interface NavigationResult {
  success: boolean;
  url: string;
  error?: Error;
}
