// Configuração Unimed SJC — Demonstrativo de Pagamento (CSV, Detalhado, Resumido)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { resolveDownloadsRoot, resolveSubclinica, joinClinica } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const USUARIO = process.env.UNIMEDSJC_USUARIO || '';
const SENHA = process.env.UNIMEDSJC_SENHA || '';
const URL_BASE = (process.env.UNIMEDSJC_URL || 'https://portaldoprestador.unimedsjc.coop.br/portal').replace(/\/$/, '');
const URL_HOME = URL_BASE + '/home';
const URL_DEMONSTRATIVO = URL_BASE + '/demonstrativo-pagamento';

if (!USUARIO || !SENHA) {
  throw new Error('UNIMEDSJC_USUARIO / UNIMEDSJC_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

const MES_INICIAL = parseMes(process.env.UNIMEDSJC_MES_INICIAL || '01/2025', 'UNIMEDSJC_MES_INICIAL');
const MES_FINAL = parseMes(
  process.env.UNIMEDSJC_MES_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'UNIMEDSJC_MES_FINAL'
);

const MES_INICIAL_IDX = MES_INICIAL.yyyy * 12 + (MES_INICIAL.mm - 1);
const MES_FINAL_IDX = MES_FINAL.yyyy * 12 + (MES_FINAL.mm - 1);

function mesDentroDoPeriodo(mm, yyyy) {
  const idx = yyyy * 12 + (mm - 1);
  return idx >= MES_INICIAL_IDX && idx <= MES_FINAL_IDX;
}

function anosDoPeriodo() {
  const anos = [];
  for (let ano = MES_INICIAL.yyyy; ano <= MES_FINAL.yyyy; ano++) anos.push(ano);
  return anos;
}

const PASTA_SAIDA = process.env.UNIMEDSJC_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_TEMP = path.join(__dirname, 'downloads_temp');
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.UNIMEDSJC_HEADLESS ? process.env.UNIMEDSJC_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'Unimed SJC';

// downloads/{Clínica}/Unimed SJC/Demonstrativo de Pagamento/
function pastaDemonstrativo() {
  return joinClinica(PASTA_SAIDA, getClinica(), CONVENIO, resolveSubclinica(), 'Demonstrativo de Pagamento');
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  USUARIO,
  SENHA,
  URL_BASE,
  URL_HOME,
  URL_DEMONSTRATIVO,
  MES_INICIAL,
  MES_FINAL,
  mesDentroDoPeriodo,
  anosDoPeriodo,
  PASTA_SAIDA,
  PASTA_TEMP,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
