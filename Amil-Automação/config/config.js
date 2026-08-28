require('dotenv').config();
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

const config = {
  auth: {
    url: process.env.AMIL_URL || 'https://credenciado.amil.com.br/login',
    username: process.env.AMIL_USERNAME,
    password: process.env.AMIL_PASSWORD,
  },

  // Preferência de janela. A sessão tenta headless primeiro e, se o WAF bloquear
  // ("Acesso Negado"), faz fallback automático: headless → minimized → visible.
  // minimized = Chrome real fora da tela; visible = janela normal (debug).
  windowMode: process.env.WINDOW_MODE || 'headless', // 'headless' | 'minimized' | 'visible'

  // Controla quais meses/anos serão baixados em cada relatório.
  // mode: 'all'   -> baixa todo o histórico disponível nos dropdowns/links do site.
  // mode: 'range' -> baixa somente entre startMonthYear e endMonthYear (formato 'MM/AAAA').
  dateRange: {
    mode: 'all',
    startMonthYear: null, // ex: '01/2024'
    endMonthYear: null, // ex: '07/2026'
  },

  // Permite rodar só um dos dois relatórios (útil para depurar).
  reports: {
    contaMedica: true,
    pagamento: true,
  },

  // Sessão do SisAmil expira com inatividade; monthlySession faz relogin a cada mês.
  // download alto porque o XML às vezes demora / abre popup antes de disparar o arquivo.
  timeouts: {
    navigation: 90000,
    action: 30000,
    download: 120000,
  },

  // Pausa entre meses (relogin) — dá tempo do portal liberar a sessão anterior.
  pauseBetweenMonthsMs: Number(process.env.PAUSE_BETWEEN_MONTHS_MS || 15000),

  // byOperadora = Clínica/Convênio/Demonstrativo/Operadora | flat = sem pasta de operadora
  downloadLayout: 'byOperadora',

  paths: {
    downloadsRoot: (() => {
      const env = process.env.DOWNLOADS_DIR?.trim();
      if (!env) return path.join(ROOT, 'downloads');
      return path.isAbsolute(env) ? env : path.join(ROOT, env);
    })(),
    downloadsDir: (() => {
      const env = process.env.DOWNLOADS_DIR?.trim();
      if (!env) return path.join(ROOT, 'downloads');
      return path.isAbsolute(env) ? env : path.join(ROOT, env);
    })(),
    stateDir: path.join(ROOT, 'state'),
    logsDir: path.join(ROOT, 'logs'),
    contaMedicaDir: path.join(ROOT, 'downloads', 'Demonstrativo de Conta'),
    pagamentoDir: path.join(ROOT, 'downloads', 'Demonstrativo de Pagamento'),
  },

  urls: {
    home: 'https://credenciado.amil.com.br/home',
  },
};

function configureForClinic(clinic) {
  config.auth.username = clinic.username;
  config.auth.password = clinic.password;
  config.clinicName = clinic.name;
  config.convenioName = clinic.convenio || 'Amil';
  config.downloadLayout = clinic.downloadLayout || 'byOperadora';
  config.dateRange = clinic.dateRange || {
    mode: 'range',
    startMonthYear: '01/2025',
    endMonthYear: '07/2026',
  };

  // downloads/{Clínica}/{Convênio}/{Demonstrativo}/[{Operadora}/]
  const clinicFolder = clinic.folderName || clinic.name;
  const convenioFolder = clinic.convenio || 'Amil';
  const baseDownloads = config.paths.downloadsRoot;
  const clinicRoot = path.join(baseDownloads, clinicFolder, convenioFolder);
  config.paths.downloadsDir = clinicRoot;
  config.paths.contaMedicaDir = path.join(clinicRoot, 'Demonstrativo de Conta');
  config.paths.pagamentoDir = path.join(clinicRoot, 'Demonstrativo de Pagamento');
  config.paths.stateDir = path.join(ROOT, 'state', clinicFolder, convenioFolder);

  for (const dir of [config.paths.contaMedicaDir, config.paths.pagamentoDir, config.paths.stateDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

config.configureForClinic = configureForClinic;

module.exports = config;
