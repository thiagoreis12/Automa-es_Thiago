const { parentPort, workerData } = require('worker_threads');

const { conta, listar } = workerData || {};
if (conta) {
  const clinica = (conta.clinica || process.env.CLINIC_NAME || 'Pronto Baby').trim();
  process.env.CLINICA = clinica;
  process.env.CLINICA_PASTA = clinica;
  process.env.CLINIC_NAME = clinica;
  process.env.SUBCLINICA = conta.subclinica || '';
}

const config = require('../config/config');
const logger = require('./utils/logger');
const { runAutomacao } = require('./core/orchestrator');

if (conta) {
  config.auth.email = conta.email;
  config.auth.senha = conta.senha;
}

if (parentPort) {
  logger.setMessageHandler((msg) => parentPort.postMessage(msg));
}

async function main() {
  const rotulo = conta ? `${conta.id} (${conta.subclinica || 'sem subclinica'})` : 'conta do .env';
  try {
    logger.info(
      `Conta: ${rotulo} | clinica=${process.env.CLINICA_PASTA || config.clinicName} | subclinica=${process.env.SUBCLINICA || '-'} | pastas=.../{Operadora}/{Unidade}/Demonstrativo...`
    );
    await runAutomacao({ listar });
    logger.success(`Automação Pasa finalizada com sucesso: ${rotulo}.`);
  } catch (err) {
    logger.error(`Erro fatal na automação [${rotulo}]: ${err.stack || err.message}`);
    process.exitCode = 1;
  }
}

main();
