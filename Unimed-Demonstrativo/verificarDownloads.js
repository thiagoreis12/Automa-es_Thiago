/**
 * Verifica arquivos baixados na pasta downloads/ (prefixo MM_YYYY_PAG_ / MM_YYYY_ANA_).
 */
const fs = require('fs');
const path = require('path');
const { MESES_ALVO, PASTA_SAIDA } = require('./config.js');

const PASTA = PASTA_SAIDA;

function parseMes(mesTexto) {
  const [mm, yyyy] = mesTexto.split('/');
  return { mm, yyyy, chave: `${mm}_${yyyy}` };
}

function contarPorTipo(chaveMes, sigla) {
  if (!fs.existsSync(PASTA)) return [];
  return fs
    .readdirSync(PASTA)
    .filter((f) => f.toLowerCase().endsWith('.xml') && f.startsWith(`${chaveMes}_${sigla}_`));
}

console.log('\n========== VERIFICACAO DE DOWNLOADS UNIMED ==========\n');
console.log(`Pasta: ${PASTA}\n`);

let totalPag = 0;
let totalAna = 0;
const vazios = [];

for (const mesTexto of MESES_ALVO) {
  const { chave, mm, yyyy } = parseMes(mesTexto);
  const pag = contarPorTipo(chave, 'PAG');
  const ana = contarPorTipo(chave, 'ANA');
  totalPag += pag.length;
  totalAna += ana.length;

  const linha = `  ${mm}/${yyyy}: PAG=${pag.length} | ANA=${ana.length}`;
  console.log(linha);

  for (const f of [...pag, ...ana]) {
    if (fs.statSync(path.join(PASTA, f)).size === 0) vazios.push(f);
  }
}

console.log(`\nTotal PAG: ${totalPag}`);
console.log(`Total ANA: ${totalAna}`);
console.log(`Total geral: ${totalPag + totalAna}`);

if (vazios.length) {
  console.log(`\nArquivos vazios (${vazios.length}):`);
  vazios.forEach((f) => console.log(`  - ${f}`));
  process.exit(1);
}

console.log('\nRESULTADO: verificacao concluida (quantidades por mes acima).');
process.exit(0);
