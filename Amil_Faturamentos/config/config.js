require('dotenv').config();
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function sanitizeName(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '-').trim();
}

const CONVENIO = 'Amil';

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';

function getClinica() {
  return clinicaManager.get();
}

const { resolveDownloadsRoot, pathFaturamento } = require(path.join(ROOT, '..', 'lib', 'clinicaDownloads.js'));

function downloadsRoot() {
  return resolveDownloadsRoot(ROOT);
}

function refreshDownloadsRoot() {
  if (!config) return;
  config.clinica = getClinica();
  config.paths.downloadsDir = path.join(downloadsRoot(), sanitizeName(getClinica()), sanitizeName(CONVENIO));
}

async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  const info = await applyClinicaFromPortal(page, clinicaManager, portalKey);
  refreshDownloadsRoot();
  return info;
}

const config = {
  auth: {
    url: process.env.AMIL_URL || 'https://credenciado.amil.com.br/login',
    username: process.env.AMIL_USERNAME,
    password: process.env.AMIL_PASSWORD,
  },

  // Preferência de janela. A sessão tenta headless primeiro e, se o WAF bloquear
  // ("Acesso Negado"), faz fallback automático: headless -> minimized -> visible.
  windowMode: process.env.WINDOW_MODE || 'headless',

  clinica: getClinica(),
  convenio: CONVENIO,
  getClinica,
  detectarClinica,
  refreshDownloadsRoot,
  PORTAL_CLINICA_KEY,

  // Período total a varrer. O portal só aceita no máximo 31 dias por consulta, então
  // a automação divide esse intervalo em blocos de até 31 dias automaticamente.
  dateRange: {
    dataInicial: process.env.DATA_INICIAL || '01/01/2025',
    dataFinal: process.env.DATA_FINAL || formatDateBR(new Date()),
  },

  statusList: [
    { id: 'STATUS_CONFIRMADO', label: 'Confirmada', pasta: 'Confirmada' },
    { id: 'STATUS_PENDENTE', label: 'Pendente', pasta: 'Pendente' },
    { id: 'STATUS_CANCELADO', label: 'Cancelada', pasta: 'Cancelada' },
  ],

  timeouts: {
    navigation: 90000,
    action: 30000,
    download: 60000,
  },

  paths: {
    downloadsDir: path.join(downloadsRoot(), sanitizeName(getClinica()), sanitizeName(CONVENIO)),
    stateDir: path.join(ROOT, 'state'),
    logsDir: path.join(ROOT, 'logs'),
    debugDir: path.join(ROOT, 'debug'),
  },
};

function formatDateBR(date) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

// downloads/{Clínica}/{Convênio}/Faturamento/ — arquivos juntos (sem subpasta por mês)
function pastaStatus(_statusPasta) {
  const dir = pathFaturamento(getClinica(), CONVENIO);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

for (const dir of [config.paths.stateDir, config.paths.logsDir, config.paths.debugDir]) {
  fs.mkdirSync(dir, { recursive: true });
}

config.pastaStatus = pastaStatus;
config.sanitizeName = sanitizeName;
config.formatDateBR = formatDateBR;

module.exports = config;
