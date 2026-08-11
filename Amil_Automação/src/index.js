const path = require('path');
const { Worker } = require('worker_threads');

// Toda a automação (Playwright + navegação) roda dentro de uma Worker Thread separada,
// então este processo principal nunca trava esperando o navegador.
const worker = new Worker(path.join(__dirname, 'worker.js'));

worker.on('message', () => {
  // O worker já grava logs em arquivo e no console por conta própria (src/utils/logger.js).
  // Este listener fica disponível como ponto de extensão futuro (ex: notificações).
});

worker.on('error', (err) => {
  console.error('[index] Worker encontrou um erro fatal:', err);
});

worker.on('exit', (code) => {
  console.log(`[index] Worker finalizado com código ${code}.`);
});

console.log('[index] Automação AMil iniciada em segundo plano (worker thread). O processo principal segue livre.');
