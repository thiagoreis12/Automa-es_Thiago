// Configuração Petrobras — Portal TISS (Extrato > Demonstrativo TISS)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const USUARIO = process.env.PETROBRAS_USUARIO || '';
const SENHA = process.env.PETROBRAS_SENHA || '';
const URL_LOGIN =
  process.env.PETROBRAS_URL || 'https://portaltiss.saudepetrobras.com.br/saudeweb/seguranca/login';

if (!USUARIO || !SENHA) {
  throw new Error(
    'PETROBRAS_USUARIO / PETROBRAS_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.'
  );
}

// Únicas opções aceitas pelo <select id="cmbPeriodo"> do portal (dias pra trás a
// partir de hoje). Não é um intervalo de datas livre — é sempre "últimos N dias".
const PERIODOS_DISPONIVEIS = [
  30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, 390, 420, 450, 480, 510, 540, 570, 600, 630, 660, 690, 720,
];

function parseData(dataTexto, nomeCampo) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((dataTexto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use DD/MM/YYYY): "${dataTexto}"`);
  const [, dd, mm, yyyy] = m;
  const data = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (data.getMonth() !== Number(mm) - 1) throw new Error(`${nomeCampo} inválida: "${dataTexto}"`);
  return data;
}

const DATA_INICIAL = process.env.PETROBRAS_DATA_INICIAL ? parseData(process.env.PETROBRAS_DATA_INICIAL, 'PETROBRAS_DATA_INICIAL') : null;

// downloads/{Clínica}/{Convênio}/Demonstrativo de Pagamento/ — mesmo padrão usado
// em todos os robôs dessa clínica (Assefaz, BNDES-FAPES, Caberj).
const PASTA_BASE = process.env.PETROBRAS_PASTA_SAIDA || path.join(__dirname, 'downloads');
const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}
function pastaDemonstrativo() {
  return path.join(PASTA_BASE, getClinica(), 'Petrobras', 'Demonstrativo de Pagamento');
}
function getPastaSaida() {
  return pastaDemonstrativo();
}

const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.PETROBRAS_HEADLESS ? process.env.PETROBRAS_HEADLESS !== 'false' : true;

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  pastaDemonstrativo,
  getPastaSaida,
  USUARIO,
  SENHA,
  URL_LOGIN,
  PERIODOS_DISPONIVEIS,
  DATA_INICIAL,
  PASTA_DEBUG,
  HEADLESS,
};
