import 'dotenv/config';
import { logger, logHeader } from '../utils/logger.js';
import { RelatorioXlsxService } from '../services/RelatorioXlsxService.js';

/**
 * Gera o relatorio XLSX a partir do que JA esta em `downloads/` — sem browser, sem login, sem
 * tocar no portal. Serve para regerar a planilha depois de mudar o formato, ou para olhar meses
 * antigos sem rodar o bot de novo.
 *
 *   npx tsx src/scripts/gerarRelatorio.ts                 # todas as competencias em disco
 *   npx tsx src/scripts/gerarRelatorio.ts 07-2026         # so uma
 *   npx tsx src/scripts/gerarRelatorio.ts 06-2026 07-2026 # varias
 */
async function main(): Promise<void> {
  const ok = (a: string) => RelatorioXlsxService.PADRAO_COMPETENCIA.test(a);
  const alvo = process.argv.slice(2).filter(ok);
  const invalidos = process.argv.slice(2).filter((a) => !ok(a));
  if (invalidos.length) {
    logger.error(`Argumento invalido: ${invalidos.join(' ')} — esperado MM-AAAA (ex.: 07-2026).`);
    process.exitCode = 1;
    return;
  }

  const svc = new RelatorioXlsxService();
  const disponiveis = svc.competencias();
  if (disponiveis.length === 0) {
    logger.warn('Nenhuma competencia MM-AAAA em downloads/ — nada a gerar.');
    return;
  }
  const faltando = alvo.filter((c) => !disponiveis.includes(c));
  if (faltando.length) {
    logger.error(`Competencia sem pasta em downloads/: ${faltando.join(' ')} (ha: ${disponiveis.join(' ')})`);
    process.exitCode = 1;
    return;
  }

  logHeader(`Relatorio XLSX — ${(alvo.length ? alvo : disponiveis).join(' ')}`);
  const gerados = await svc.gerar(alvo.length ? alvo : undefined);
  logHeader(`Fim — ${gerados.length} arquivo(s)`);
}

main().catch((e) => { logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`); process.exitCode = 1; });
