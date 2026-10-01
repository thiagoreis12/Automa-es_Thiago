const path = require('path');
const { Worker } = require('worker_threads');

// A automação (Playwright + navegação) roda dentro de uma Worker Thread separada,
// então este processo principal nunca trava esperando o navegador.
const worker = new Worker(path.join(__dirname, 'worker.js'));

worker.on('message', () => {
  // O worker já grava logs em arquivo e no console por conta própria (src/utils/logger.js).
});

worker.on('error', (err) => {
  console.error('[index] Worker encontrou um erro fatal:', err);
  process.exitCode = 1;
});

worker.on('exit', (code) => {
  console.log(`[index] Worker finalizado com código ${code}.`);
  if (code !== 0) process.exitCode = code;
});

console.log('[index] Automação Postal Saúde iniciada em segundo plano (worker thread).');
