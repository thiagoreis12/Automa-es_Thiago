const config = require('../config/config');
const logger = require('./utils/logger');
const { launchSession, closeSession } = require('./core/browserSession');
const { login } = require('./auth/login');
const { listMonthChunks } = require('./core/dateUtils');
const { abrirFaturamento, processarStatusEChunk } = require('./flows/faturamento');

// A sessão do portal expira depois de ~2h de atividade contínua (confirmado ao vivo:
// timeout no meio de um histórico grande). Como cada arquivo já baixado é pulado pelo nome
// (protocolo_*.csv), é seguro relogar e simplesmente rodar tudo de novo — o que já existe
// não é rebaixado, só é reconfirmado.
const MAX_TENTATIVAS = 3;

async function main() {
  logger.info(`Clínica: ${config.clinica} | Convênio: ${config.convenio}`);
  logger.info(`Período: ${config.dateRange.dataInicial} a ${config.dateRange.dataFinal}`);

  const chunks = listMonthChunks(config.dateRange.dataInicial, config.dateRange.dataFinal);
  logger.info(`Blocos de até 31 dias a percorrer: ${chunks.map((c) => c.label).join(', ')}`);

  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa += 1) {
    const session = await launchSession();
    const { page, context } = session;

    try {
      await login(page);
      const clinicaInfo = await config.detectarClinica(page);
      logger.info(`Pasta clínica: ${clinicaInfo.name} (fonte: ${clinicaInfo.source})`);
      await abrirFaturamento(page);

      for (const chunk of chunks) {
        for (const status of config.statusList) {
          await processarStatusEChunk(page, context, status, chunk);
        }
      }

      logger.success('Execução concluída.');
      await closeSession(session);
      return;
    } catch (err) {
      logger.error(`Falha na execução (tentativa ${tentativa}/${MAX_TENTATIVAS}): ${err.stack || err.message}`);
      await closeSession(session);
      if (tentativa === MAX_TENTATIVAS) {
        process.exitCode = 1;
        return;
      }
      logger.warn('Relogando e retomando (arquivos já baixados são pulados automaticamente)...');
    }
  }
}

process.on('SIGINT', () => {
  logger.warn('Interrompido pelo usuário (SIGINT).');
  process.exit(130);
});
process.on('SIGTERM', () => {
  logger.warn('Encerrado (SIGTERM).');
  process.exit(143);
});

main();
