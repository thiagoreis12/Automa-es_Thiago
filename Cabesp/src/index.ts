import 'dotenv/config';
import { config } from './config/index.js';
import { loadCredenciais } from './config/companies.js';
import { downloadService } from './services/DownloadService.js';
import { getPeriodoArgs, getTipoArg } from './utils/cli.js';
import { logger, logHeader } from './utils/logger.js';

async function main(): Promise<void> {
  logHeader('Cabesp — Demonstrativos (Analise de Conta + Pagamento)');

  const credenciais = loadCredenciais();
  const { inicio, fim } = getPeriodoArgs();
  const tipo = getTipoArg();

  logger.info(`Headless: ${config.browser.headless}`);
  logger.info(`Clinica: ${config.clinica}`);
  logger.info(`Usuario: ${credenciais.usuario}`);

  const summary = await downloadService.run(credenciais, inicio, fim, tipo);

  logger.info('\n' + '═'.repeat(50));
  logger.info(`Concluido: ${summary.ok}/${summary.total} janelas OK`);
  if (summary.avisos?.length) {
    logger.warn('Avisos do periodo:');
    for (const a of summary.avisos) logger.warn(`  - ${a}`);
  }
  if (summary.falhas.length) {
    logger.warn('Falhas:');
    for (const f of summary.falhas) {
      logger.warn(`  - ${f.tipo} / ${f.janela.inicio}-${f.janela.fim}: ${f.erro || 'erro'}`);
    }
  }
  logger.info('═'.repeat(50));

  process.exit(summary.falhas.length ? 1 : 0);
}

main().catch((err) => {
  logger.error(String(err));
  process.exit(1);
});
