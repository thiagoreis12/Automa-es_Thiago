const { parentPort } = require('worker_threads');
const logger = require('./utils/logger');
const { runAutomacao } = require('./core/orchestrator');

if (parentPort) {
  logger.setMessageHandler((msg) => parentPort.postMessage(msg));
}

async function main() {
  try {
    await runAutomacao();
    logger.success('Automação Postal Saúde finalizada com sucesso.');
  } catch (err) {
    logger.error(`Erro fatal na automação: ${err.stack || err.message}`);
    process.exitCode = 1;
  }
}

main();
