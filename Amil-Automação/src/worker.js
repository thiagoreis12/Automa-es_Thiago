const { parentPort } = require('worker_threads');
const logger = require('./utils/logger');
const { runWithMonthlyRelogin } = require('./core/monthlySession');

if (parentPort) {
  logger.setMessageHandler((msg) => parentPort.postMessage(msg));
}

async function main() {
  try {
    await runWithMonthlyRelogin();
    logger.success('Automação finalizada com sucesso.');
  } catch (err) {
    logger.error(`Erro fatal na automação: ${err.stack || err.message}`);
    process.exitCode = 1;
  }
}

main();
