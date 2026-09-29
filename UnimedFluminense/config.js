// Configuração Unimed Leste Fluminense — Portal Connecta
// Demonstrativo de Pagamento + Demonstrativo de Análise da Conta Médica
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const USUARIO = process.env.UNIMEDFLU_USUARIO || '';
const SENHA = process.env.UNIMEDFLU_SENHA || '';
const URL_LOGIN = process.env.UNIMEDFLU_URL || 'https://remote.unimedlestefluminense.coop.br/connecta/';

if (!USUARIO || !SENHA) {
  throw new Error('UNIMEDFLU_USUARIO / UNIMEDFLU_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseCompetencia(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

// O <select> de Competência do portal usa o valor literal "AAAAMM" (ex.: 202512).
function gerarCompetencias(inicial, final) {
  const lista = [];
  let atual = inicial.yyyy * 12 + (inicial.mm - 1);
  const fim = final.yyyy * 12 + (final.mm - 1);
  while (atual <= fim) {
    const y = Math.floor(atual / 12);
    const m = (atual % 12) + 1;
    lista.push({ mm: m, yyyy: y, label: `${String(m).padStart(2, '0')}/${y}`, valor: `${y}${String(m).padStart(2, '0')}` });
    atual++;
  }
  return lista;
}

const COMPETENCIA_INICIAL = parseCompetencia(process.env.COMPETENCIA_INICIAL || '12/2025', 'COMPETENCIA_INICIAL');
const COMPETENCIA_FINAL = parseCompetencia(
  process.env.COMPETENCIA_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'COMPETENCIA_FINAL'
);

if (COMPETENCIA_INICIAL.yyyy * 12 + COMPETENCIA_INICIAL.mm > COMPETENCIA_FINAL.yyyy * 12 + COMPETENCIA_FINAL.mm) {
  throw new Error('COMPETENCIA_INICIAL não pode ser depois de COMPETENCIA_FINAL.');
}

const COMPETENCIAS = gerarCompetencias(COMPETENCIA_INICIAL, COMPETENCIA_FINAL);

const PASTA_BASE = process.env.PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.ROBO_HEADLESS ? process.env.ROBO_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'Unimed Fluminense';

// downloads/{Clínica}/{Convênio}/Demonstrativo de Pagamento|Análise de Conta Médica/
// — mesmo padrão usado em todos os robôs dessa clínica.
function pastaDemonstrativo(tipo) {
  const nomeTipo = tipo === 'AnaliseContas' ? PASTA_DEMONSTRATIVO_CONTA : PASTA_DEMONSTRATIVO_PAGAMENTO;
  return joinClinica(PASTA_BASE, getClinica(), CONVENIO, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  USUARIO,
  SENHA,
  URL_LOGIN,
  COMPETENCIAS,
  PASTA_BASE,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
