// Configuração Conecta Saúde (BNDES/FAPES + ASSEFAZ) — Demonstrativo de Pagamento e
// Demonstrativo de Contas (Lotes)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { resolveDownloadsRoot, resolveSubclinica, joinClinica } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const USUARIO = process.env.CONECTASAUDE_USUARIO || '';
const SENHA = process.env.CONECTASAUDE_SENHA || '';
const URL_BASE = (process.env.CONECTASAUDE_URL || 'https://portalconectasaude.com.br/').replace(/\/$/, '');

if (!USUARIO || !SENHA) {
  throw new Error(
    'CONECTASAUDE_USUARIO / CONECTASAUDE_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.'
  );
}

// As duas operadoras credenciadas nesse login (confirmado ao vivo no select do
// portal). "FAPES" é a Fundação de Assistência e Previdência Social do BNDES —
// é a mesma entidade que o usuário chama de "BNDES".
const OPERADORAS = [
  { value: '8', nome: 'FAPES' },
  { value: '2', nome: 'ASSEFAZ' },
];

function parseCompetencia(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use MM/YYYY): "${texto}"`);
  const mm = Number(m[1]);
  const yyyy = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error(`${nomeCampo} inválida (mês fora de 01-12): "${texto}"`);
  return { mm, yyyy };
}

function gerarCompetencias(inicial, final) {
  const lista = [];
  let atual = inicial.yyyy * 12 + (inicial.mm - 1);
  const fim = final.yyyy * 12 + (final.mm - 1);
  while (atual <= fim) {
    const y = Math.floor(atual / 12);
    const m = (atual % 12) + 1;
    lista.push({ mm: m, yyyy: y, label: `${String(m).padStart(2, '0')}/${y}` });
    atual++;
  }
  return lista;
}

function parseDataBr(texto, nomeCampo) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use DD/MM/YYYY): "${texto}"`);
  const [, dd, mm, yyyy] = m;
  const data = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (data.getMonth() !== Number(mm) - 1) throw new Error(`${nomeCampo} inválida: "${texto}"`);
  return data;
}

function hojeDDMMYYYY() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

const COMPETENCIA_INICIAL = parseCompetencia(process.env.CONECTASAUDE_COMPETENCIA_INICIAL || '01/2025', 'CONECTASAUDE_COMPETENCIA_INICIAL');
const COMPETENCIA_FINAL = parseCompetencia(
  process.env.CONECTASAUDE_COMPETENCIA_FINAL ||
    `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
  'CONECTASAUDE_COMPETENCIA_FINAL'
);
const COMPETENCIAS = gerarCompetencias(COMPETENCIA_INICIAL, COMPETENCIA_FINAL);

const DATA_INICIAL = parseDataBr(process.env.CONECTASAUDE_DATA_INICIAL || '01/01/2025', 'CONECTASAUDE_DATA_INICIAL');
const DATA_FINAL = parseDataBr(process.env.CONECTASAUDE_DATA_FINAL || hojeDDMMYYYY(), 'CONECTASAUDE_DATA_FINAL');

// Janela de dias por busca de lotes (o usuario sugeriu 60 dias).
let JANELA_DIAS_LOTES = parseInt(process.env.CONECTASAUDE_JANELA_DIAS_LOTES || '60', 10);
if (!Number.isFinite(JANELA_DIAS_LOTES) || JANELA_DIAS_LOTES < 1) JANELA_DIAS_LOTES = 60;

// Pasta "crua" onde o Chrome efetivamente salva o download antes de ser movido pro
// lugar certo — ver pastaDemonstrativo() abaixo.
const PASTA_SAIDA = process.env.CONECTASAUDE_PASTA_SAIDA || resolveDownloadsRoot(__dirname);
const PASTA_DEBUG = path.join(__dirname, 'debug');
const PASTA_PERFIL = path.join(__dirname, 'perfil-navegador');
const HEADLESS = process.env.CONECTASAUDE_HEADLESS ? process.env.CONECTASAUDE_HEADLESS !== 'false' : true;

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'conectasaude';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}


// downloads/{Clínica}/{Operadora}/Demonstrativo de Pagamento|Conta/ — mesmo padrão
// usado em todos os robôs dessa clínica (Petrobras, Assefaz, Caberj).
function pastaDemonstrativo(nomeOperadora, tipo) {
  const nomeTipo = tipo === 'Contas' ? 'Demonstrativo de Conta' : 'Demonstrativo de Pagamento';
  return joinClinica(PASTA_SAIDA, getClinica(), nomeOperadora, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  USUARIO,
  SENHA,
  URL_BASE,
  OPERADORAS,
  COMPETENCIAS,
  DATA_INICIAL,
  DATA_FINAL,
  JANELA_DIAS_LOTES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  PASTA_PERFIL,
  HEADLESS,
  pastaDemonstrativo,
};
