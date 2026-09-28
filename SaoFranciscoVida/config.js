// Configuração São Francisco Vida — Demonstrativo de Pagamento e Demonstrativo de Análise
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const USUARIO = process.env.SFVIDA_USUARIO || '';
const SENHA = process.env.SFVIDA_SENHA || '';
const URL_BASE = (process.env.SFVIDA_URL || 'https://portal.sfvida.com.br/').replace(/\/$/, '') + '/';
const URL_LOGIN = URL_BASE + 'index.jsp';

if (!USUARIO || !SENHA) {
  throw new Error('SFVIDA_USUARIO / SFVIDA_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

const MES_INICIAL = parseMes(process.env.SFVIDA_MES_INICIAL || '01/2025', 'SFVIDA_MES_INICIAL');
const MES_FINAL = parseMes(
  process.env.SFVIDA_MES_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'SFVIDA_MES_FINAL'
);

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

function ultimoDiaDoMes(mm, yyyy) {
  return new Date(yyyy, mm, 0).getDate();
}

// A tela do portal só considera Mês/Ano do filtro (dia é ignorado), mas preenchemos
// dia 01 até o último dia do mês mesmo assim, pra ficar coerente com a UI.
const PERIODO_DTINICIO = `01/${String(MES_INICIAL.mm).padStart(2, '0')}/${MES_INICIAL.yyyy}`;
const PERIODO_DTFIM = `${String(ultimoDiaDoMes(MES_FINAL.mm, MES_FINAL.yyyy)).padStart(2, '0')}/${String(MES_FINAL.mm).padStart(2, '0')}/${MES_FINAL.yyyy}`;

const PASTA_SAIDA = process.env.SFVIDA_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_TEMP = path.join(__dirname, 'downloads_temp');
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.SFVIDA_HEADLESS ? process.env.SFVIDA_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'São Francisco Vida';

// downloads/{Clínica}/São Francisco Vida/Demonstrativo de Pagamento|Demonstrativo de Análise de Contas/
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
  PERIODO_DTINICIO,
  PERIODO_DTFIM,
  PASTA_SAIDA,
  PASTA_TEMP,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
