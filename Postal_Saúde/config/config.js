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

const config = {
  auth: {
    url: process.env.PORTAL_URL || 'https://portalconectasaude.com.br',
    email: process.env.PORTAL_EMAIL,
    senha: process.env.PORTAL_SENHA,
  },

  // headless (padrão) | visible (debug, abre a janela do Chrome)
  windowMode: process.env.WINDOW_MODE || 'headless',

  clinicName: process.env.CLINIC_NAME || 'Santa Casa de Misericórdia de Cruzeiro',

  // Competência (mês/ano) a baixar em cada operadora encontrada no dropdown do site.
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
    downloadsDir: (() => {
      const env = process.env.DOWNLOADS_DIR?.trim();
      if (!env) return resolveDownloadsRoot(ROOT);
      return path.isAbsolute(env) ? env : path.join(ROOT, env);
    })(),
    logsDir: path.join(ROOT, 'logs'),
  },

  urls: {
    home: 'https://portalconectasaude.com.br/Dashboard/IndexPrestador',
    pagamento: 'https://portalconectasaude.com.br/Demonstrativos/Pagamento/Demonstrativos',
    analiseConta: 'https://portalconectasaude.com.br/Demonstrativos/AnaliseConta/Index',
  },
};

// downloads/{Clínica}/{Operadora}/{Demonstrativo}/arquivo.xml — todos os meses juntos,
// sem subpasta por mês (conforme pedido).
function demonstrativoDir(operadoraText, demonstrativoLabel) {
  const dir = process.env.DOWNLOADS_DIR?.trim()
    ? path.join(
        config.paths.downloadsDir,
        sanitizeName(config.clinicName),
        sanitizeName(operadoraText),
        demonstrativoLabel
      )
    : pathClinicaConvenio(
        resolveClinicaFolderName(config.clinicName),
        sanitizeName(operadoraText),
        demonstrativoLabel
      );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

config.sanitizeName = sanitizeName;
config.demonstrativoDir = demonstrativoDir;

module.exports = config;
