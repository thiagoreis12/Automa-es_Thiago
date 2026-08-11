// Configuração IAMSPE — Portal Prestador (Faturamento > Movimento Recebido)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const URL_PORTAL = process.env.IAMSPE_URL || 'https://portal-prestador.iamspe.sp.gov.br/faturamento';

function hojeDDMMYYYY() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function parseData(dataTexto, nomeCampo) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((dataTexto || '').trim());
  if (!m) throw new Error(`${nomeCampo} inválida (use DD/MM/YYYY): "${dataTexto}"`);
  const [, dd, mm, yyyy] = m;
  const data = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (data.getMonth() !== Number(mm) - 1) throw new Error(`${nomeCampo} inválida: "${dataTexto}"`);
  return data;
}

const DATE_INITIAL = process.env.IAMSPE_DATE_INITIAL || '01/01/2025';
const DATE_FINAL = process.env.IAMSPE_DATE_FINAL || hojeDDMMYYYY();

const DATA_INICIAL = parseData(DATE_INITIAL, 'IAMSPE_DATE_INITIAL');
const DATA_FINAL = parseData(DATE_FINAL, 'IAMSPE_DATE_FINAL');

if (DATA_INICIAL > DATA_FINAL) {
  throw new Error('IAMSPE_DATE_INITIAL não pode ser depois de IAMSPE_DATE_FINAL.');
}

// O calendário do portal mostra só 2 meses por vez (mês inicial + mês seguinte),
// então uma janela de busca maior que 2 meses não teria como selecionar o dia final.
let CHUNK_MESES = parseInt(process.env.IAMSPE_CHUNK_MESES || '2', 10);
if (!Number.isFinite(CHUNK_MESES) || CHUNK_MESES < 1) CHUNK_MESES = 1;
if (CHUNK_MESES > 2) CHUNK_MESES = 2;

const PASTA_SAIDA = process.env.IAMSPE_PASTA_SAIDA || path.join(__dirname, 'downloads');
const PASTA_DEBUG = path.join(__dirname, 'debug');
const HEADLESS = process.env.IAMSPE_HEADLESS ? process.env.IAMSPE_HEADLESS !== 'false' : true;

// Coluna da tabela de resultado cujo ícone de download queremos clicar.
// A tabela tem colunas "Analítico" (planilha) e "Capa Envio" (PDF) — só
// baixamos a planilha por padrão.
const COLUNA_ANEXO = process.env.IAMSPE_COLUNA_ANEXO || 'Analítico';

module.exports = {
  URL_PORTAL,
  DATA_INICIAL,
  DATA_FINAL,
  CHUNK_MESES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  HEADLESS,
  COLUNA_ANEXO,
};
