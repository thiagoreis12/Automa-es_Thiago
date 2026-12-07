// Configuração Petrobras — Portal TISS (Extrato > Demonstrativo TISS)
const path = require('path');
// PETROBRAS_ENV_FILE=.env.cotrel (ou outro) roda com o login/pasta de outra clínica,
// sem mexer no .env principal. Sem a variável, usa o .env.
const ENV_FILE = (process.env.PETROBRAS_ENV_FILE || '.env').trim();
require('dotenv').config({ path: path.isAbsolute(ENV_FILE) ? ENV_FILE : path.join(__dirname, ENV_FILE) });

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
// Opcional: só baixa pagamentos com data de pagamento até esta data (DD/MM/YYYY).
const DATA_FINAL = process.env.PETROBRAS_DATA_FINAL ? parseData(process.env.PETROBRAS_DATA_FINAL, 'PETROBRAS_DATA_FINAL') : null;
if (DATA_INICIAL && DATA_FINAL && DATA_INICIAL > DATA_FINAL) {
  throw new Error('PETROBRAS_DATA_INICIAL não pode ser depois de PETROBRAS_DATA_FINAL.');
}

// true (padrão) = baixa os XML direto pelas rotas internas do portal (sem clicar nas telas).
// false = fluxo antigo, clicando lupa → lote → botão XML.
const USAR_API = (process.env.USAR_API ?? 'true').trim().toLowerCase() !== 'false';

// Pasta externa: Arquivos_Dowloads_Clínicas/{Clínica}/Petrobras/… (lib/clinicaDownloads.js)
const {
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  pathClinicaConvenio,
  resolveSubclinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));
const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}
function pastaDemonstrativo() {
  const override = process.env.PETROBRAS_PASTA_SAIDA?.trim();
  if (override) {
    return path.join(
      path.isAbsolute(override) ? override : path.join(__dirname, override),
      getClinica(),
      'Petrobras',
      resolveSubclinica(),
      PASTA_DEMONSTRATIVO_PAGAMENTO
    );
  }
  return pathClinicaConvenio(getClinica(), 'Petrobras', PASTA_DEMONSTRATIVO_PAGAMENTO);
}
function pastaAnaliseConta() {
  const override = process.env.PETROBRAS_PASTA_SAIDA?.trim();
  if (override) {
    return path.join(
      path.isAbsolute(override) ? override : path.join(__dirname, override),
      getClinica(),
      'Petrobras',
      resolveSubclinica(),
      PASTA_DEMONSTRATIVO_CONTA
    );
  }
  return pathClinicaConvenio(getClinica(), 'Petrobras', PASTA_DEMONSTRATIVO_CONTA);
}
function getPastaSaida() {
  return pastaDemonstrativo();
}
function getPastaAnalise() {
  return pastaAnaliseConta();
}

/** Se PETROBRAS_DIAS estiver definido (ex.: 270), usa esse valor do select do portal. */
function getPeriodoDiasFixo() {
  const raw = (process.env.PETROBRAS_DIAS || '').trim();
  if (!raw) return null;
  const dias = parseInt(raw, 10);
  if (!PERIODOS_DISPONIVEIS.includes(dias)) {
    throw new Error(`PETROBRAS_DIAS=${dias} não existe no portal. Opções: ${PERIODOS_DISPONIVEIS.join(', ')}`);
  }
  return dias;
}

const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.PETROBRAS_HEADLESS ? process.env.PETROBRAS_HEADLESS !== 'false' : true;

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  pastaDemonstrativo,
  pastaAnaliseConta,
  getPastaSaida,
  getPastaAnalise,
  getPeriodoDiasFixo,
  USUARIO,
  SENHA,
  URL_LOGIN,
  PERIODOS_DISPONIVEIS,
  DATA_INICIAL,
  DATA_FINAL,
  USAR_API,
  ENV_FILE,
  PASTA_DEBUG,
  HEADLESS,
};
