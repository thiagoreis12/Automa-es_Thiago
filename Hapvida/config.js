// Configuracao da automacao Hapvida (portal proprio, sem GNDI) - Producao | Demonstrativo (XML)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const {
  pathDemonstrativoConta,
  pathDemonstrativoPagamento,
  resolvePastaSaida,
} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));
const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));

const USUARIO = process.env.HAPVIDA_USUARIO || '';
const SENHA = process.env.HAPVIDA_SENHA || '';
const URL_PORTAL = process.env.HAPVIDA_URL || 'https://portalprestador.hapvidalabs.net/';
const NOME_CONVENIO = 'Hapvida';

if (!USUARIO || !SENHA) {
  throw new Error(
    'HAPVIDA_USUARIO / HAPVIDA_SENHA nao definidos. Copie .env.example para .env e preencha as credenciais.'
  );
}

const MESES_ALVO = process.env.HAPVIDA_MESES_ALVO
  ? process.env.HAPVIDA_MESES_ALVO.split(',').map((m) => m.trim()).filter(Boolean)
  : ['01/2026', '02/2026', '03/2026', '04/2026', '05/2026', '06/2026'];

const HEADLESS = process.env.HAPVIDA_HEADLESS ? process.env.HAPVIDA_HEADLESS !== 'false' : true;

/** Passo que baixa demonstrativos visíveis na tela antes da busca por mês (independente de HAPVIDA_MESES_ALVO). */
const PASSO_INICIAL = !/^(0|false|nao|não|no|off)$/i.test(
  String(process.env.HAPVIDA_PASSO_INICIAL ?? 'true').trim()
);

const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = 'auto';
function getClinica() {
  return clinicaManager.get();
}
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}

/** Arquivos_Dowloads_Clínicas/{clínica}/Hapvida/Demonstrativo de Conta|Pagamento */
function pastaDemonstrativo(tipo = 'conta') {
  const clinica = getClinica();
  const t = String(tipo).toLowerCase();
  if (t.includes('pagamento')) return pathDemonstrativoPagamento(clinica, NOME_CONVENIO);
  return pathDemonstrativoConta(clinica, NOME_CONVENIO);
}

const PASTA_SAIDA = process.env.HAPVIDA_PASTA_SAIDA || pastaDemonstrativo('conta');

module.exports = {
  USUARIO,
  SENHA,
  URL_PORTAL,
  MESES_ALVO,
  PASSO_INICIAL,
  PASTA_SAIDA,
  HEADLESS,
  NOME_CONVENIO,
  getClinica,
  detectarClinica,
  PORTAL_CLINICA_KEY,
  pastaDemonstrativo,
};
