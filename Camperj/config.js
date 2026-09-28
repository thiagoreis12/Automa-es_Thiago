// Configuração Camperj — Demonstrativo de Conta Médica e Demonstrativo de Pagamento Médico
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const USUARIO = process.env.CAMPERJ_USUARIO || '';
const SENHA = process.env.CAMPERJ_SENHA || '';
const URL_BASE = (process.env.CAMPERJ_URL || 'https://camperj.topsaude.com.br/PortalCredenciado/').replace(/\/$/, '');

if (!USUARIO || !SENHA) {
  throw new Error('CAMPERJ_USUARIO / CAMPERJ_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

const MES_INICIAL = parseMes(process.env.CAMPERJ_MES_INICIAL || '01/2025', 'CAMPERJ_MES_INICIAL');
const MES_FINAL = parseMes(
  process.env.CAMPERJ_MES_FINAL || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'CAMPERJ_MES_FINAL'
);

// Faixa em "meses desde o ano 0" pra comparar facil se um mes esta dentro do periodo pedido.
const MES_INICIAL_IDX = MES_INICIAL.yyyy * 12 + (MES_INICIAL.mm - 1);
const MES_FINAL_IDX = MES_FINAL.yyyy * 12 + (MES_FINAL.mm - 1);

function mesDentroDoPeriodo(mm, yyyy) {
  const idx = yyyy * 12 + (mm - 1);
  return idx >= MES_INICIAL_IDX && idx <= MES_FINAL_IDX;
}

const PASTA_SAIDA = process.env.CAMPERJ_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.CAMPERJ_HEADLESS ? process.env.CAMPERJ_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

const CONVENIO = 'Camperj';

// downloads/{Clínica}/{Convênio}/Demonstrativo de Pagamento|Conta Médica/ — mesmo
// padrão usado em todos os robôs dessa clínica.
function pastaDemonstrativo(tipo) {
  const nomeTipo = tipo === 'ContaMedica' ? PASTA_DEMONSTRATIVO_CONTA : PASTA_DEMONSTRATIVO_PAGAMENTO;
  return joinClinica(PASTA_SAIDA, getClinica(), CONVENIO, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  USUARIO,
  SENHA,
  URL_BASE,
  MES_INICIAL,
  MES_FINAL,
  mesDentroDoPeriodo,
  PASTA_SAIDA,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
