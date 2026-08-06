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

  // O WAF do site (bot manager) bloqueia o Chromium headless e o Chromium de teste do
  // Playwright ("Acesso Negado") mesmo com IP e credenciais corretos — confirmado em teste.
  // Só o Chrome de verdade instalado na máquina, em modo NÃO headless, passa. Por isso rodamos
  // sempre com uma janela real do Chrome; 'minimized' deixa a janela minimizada (fora do
  // caminho, mas não invisível de fato); 'visible' abre a janela normalmente (para depurar).
  windowMode: process.env.WINDOW_MODE || 'minimized', // 'minimized' | 'visible'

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

  timeouts: {
    navigation: 60000,
    action: 20000,
    download: 90000,
  },

  // flat = tudo numa pasta por tipo (clínica); byOperadora = subpasta por operadora
  downloadLayout: 'byOperadora',

  paths: {
    downloadsDir: path.join(ROOT, 'downloads'),
    stateDir: path.join(ROOT, 'state'),
    logsDir: path.join(ROOT, 'logs'),
    contaMedicaDir: path.join(ROOT, 'downloads', 'Demonstrativo_Conta_Medica'),
    pagamentoDir: path.join(ROOT, 'downloads', 'Demonstrativo_Pagamento'),
  },

  urls: {
    home: 'https://credenciado.amil.com.br/home',
  },
};

function configureForClinic(clinic) {
  config.auth.username = clinic.username;
  config.auth.password = clinic.password;
  config.clinicName = clinic.name;
  config.downloadLayout = clinic.downloadLayout || 'flat';
  config.dateRange = clinic.dateRange || {
    mode: 'range',
    startMonthYear: '01/2025',
    endMonthYear: '07/2026',
  };

  const clinicRoot = path.join(ROOT, 'downloads', clinic.group || 'Pronto Baby', clinic.folderName);
  config.paths.downloadsDir = clinicRoot;
  config.paths.contaMedicaDir = path.join(clinicRoot, 'Demonstrativo de Conta');
  config.paths.pagamentoDir = path.join(clinicRoot, 'Demonstrativo de Pagamento');
  config.paths.stateDir = path.join(ROOT, 'state', clinic.group || 'Pronto Baby', clinic.folderName);

  for (const dir of [config.paths.contaMedicaDir, config.paths.pagamentoDir, config.paths.stateDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

config.configureForClinic = configureForClinic;

module.exports = config;
