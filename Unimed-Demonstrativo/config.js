// Configuracao Unimed Ourinhos — UnimedNet (Credenciados)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  pathDemonstrativoConta,
  pathDemonstrativoPagamento,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));
const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));

const USUARIO = process.env.UNIMED_USUARIO || '';
const SENHA = process.env.UNIMED_SENHA || '';
const URL_PORTAL = process.env.UNIMED_URL || 'https://www.unimedourinhos.com.br/unimednet';
const NOME_CONVENIO = 'Unimed';

if (!USUARIO || !SENHA) {
  throw new Error(
    'UNIMED_USUARIO / UNIMED_SENHA nao definidos. Copie .env.example para .env e preencha as credenciais.'
  );
}

const MESES_ALVO = process.env.UNIMED_MESES_ALVO
  ? process.env.UNIMED_MESES_ALVO.split(',').map((m) => m.trim()).filter(Boolean)
  : [
      '01/2025', '02/2025', '03/2025', '04/2025', '05/2025', '06/2025',
      '07/2025', '08/2025', '09/2025', '10/2025', '11/2025', '12/2025',
      '01/2026', '02/2026', '03/2026', '04/2026', '05/2026', '06/2026', '07/2026',
    ];

const TIPOS_DEMONSTRATIVO = process.env.UNIMED_TIPOS
  ? process.env.UNIMED_TIPOS.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
  : ['pagamento', 'analise'];

const HEADLESS = process.env.UNIMED_HEADLESS ? process.env.UNIMED_HEADLESS !== 'false' : true;
const SESSION_FILE = process.env.UNIMED_SESSION_FILE || path.join(__dirname, 'session_unimed.json');

const MENU_URL_PAGAMENTO = process.env.UNIMED_MENU_URL_PAGAMENTO || '';
const MENU_URL_ANALISE = process.env.UNIMED_MENU_URL_ANALISE || '';

const clinicaManager = createClinicaManager('Santa Casa de Ourinhos');
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() {
  return clinicaManager.get();
}
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

function pastaDemonstrativo(tipo) {
  const clinica = getClinica();
  const t = String(tipo).toLowerCase();
  if (t.includes('pagamento')) return pathDemonstrativoPagamento(clinica, NOME_CONVENIO);
  return pathDemonstrativoConta(clinica, NOME_CONVENIO);
}

const PASTA_SAIDA = process.env.UNIMED_PASTA_SAIDA || pastaDemonstrativo('analise');

module.exports = {
  USUARIO,
  SENHA,
  URL_PORTAL,
  MESES_ALVO,
  TIPOS_DEMONSTRATIVO,
  PASTA_SAIDA,
  HEADLESS,
  SESSION_FILE,
  MENU_URL_PAGAMENTO,
  MENU_URL_ANALISE,
  NOME_CONVENIO,
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  pastaDemonstrativo,
};
