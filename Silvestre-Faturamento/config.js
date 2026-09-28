// Configuração Silvestre Faturamento — Lotes de faturamento (XML) via portal prestador
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { resolveDownloadsRoot, pathLotesFaturamento } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const LOGIN = process.env.SILVESTRE_LOGIN || '';
const SENHA = process.env.SILVESTRE_SENHA || '';
const URL_BASE = (process.env.SILVESTRE_URL || 'https://silvestresaude.com.br/').replace(/\/$/, '') + '/';
// Portal TISS prestador (descoberto após login via site institucional)
const PORTAL_URL = (process.env.SILVESTRE_PORTAL_URL || '').replace(/\/$/, '');

if (!LOGIN || !SENHA) {
  throw new Error(
    'SILVESTRE_LOGIN / SILVESTRE_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.'
  );
}

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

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
    const ultimoDia = new Date(y, m, 0).getDate();
    lista.push({
      mm: m,
      yyyy: y,
      label: `${String(m).padStart(2, '0')}-${y}`,
      dtInicial: `01/${String(m).padStart(2, '0')}/${y}`,
      dtFinal: `${String(ultimoDia).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
    });
    atual++;
  }
  return lista;
}

const MES_INICIAL = parseMes(
  process.env.SILVESTRE_MES_INICIAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'SILVESTRE_MES_INICIAL'
);
const MES_FINAL = parseMes(
  process.env.SILVESTRE_MES_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'SILVESTRE_MES_FINAL'
);
const MESES = gerarMeses(MES_INICIAL, MES_FINAL);

const PASTA_SAIDA = process.env.SILVESTRE_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.SILVESTRE_HEADLESS ? process.env.SILVESTRE_HEADLESS !== 'false' : true;

// URL opcional da tela de consulta XML (se souber o hash/rota exata do portal prestador)
const URL_XML = process.env.SILVESTRE_URL_XML || '';

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'mvsaude';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'Silvestre Saúde';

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
  PORTAL_URL,
  URL_XML,
  MES_INICIAL,
  MES_FINAL,
  MESES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
