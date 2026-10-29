require('dotenv').config();
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const {
  resolveDownloadsRoot,
  pathClinicaConvenio,
  resolveClinicaFolderName,
} = require(path.join(ROOT, '..', 'lib', 'clinicaDownloads.js'));

function sanitizeName(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '-').trim();
}

const CONTAS_FILE = path.join(ROOT, process.env.CONTAS_FILE || 'contas.local.json');

/** Cada conta do portal = uma unidade da rede (subclinica) com e-mail/senha proprios. */
function loadContas() {
  if (!fs.existsSync(CONTAS_FILE)) {
    throw new Error(`Arquivo de contas nao encontrado: ${CONTAS_FILE} (copie de contas.local.example.json)`);
  }
  const contas = JSON.parse(fs.readFileSync(CONTAS_FILE, 'utf-8'));
  if (!Array.isArray(contas)) throw new Error(`${CONTAS_FILE} deve conter um array de contas`);
  return contas.filter((c) => c && c.id && c.email && c.senha);
}

const config = {
  auth: {
    url: process.env.PORTAL_URL || 'https://portalconectasaude.com.br',
    email: process.env.PORTAL_EMAIL,
    senha: process.env.PORTAL_SENHA,
  },

  // headless (padrão) | visible (debug, abre a janela do Chrome)
  windowMode: process.env.WINDOW_MODE || 'headless',

  clinicName: process.env.CLINIC_NAME || 'Pronto Baby',

  // Vazio = varre TODAS as operadoras do select2 (Assefaz, Fapes, Pasa, Telos, ...).
  // Para limitar: OPERADORA_FILTRO=PASA
  operadoraFiltro: (process.env.OPERADORA_FILTRO ?? '').trim(),

  // Competência (mês/ano) a baixar.
  dateRange: {
    startMonthYear: process.env.START_MONTH_YEAR || null, // 'MM/AAAA'
    endMonthYear: process.env.END_MONTH_YEAR || null, // 'MM/AAAA'
  },

  timeouts: {
    navigation: 60000,
    action: 20000,
    // A geração do XML depende da operadora responder ao portal ("Comunicando com a
    // operadora..."), por isso o timeout de download é bem folgado.
    download: Number(process.env.DOWNLOAD_TIMEOUT_MS || 300000),
  },

  paths: {
    downloadsDir: resolveDownloadsRoot(ROOT),
    logsDir: path.join(ROOT, 'logs'),
  },

  urls: {
    home: 'https://portalconectasaude.com.br/Dashboard/IndexPrestador',
    pagamento: 'https://portalconectasaude.com.br/Demonstrativos/Pagamento/Demonstrativos',
    analiseConta: 'https://portalconectasaude.com.br/Demonstrativos/AnaliseConta/Index',
  },
};

// Arquivos_Dowloads_Clínicas/{Clínica}/{Operadora}/{Subclinica}/{Demonstrativo}/ — operadora =
// primeiro trecho do dropdown (ex.: ASSEFAZ, FAPES, PASA/AMS VALE, TELOS).
function demonstrativoDir(operadoraShortName, demonstrativoLabel) {
  const dir = pathClinicaConvenio(
    resolveClinicaFolderName(config.clinicName),
    sanitizeName(operadoraShortName),
    demonstrativoLabel
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

config.sanitizeName = sanitizeName;
config.demonstrativoDir = demonstrativoDir;
config.loadContas = loadContas;

module.exports = config;
