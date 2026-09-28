// Configuração Integral Saúde — Demonstrativo de Pagamento e Análise de Conta Médica
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const LOGIN = process.env.INTEGRALSAUDE_LOGIN || '';
const SENHA = process.env.INTEGRALSAUDE_SENHA || '';
const URL_BASE = (process.env.INTEGRALSAUDE_URL || 'https://www.integralsaude.com.br/').replace(/\/$/, '');

if (!LOGIN || !SENHA) {
  throw new Error('INTEGRALSAUDE_LOGIN / INTEGRALSAUDE_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

// A URL dos demonstrativos usa o codigo de credenciado com 6 digitos (zero a esquerda).
const ID_CREDENCIADO = LOGIN.padStart(6, '0');

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

function gerarMeses(inicial, final) {
  const lista = [];
  let atual = inicial.yyyy * 12 + (inicial.mm - 1);
  const fim = final.yyyy * 12 + (final.mm - 1);
  while (atual <= fim) {
    const y = Math.floor(atual / 12);
    const m = (atual % 12) + 1;
    lista.push({ mm: m, yyyy: y, label: `${String(m).padStart(2, '0')}-${y}`, panomes: `${y}${String(m).padStart(2, '0')}` });
    atual++;
  }
  return lista;
}

const MES_INICIAL = parseMes(process.env.INTEGRALSAUDE_MES_INICIAL || '12/2025', 'INTEGRALSAUDE_MES_INICIAL');
const MES_FINAL = parseMes(
  process.env.INTEGRALSAUDE_MES_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'INTEGRALSAUDE_MES_FINAL'
);
const MESES = gerarMeses(MES_INICIAL, MES_FINAL);

const PASTA_SAIDA = process.env.INTEGRALSAUDE_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.INTEGRALSAUDE_HEADLESS ? process.env.INTEGRALSAUDE_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'Integral Saúde';

// downloads/{Clínica}/{Convênio}/Demonstrativo de Pagamento|Conta Médica/ — mesmo
// padrão usado em todos os robôs dessa clínica (Petrobras, Assefaz, Caberj, Camperj).
function pastaDemonstrativo(tipo) {
  const nomeTipo = tipo === 'AnaliseConta' ? PASTA_DEMONSTRATIVO_CONTA : PASTA_DEMONSTRATIVO_PAGAMENTO;
  return joinClinica(PASTA_SAIDA, getClinica(), CONVENIO, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  LOGIN,
  SENHA,
  URL_BASE,
  ID_CREDENCIADO,
  MESES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
