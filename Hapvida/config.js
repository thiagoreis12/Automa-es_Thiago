// Configuracao da automacao Hapvida (portal proprio, sem GNDI) - Producao | Demonstrativo (XML)
//
// Edite via variaveis de ambiente (process.env) OU ajuste os defaults abaixo.
//
// Exemplos (PowerShell):
//   $env:HAPVIDA_HEADLESS="false"
//   $env:HAPVIDA_MESES_ALVO="01/2026"
//   node baixarDemonstrativoHapvida.js

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const USUARIO = process.env.HAPVIDA_USUARIO || '';
const SENHA = process.env.HAPVIDA_SENHA || '';
const URL_PORTAL = process.env.HAPVIDA_URL || 'https://portalprestador.hapvidalabs.net/';

if (!USUARIO || !SENHA) {
  throw new Error(
    'HAPVIDA_USUARIO / HAPVIDA_SENHA nao definidos. Copie .env.example para .env e preencha as credenciais.'
  );
}

// Meses no formato MM/YYYY, na ordem desejada.
const MESES_ALVO = process.env.HAPVIDA_MESES_ALVO
  ? process.env.HAPVIDA_MESES_ALVO.split(',').map((m) => m.trim()).filter(Boolean)
  : ['01/2026', '02/2026', '03/2026', '04/2026', '05/2026', '06/2026'];

const PASTA_SAIDA = process.env.HAPVIDA_PASTA_SAIDA || path.join(__dirname, 'downloads');

// true = segundo plano (headless); false = janela visivel/minimizada para acompanhar.
const HEADLESS = process.env.HAPVIDA_HEADLESS ? process.env.HAPVIDA_HEADLESS !== 'false' : true;

module.exports = { USUARIO, SENHA, URL_PORTAL, MESES_ALVO, PASTA_SAIDA, HEADLESS };
