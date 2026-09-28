import 'dotenv/config';
import { config } from './config/index.js';
import { loadOperadoras, getOperadoraById } from './config/companies.js';
import { downloadService } from './services/DownloadService.js';
import { getCompanyArg, getPeriodoArgs } from './utils/cli.js';
import { logger, logHeader } from './utils/logger.js';

async function main(): Promise<void> {
  logHeader('Santa Casa SJC — Extrato DP (Rel. Pag. Prestador)');

  if (!config.portalUrl) {
    logger.warn('PORTAL_URL global nao definida — cada operadora usa portalUrl em companies.local.json');
  }

  const companyArg = getCompanyArg();
  const { inicio, fim } = getPeriodoArgs();
  const todas = loadOperadoras();

  let operadoras = todas;
  if (companyArg === '--all') {
    operadoras = todas;
  } else if (companyArg) {
    const one = getOperadoraById(todas, companyArg);
    if (!one) {
      logger.error(`Operadora nao encontrada: ${companyArg}`);
      process.exit(1);
    }
    operadoras = [one];
  } else {
    const santaCasa = getOperadoraById(todas, 'santa-casa');
    operadoras = santaCasa ? [santaCasa] : todas;
  }

  for (const o of operadoras) {
    logger.info(`  -> ${o.name} (${o.id}) — ${o.unidades.length} unidade(s)`);
  }

  logger.info(`Headless: ${config.browser.headless}`);
  logger.info(`Operadoras: ${operadoras.map((o) => o.name).join(', ')}`);

  const summary = await downloadService.run(operadoras, inicio, fim);

  logger.info('\n' + '═'.repeat(50));
  logger.info(`Concluido: ${summary.ok}/${summary.total} downloads OK`);
  if (summary.falhas.length) {
    logger.warn('Falhas:');
    for (const f of summary.falhas) {
      logger.warn(
        `  - ${f.operadora} / ${f.unidade} / ${f.janela.inicio}-${f.janela.fim}` +
          `${f.repasse ? ` / ${f.repasse}` : ''}: ${f.erro || 'erro'}`
      );
    }
  }
  logger.info('═'.repeat(50));

  process.exit(summary.falhas.length ? 1 : 0);
}

main().catch((err) => {
  logger.error(String(err));
  process.exit(1);
});
