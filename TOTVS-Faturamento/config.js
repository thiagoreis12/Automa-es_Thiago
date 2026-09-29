// Configuração TOTVS Faturamento (Portal HAT / Caberj-Integral Saúde) — Lotes de
// faturamento (XML)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { resolveDownloadsRoot, pathLotesFaturamento } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const LOGIN = process.env.TOTVS_LOGIN || '';
const SENHA = process.env.TOTVS_SENHA || '';
const URL_BASE = (process.env.TOTVS_URL || 'https://hat.totvs.com.br/').replace(/\/$/, '');

if (!LOGIN || !SENHA) {
  throw new Error('TOTVS_LOGIN / TOTVS_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

// yyyy*12+mm em número único e comparável (facilita checar se uma Data Protocolo
// cai dentro do período, sem lidar com Date/timezone).
function comparavel({ mm, yyyy }) {
  return yyyy * 12 + mm;
}

function gerarMeses(inicial, final) {
  const lista = [];
  let atual = comparavel(inicial);
  const fim = comparavel(final);
  while (atual <= fim) {
    const y = Math.floor((atual - 1) / 12);
    const m = atual - y * 12;
    lista.push({ mm: m, yyyy: y, label: `${String(m).padStart(2, '0')}-${y}`, filtro: `${String(m).padStart(2, '0')}/${y}` });
    atual++;
  }
  return lista;
}

const MES_INICIAL = parseMes(process.env.TOTVS_MES_INICIAL || '12/2025', 'TOTVS_MES_INICIAL');
const MES_FINAL = parseMes(
  process.env.TOTVS_MES_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'TOTVS_MES_FINAL'
);
const MESES = gerarMeses(MES_INICIAL, MES_FINAL);

const PASTA_SAIDA = process.env.TOTVS_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_DEBUG = path.join(__dirname, 'debug');
const PASTA_TEMP_DOWNLOAD = path.join(__dirname, 'temp_download');
const HEADLESS = process.env.TOTVS_HEADLESS ? process.env.TOTVS_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'totvs';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'Integral Saúde';

// downloads/{Clínica}/{Convênio}/Lotes de Faturamento (XML)/ — mesmo padrão usado em
// todos os robôs dessa clínica.
function pastaDemonstrativo() {
  return pathLotesFaturamento(getClinica(), CONVENIO);
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  LOGIN,
  SENHA,
  URL_BASE,
  MES_INICIAL,
  MES_FINAL,
  MESES,
  comparavel,
  PASTA_SAIDA,
  PASTA_DEBUG,
  PASTA_TEMP_DOWNLOAD,
  HEADLESS,
  pastaDemonstrativo,
};
