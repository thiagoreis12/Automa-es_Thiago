// Configuração Life Empresarial — Demonstrativo de Análise e Demonstrativo de Pagamento (portal Tasy)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));
const { createClinicaManager } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));

const USUARIO = process.env.LIFE_USUARIO || '';
const SENHA = process.env.LIFE_SENHA || '';
const URL_LOGIN = process.env.LIFE_URL || 'https://portal.lifeempresarial.com.br/PlanodeSaude/';

if (!USUARIO || !SENHA) {
  throw new Error('LIFE_USUARIO / LIFE_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

function parseMes(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/AAAA): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

const hoje = new Date();
const MES_INICIAL = parseMes(process.env.LIFE_MES_INICIAL || `01/${hoje.getFullYear()}`, 'LIFE_MES_INICIAL');
const MES_FINAL = parseMes(
  process.env.LIFE_MES_FINAL || `${String(hoje.getMonth() + 1).padStart(2, '0')}/${hoje.getFullYear()}`,
  'LIFE_MES_FINAL'
);

const idx = (m) => m.yyyy * 12 + (m.mm - 1);
if (idx(MES_INICIAL) > idx(MES_FINAL)) {
  throw new Error('LIFE_MES_INICIAL não pode ser depois de LIFE_MES_FINAL.');
}

// Meses do período, do mais antigo ao mais recente, com o intervalo de datas (dd/MM/aaaa) de cada um.
function listarMesesDoPeriodo() {
  const meses = [];
  for (let i = idx(MES_INICIAL); i <= idx(MES_FINAL); i++) {
    const yyyy = Math.floor(i / 12);
    const mm = (i % 12) + 1;
    const mes = String(mm).padStart(2, '0');
    const ultimo = String(new Date(yyyy, mm, 0).getDate()).padStart(2, '0');
    meses.push({ mm, yyyy, rotulo: `${mes}/${yyyy}`, dtInicio: `01/${mes}/${yyyy}`, dtFim: `${ultimo}/${mes}/${yyyy}` });
  }
  return meses;
}

const PASTA_BASE = resolveDownloadsRoot(__dirname);
const PASTA_TEMP = path.join(__dirname, 'downloads_temp');
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.LIFE_HEADLESS ? process.env.LIFE_HEADLESS !== 'false' : true;

const clinicaManager = createClinicaManager('Gastro imagem');
function getClinica() { return clinicaManager.get(); }

const CONVENIO = 'Life Empresarial';

function pastaDemonstrativo(tipo) {
  const nomeTipo = tipo === 'Pagamento' ? PASTA_DEMONSTRATIVO_PAGAMENTO : PASTA_DEMONSTRATIVO_CONTA;
  return joinClinica(PASTA_BASE, getClinica(), CONVENIO, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  USUARIO,
  SENHA,
  URL_LOGIN,
  MES_INICIAL,
  MES_FINAL,
  listarMesesDoPeriodo,
  PASTA_BASE,
  PASTA_TEMP,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
};
