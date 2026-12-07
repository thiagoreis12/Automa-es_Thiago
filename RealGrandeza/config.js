// Configuração Real Grandeza — Portal GuiasTISS (Fácil Informática WebPlan)
// Demonstrativo de Pagamento + Demonstrativo de Análise de Contas
//
// Esse arquivo é o único que muda entre os robôs "irmãos" (Assefaz, Real Grandeza,
// Unafisco) — o script principal (baixarDemonstrativo.js) é idêntico nos três.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  resolveDownloadsRoot,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  resolveSubclinica,
  joinClinica,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));

const NOME_CONVENIO = 'Real Grandeza';
const USUARIO = process.env.REALGRANDEZA_USUARIO || '';
const SENHA = process.env.REALGRANDEZA_SENHA || '';
const URL_LOGIN = process.env.REALGRANDEZA_URL || 'https://novowebplanfrg.facilinformatica.com.br/GuiasTISS/';
// Tipo de acesso no login: informe { value: '22' } (valor fixo do <select>) ou
// { texto: 'Clínica' } (bate pelo texto visível — mais seguro quando o valor numérico
// do <select> pode significar coisas diferentes em portais diferentes, como visto na
// Unafisco onde value="22" aparece tanto pra "Clínica" quanto pra "Hospital").
const TIPO_ACESSO = { value: '22' }; // "Prestador PJ" nesse portal

if (!USUARIO || !SENHA) {
  throw new Error('REALGRANDEZA_USUARIO / REALGRANDEZA_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.');
}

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
// true = baixa os XML pelas chamadas internas do portal (sem clicar em telas/modais).
// Testado na Real Grandeza em 2026-11-03. USAR_API=false volta ao fluxo antigo por telas.
const USAR_API = (process.env.USAR_API ?? 'true').trim().toLowerCase() !== 'false';

const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'facil';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}


// downloads/{Clínica}/{Convênio}/Demonstrativo de Pagamento|Análise de Contas/ —
// mesmo padrão usado em todos os robôs dessa clínica.
function pastaDemonstrativo(tipo) {
  const nomeTipo = tipo === 'AnaliseContas' ? PASTA_DEMONSTRATIVO_CONTA : PASTA_DEMONSTRATIVO_PAGAMENTO;
  return joinClinica(PASTA_BASE, getClinica(), NOME_CONVENIO, resolveSubclinica(), nomeTipo);
}

module.exports = {
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  NOME_CONVENIO,
  USUARIO,
  SENHA,
  URL_LOGIN,
  TIPO_ACESSO,
  COMPETENCIAS,
  PASTA_BASE,
  PASTA_DEBUG,
  HEADLESS,
  USAR_API,
  pastaDemonstrativo,
};
