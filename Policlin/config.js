// Configuração Policlin — Demonstrativo de Análise de Contas e Demonstrativo de Pagamento
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const USUARIO = process.env.POLICLIN_USUARIO || '';
const SENHA = process.env.POLICLIN_SENHA || '';
const URL_BASE = (process.env.POLICLIN_URL || 'https://policlinsaude.com.br/tiss/').replace(/\/$/, '') + '/';
const URL_LOGIN = URL_BASE + 'htss603.aspx';

if (!USUARIO || !SENHA) {
  throw new Error('POLICLIN_USUARIO / POLICLIN_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

const MES_INICIAL = parseMes(process.env.POLICLIN_MES_INICIAL || '01/2025', 'POLICLIN_MES_INICIAL');
const MES_FINAL = parseMes(
  process.env.POLICLIN_MES_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'POLICLIN_MES_FINAL'
);

// Faixa em "meses desde o ano 0" pra comparar facil se um mes esta dentro do periodo pedido.
const MES_INICIAL_IDX = MES_INICIAL.yyyy * 12 + (MES_INICIAL.mm - 1);
const MES_FINAL_IDX = MES_FINAL.yyyy * 12 + (MES_FINAL.mm - 1);

function mesDentroDoPeriodo(mm, yyyy) {
  const idx = yyyy * 12 + (mm - 1);
  return idx >= MES_INICIAL_IDX && idx <= MES_FINAL_IDX;
}

// Lista de meses MM/YYYY do periodo, do mais antigo ao mais recente.
function listarMesesDoPeriodo() {
  const meses = [];
  let idx = MES_INICIAL_IDX;
  while (idx <= MES_FINAL_IDX) {
    const yyyy = Math.floor(idx / 12);
    const mm = (idx % 12) + 1;
    meses.push({ mm, yyyy });
    idx++;
  }
  return meses;
}

const PASTA_SAIDA = process.env.POLICLIN_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_TEMP = path.join(__dirname, 'downloads_temp');
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.POLICLIN_HEADLESS ? process.env.POLICLIN_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'Policlin';

// downloads/{Clínica}/Policlin/Demonstrativo de Análise de Contas|Demonstrativo de Pagamento/
// — mesmo padrão usado em todos os robôs dessa clínica.
function pastaDemonstrativo(tipo) {
  const nomeTipo = tipo === 'Pagamento' ? PASTA_DEMONSTRATIVO_PAGAMENTO : PASTA_DEMONSTRATIVO_CONTA;
  return joinClinica(PASTA_SAIDA, getClinica(), CONVENIO, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  USUARIO,
  SENHA,
  URL_BASE,
  URL_LOGIN,
  MES_INICIAL,
  MES_FINAL,
  mesDentroDoPeriodo,
  listarMesesDoPeriodo,
  PASTA_SAIDA,
  PASTA_TEMP,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
