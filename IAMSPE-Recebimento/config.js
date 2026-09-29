// Configuração IAMSPE — Portal Prestador (Faturamento > Movimento Recebido)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { pathFaturamento } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));
const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));

const URL_PORTAL = process.env.IAMSPE_URL || 'https://portal-prestador.iamspe.sp.gov.br/faturamento';
const NOME_CONVENIO = 'IAMSPE';

function hojeDDMMYYYY() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function parseData(dataTexto, nomeCampo) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((dataTexto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use DD/MM/YYYY): "${dataTexto}"`);
  const [, dd, mm, yyyy] = m;
  const data = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (data.getMonth() !== Number(mm) - 1) throw new Error(`${nomeCampo} inválida: "${dataTexto}"`);
  return data;
}

const DATE_INITIAL = process.env.IAMSPE_DATE_INITIAL || '01/01/2025';
const DATE_FINAL = process.env.IAMSPE_DATE_FINAL || hojeDDMMYYYY();

const DATA_INICIAL = parseData(DATE_INITIAL, 'IAMSPE_DATE_INITIAL');
const DATA_FINAL = parseData(DATE_FINAL, 'IAMSPE_DATE_FINAL');

if (DATA_INICIAL > DATA_FINAL) {
  throw new Error('IAMSPE_DATE_INITIAL não pode ser depois de IAMSPE_DATE_FINAL.');
}

let CHUNK_MESES = parseInt(process.env.IAMSPE_CHUNK_MESES || '2', 10);
if (!Number.isFinite(CHUNK_MESES) || CHUNK_MESES < 1) CHUNK_MESES = 1;
if (CHUNK_MESES > 2) CHUNK_MESES = 2;

const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.IAMSPE_HEADLESS ? process.env.IAMSPE_HEADLESS !== 'false' : true;
const COLUNA_ANEXO = process.env.IAMSPE_COLUNA_ANEXO || 'Analítico';

const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() {
  return clinicaManager.get();
}
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

/** Arquivos_Dowloads_Clínicas/{clínica}/IAMSPE/Faturamento/ */
function pastaFaturamentoClinica(nomeEmpresaFallback) {
  const clinica = getClinica() || nomeEmpresaFallback;
  return pathFaturamento(clinica, NOME_CONVENIO);
}

const PASTA_SAIDA = process.env.IAMSPE_PASTA_SAIDA || pastaFaturamentoClinica('Clinica');

module.exports = {
  URL_PORTAL,
  DATA_INICIAL,
  DATA_FINAL,
  CHUNK_MESES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  HEADLESS,
  COLUNA_ANEXO,
  NOME_CONVENIO,
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  pastaFaturamentoClinica,
};
