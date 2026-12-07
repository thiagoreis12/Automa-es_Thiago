// Configuração Camarj — Portal do Credenciado (TopSaúde)
// Demonstrativo de Pagamento Médico + Demonstrativo de Conta Médica (Análise de Conta) — XML TISS
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  PASTA_DEMONSTRATIVO_CONTA,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));
const { createClinicaManager } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));

const USUARIO = process.env.CAMARJ_USUARIO || '';
const SENHA = process.env.CAMARJ_SENHA || '';
const URL_LOGIN = process.env.CAMARJ_URL || 'https://camarj.topsaude.com.br/PortalCredenciado/';

if (!USUARIO || !SENHA) {
  throw new Error('CAMARJ_USUARIO / CAMARJ_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseCompetencia(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

const hoje = new Date();
const COMPETENCIA_INICIAL = parseCompetencia(process.env.COMPETENCIA_INICIAL || `01/${hoje.getFullYear()}`, 'COMPETENCIA_INICIAL');
const COMPETENCIA_FINAL = parseCompetencia(
  process.env.COMPETENCIA_FINAL || `${String(hoje.getMonth() + 1).padStart(2, '0')}/${hoje.getFullYear()}`,
  'COMPETENCIA_FINAL'
);

const idx = (c) => c.yyyy * 12 + (c.mm - 1);
if (idx(COMPETENCIA_INICIAL) > idx(COMPETENCIA_FINAL)) {
  throw new Error('COMPETENCIA_INICIAL não pode ser depois de COMPETENCIA_FINAL.');
}

// O <select id="mesAnoRef"> usa o valor "01/MM/AAAA".
function competenciaNoPeriodo(valorSelect) {
  const m = /^\d{2}\/(\d{2})\/(\d{4})$/.exec((valorSelect || '').trim());
  if (!m) return false;
  const i = idx({ mm: Number(m[1]), yyyy: Number(m[2]) });
  return i >= idx(COMPETENCIA_INICIAL) && i <= idx(COMPETENCIA_FINAL);
}

const PASTA_BASE = resolveDownloadsRoot(__dirname);
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.ROBO_HEADLESS ? process.env.ROBO_HEADLESS !== 'false' : true;
const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const clinicaManager = createClinicaManager('Gastro imagem');
function getClinica() { return clinicaManager.get(); }

const CONVENIO = 'Camarj';

// tipo 'AnaliseConta' → Demonstrativo de Conta; padrão → Demonstrativo de Pagamento.
function pastaDemonstrativo(tipo) {
  const nomeTipo = tipo === 'AnaliseConta' ? PASTA_DEMONSTRATIVO_CONTA : PASTA_DEMONSTRATIVO_PAGAMENTO;
  return joinClinica(PASTA_BASE, getClinica(), CONVENIO, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  USUARIO,
  SENHA,
  URL_LOGIN,
  COMPETENCIA_INICIAL,
  COMPETENCIA_FINAL,
  competenciaNoPeriodo,
  PASTA_BASE,
  PASTA_DEBUG,
  HEADLESS,
  CHROME_PATH,
  pastaDemonstrativo,
};
