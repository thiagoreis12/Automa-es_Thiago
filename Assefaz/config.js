// Configuração Assefaz — Portal GuiasTISS (Relatórios > Demonstrativo de Pagamento)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const USUARIO = process.env.ASSEFAZ_USUARIO || '';
const SENHA = process.env.ASSEFAZ_SENHA || '';
const URL_LOGIN = process.env.ASSEFAZ_URL || 'https://novowebplanassefaz.facilinformatica.com.br/GuiasTISS/';

if (!USUARIO || !SENHA) {
  throw new Error(
    'ASSEFAZ_USUARIO / ASSEFAZ_SENHA não definidos. Copie .env.example para .env e preencha as credenciais.'
  );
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
  let { mm, yyyy } = inicial;
  const fim = final.yyyy * 12 + (final.mm - 1);
  let atual = yyyy * 12 + (mm - 1);
  while (atual <= fim) {
    const y = Math.floor(atual / 12);
    const m = (atual % 12) + 1;
    lista.push({ mm: m, yyyy: y, label: `${String(m).padStart(2, '0')}/${y}` });
    atual++;
  }
  return lista;
}

const COMPETENCIA_INICIAL = parseCompetencia(process.env.ASSEFAZ_COMPETENCIA_INICIAL || '', 'ASSEFAZ_COMPETENCIA_INICIAL');
const COMPETENCIA_FINAL = parseCompetencia(process.env.ASSEFAZ_COMPETENCIA_FINAL || '', 'ASSEFAZ_COMPETENCIA_FINAL');

if (COMPETENCIA_INICIAL.yyyy * 12 + COMPETENCIA_INICIAL.mm > COMPETENCIA_FINAL.yyyy * 12 + COMPETENCIA_FINAL.mm) {
  throw new Error('ASSEFAZ_COMPETENCIA_INICIAL não pode ser depois de ASSEFAZ_COMPETENCIA_FINAL.');
}

const COMPETENCIAS = gerarCompetencias(COMPETENCIA_INICIAL, COMPETENCIA_FINAL);

// downloads/{Clínica}/{Convênio}/Demonstrativo de Pagamento/ — mesmo padrão usado
// em todos os robôs dessa clínica (Petrobras, BNDES-FAPES, Caberj).
const PASTA_BASE = process.env.ASSEFAZ_PASTA_SAIDA || path.join(__dirname, 'downloads');
const PASTA_SAIDA = path.join(PASTA_BASE, 'Fibroendoscopia', 'Assefaz', 'Demonstrativo de Pagamento');
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.ASSEFAZ_HEADLESS ? process.env.ASSEFAZ_HEADLESS !== 'false' : true;

module.exports = {
  USUARIO,
  SENHA,
  URL_LOGIN,
  COMPETENCIAS,
  PASTA_SAIDA,
  PASTA_DEBUG,
  HEADLESS,
};
