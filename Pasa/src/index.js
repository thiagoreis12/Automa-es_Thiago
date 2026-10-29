const path = require('path');
const { Worker } = require('worker_threads');
const config = require('../config/config');

// Uso: node src/index.js [id1,id2,...] [--listar]
//   sem ids: todas as contas de contas.local.json, uma de cada vez.
//   --listar: só faz login e mostra prestador e operadoras de cada conta (não baixa nada).
const args = process.argv.slice(2);
const listar = args.includes('--listar');
const filtro = (args.find((a) => !a.startsWith('--')) || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

function rodarConta(conta) {
  return new Promise((resolve) => {
    const worker = new Worker(path.join(__dirname, 'worker.js'), { workerData: { conta, listar } });
    worker.on('error', (err) => {
      console.error(`[index] [${conta.id}] Worker encontrou um erro fatal:`, err);
      resolve(1);
    });
    worker.on('exit', (code) => resolve(code));
  });
}

async function main() {
  const todas = config.loadContas();
  const contas = filtro.length ? todas.filter((c) => filtro.includes(String(c.id).toLowerCase())) : todas;
  if (!contas.length) {
    console.error(`[index] Nenhuma conta encontrada para: ${filtro.join(', ') || '(todas)'}`);
    process.exitCode = 1;
    return;
  }

  console.log(`[index] Automação Pasa: ${contas.length} conta(s), uma de cada vez: ${contas.map((c) => c.id).join(', ')}`);
  const resultado = [];
  for (const conta of contas) {
    console.log(`[index] ===== Conta ${conta.id} (${conta.subclinica || 'sem subclinica'}) =====`);
    const code = await rodarConta(conta);
    resultado.push(`${conta.id}: ${code === 0 ? 'ok' : `falhou (código ${code})`}`);
    if (code !== 0) process.exitCode = 1;
  }
  console.log(`[index] Resumo: ${resultado.join(' | ')}`);
}

main().catch((err) => {
  console.error('[index] Erro:', err.message);
  process.exitCode = 1;
});
