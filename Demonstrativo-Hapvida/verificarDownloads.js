/**
 * Verifica downloads vs contagem esperada no portal (pasta unica).
 */
const fs = require('fs');
const path = require('path');

const PASTA = path.join(__dirname, 'downloads');

const ESPERADO = {
  '01_2025': 1, '02_2025': 1, '03_2025': 3, '04_2025': 3,
  '05_2025': 1, '06_2025': 3, '07_2025': 3, '08_2025': 2,
  '09_2025': 3, '10_2025': 1, '11_2025': 2, '12_2025': 2,
  '01_2026': 4, '02_2026': 4, '03_2026': 1, '04_2026': 2,
  '05_2026': 5, '06_2026': 3, '07_2026': 0,
};

function listarPorMes(pasta, chaveMes) {
  if (!fs.existsSync(pasta)) return [];
  return fs
    .readdirSync(pasta)
    .filter((f) => f.toLowerCase().endsWith('.xml') && f.startsWith(`${chaveMes}_`));
}

let totalEsperado = 0;
let totalBaixado = 0;
const falhas = [];
const ok = [];

for (const [chaveMes, qtdEsp] of Object.entries(ESPERADO)) {
  totalEsperado += qtdEsp;
  const arquivos = listarPorMes(PASTA, chaveMes);
  totalBaixado += arquivos.length;

  const vazios = arquivos.filter((f) => fs.statSync(path.join(PASTA, f)).size === 0);

  if (qtdEsp === 0 && arquivos.length === 0) {
    ok.push({ mes: chaveMes.replace('_', '/'), esperado: 0, baixado: 0, status: 'OK (vazio)' });
  } else if (arquivos.length === qtdEsp && vazios.length === 0) {
    ok.push({ mes: chaveMes.replace('_', '/'), esperado: qtdEsp, baixado: arquivos.length, status: 'OK' });
  } else {
    falhas.push({
      mes: chaveMes.replace('_', '/'),
      esperado: qtdEsp,
      baixado: arquivos.length,
      vazios: vazios.length,
      arquivos,
    });
  }
}

console.log('\n========== VERIFICACAO DE DOWNLOADS HAPVIDA ==========\n');
console.log(`Pasta: ${PASTA}`);
console.log(`Total esperado: ${totalEsperado} arquivos`);
console.log(`Total baixado:  ${totalBaixado} arquivos`);
console.log(`Meses OK:       ${ok.length}`);
console.log(`Meses com falha:${falhas.length}\n`);

if (falhas.length > 0) {
  console.log('--- FALHAS ---');
  for (const f of falhas) {
    console.log(`  ${f.mes}: esperado ${f.esperado}, baixado ${f.baixado}${f.vazios ? ` (${f.vazios} vazio(s))` : ''}`);
    if (f.arquivos.length) console.log(`    arquivos: ${f.arquivos.join(', ')}`);
  }
}

console.log('\n--- DETALHE POR MES ---');
for (const item of ok) {
  if (item.esperado > 0) console.log(`  ${item.mes}: ${item.baixado}/${item.esperado} ${item.status}`);
}
console.log(`  07/2026: 0/0 OK (vazio no portal)`);

const sucesso = totalBaixado === totalEsperado && falhas.length === 0;
console.log(`\nRESULTADO FINAL: ${sucesso ? 'TODOS BAIXADOS CORRETAMENTE' : 'INCOMPLETO — REVISAR FALHAS'}`);
process.exit(sucesso ? 0 : 1);
