import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { config, getPeriodoFromEnv } from '../config/index.js';
import { loadOperadoras, getOperadoraById, getRelatorio } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage, type LinhaBaixada } from '../pages/ExtratoPagamentoPage.js';
import { fatiarPorMes } from '../utils/dateChunks.js';
import { logger, logHeader } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

/**
 * Baixa a "Rel. Pag. Prestador" de TODOS os repasses da Santa Casa de Cruzeiro
 * mes a mes (PERIODO_INICIAL..PERIODO_FINAL do .env) e gera um relatorio.
 *
 * Usa a mesma logica do `npm run dev` (ExtratoPagamentoPage.processJanela, que
 * percorre todas as linhas do grid). A diferenca e' so o relatorio detalhado.
 * Baixa tudo — nao pula duplicado nem relatorio pequeno.
 */

const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function rotuloMes(inicioBr: string): string {
  const [, m, y] = inicioBr.split('/').map(Number);
  return `${y}-${String(m).padStart(2, '0')}`;
}
function mesExtenso(inicioBr: string): string {
  const [, m, y] = inicioBr.split('/').map(Number);
  return `${MESES_PT[m - 1]}/${y}`;
}

async function main(): Promise<void> {
  logHeader('Santa Casa de Cruzeiro — baixar Rel. Pag. Prestador de TODOS os repasses');

  const { inicio: periodoIni, fim: periodoFim } = getPeriodoFromEnv();
  logger.info(`Periodo: ${periodoIni} -> ${periodoFim}`);

  const op =
    getOperadoraById(loadOperadoras(), 'santa-casa-cruzeiro') ||
    getOperadoraById(loadOperadoras(), 'santa-casa');
  if (!op || !op.usuario || !op.senha) {
    logger.error('Operadora santa-casa-cruzeiro sem credenciais em companies.local.json');
    process.exit(1);
  }
  const unidade = op.unidades[0];
  const meses = fatiarPorMes(periodoIni, periodoFim);
  logger.info(`Meses a consultar: ${meses.length}`);

  const page = await browserManager.init();
  const porJanela: { janela: { inicio: string; fim: string }; linhas: LinhaBaixada[] }[] = [];

  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const login = new LoginPage(page);
    if (!(await login.performLogin(op.usuario, op.senha, unidade))) throw new Error('Falha no login');
    if (unidade) await login.selectUnidade(unidade.match);

    const extrato = new ExtratoPagamentoPage(page, getRelatorio(op));
    await extrato.navigateToExtrato();

    for (const janela of meses) {
      logger.info(`\n===== ${mesExtenso(janela.inicio)}  (${janela.inicio} -> ${janela.fim}) =====`);
      const linhas = await extrato.processJanela(op.name, unidade.id, janela.inicio, janela.fim);
      porJanela.push({ janela, linhas });
      await sleep(1200);
    }
  } finally {
    await browserManager.close();
  }

  // ===== relatorio =====
  const todas = porJanela.flatMap((p) =>
    p.linhas.map((r) => ({ ...r, mes: rotuloMes(p.janela.inicio) }))
  );
  const baixados = todas.filter((r) => r.arquivo);
  const falhas = todas.filter((r) => !r.arquivo);

  const resumoMeses = porJanela.map((p) => ({
    mes: rotuloMes(p.janela.inicio),
    mesExtenso: mesExtenso(p.janela.inicio),
    janela: p.janela,
    repasses: p.linhas.length,
    pdfs: p.linhas.filter((r) => r.arquivo).length,
  }));
  const mesesSemRepasse = resumoMeses.filter((m) => m.repasses === 0);

  const resumo = {
    operadora: op.name,
    periodo: { inicio: periodoIni, fim: periodoFim },
    geradoEm: new Date().toISOString(),
    totalRepasses: todas.length,
    totalPdfsBaixados: baixados.length,
    totalFalhas: falhas.length,
    mesesSemRepasse: mesesSemRepasse.map((m) => m.mesExtenso),
    porMes: resumoMeses,
    linhas: todas.map((r) => ({
      mes: r.mes,
      competencia: r.linha.competencia,
      idNotaFiscal: r.linha.idNotaFiscal,
      cdRepasse: r.linha.cdRepasse,
      liqPago: r.linha.liqPago,
      dtPagamento: r.linha.dtPagamento,
      ordem: r.linha.ordem + 1,
      arquivo: r.arquivo ? path.relative(config.paths.root, r.arquivo) : null,
      erro: r.erro,
    })),
  };

  fs.mkdirSync(config.paths.logs, { recursive: true });
  fs.writeFileSync(
    path.join(config.paths.logs, 'repasses-cruzeiro.json'),
    JSON.stringify(resumo, null, 2),
    'utf-8'
  );

  const L: string[] = [];
  L.push('# Santa Casa de Cruzeiro — Rel. Pag. Prestador por repasse');
  L.push('');
  L.push(`- **Prestador:** 293 — Santa Casa de Misericórdia de Cruzeiro`);
  L.push(`- **Período:** ${periodoIni} a ${periodoFim}`);
  L.push(`- **Gerado em:** ${new Date().toLocaleString('pt-BR')}`);
  L.push(`- **Pasta dos PDFs:** \`downloads/${op.name}/${unidade.id}\``);
  L.push('');
  L.push(`## Resumo`);
  L.push('');
  L.push(`| Métrica | Valor |`);
  L.push(`|---|---|`);
  L.push(`| Repasses no período | ${todas.length} |`);
  L.push(`| PDFs baixados | ${baixados.length} |`);
  L.push(`| Falhas | ${falhas.length} |`);
  L.push(`| Meses sem nenhum repasse | ${mesesSemRepasse.length ? mesesSemRepasse.map((m) => m.mesExtenso).join(', ') : 'nenhum'} |`);
  L.push('');
  L.push(`## Repasses e PDFs por mês`);
  L.push('');
  L.push(`| Mês | Período consultado | Repasses | PDFs |`);
  L.push(`|---|---|---:|---:|`);
  for (const m of resumoMeses) {
    L.push(`| ${m.mesExtenso} | ${m.janela.inicio}–${m.janela.fim} | ${m.repasses} | ${m.pdfs} |`);
  }
  L.push('');
  if (falhas.length) {
    L.push(`## Falhas`);
    L.push('');
    L.push(`| Comp. | NF/ID | Cd. Repasse | Erro |`);
    L.push(`|---|---|---|---|`);
    for (const r of falhas) {
      L.push(`| ${r.linha.competencia} | ${r.linha.idNotaFiscal} | ${r.linha.cdRepasse} | ${r.erro ?? ''} |`);
    }
    L.push('');
  }
  L.push(`## Todos os repasses`);
  L.push('');
  L.push(`| Comp. | NF / ID | Cd. Repasse | Líq. Pago | Dt Pagamento | PDF |`);
  L.push(`|---|---|---|---:|---|---|`);
  for (const r of todas) {
    L.push(
      `| ${r.linha.competencia} | ${r.linha.idNotaFiscal} | ${r.linha.cdRepasse} | ${r.linha.liqPago} | ${r.linha.dtPagamento} | ${r.arquivo ? '✅ ' + path.basename(r.arquivo) : '❌ ' + (r.erro ?? 'falhou')} |`
    );
  }
  L.push('');
  fs.writeFileSync(path.join(config.paths.logs, 'repasses-cruzeiro.md'), L.join('\n'), 'utf-8');

  logger.info('\n' + '═'.repeat(64));
  for (const m of resumoMeses) logger.info(`  ${m.mesExtenso}: ${m.repasses} repasses / ${m.pdfs} pdfs`);
  logger.info('─'.repeat(64));
  logger.info(`Repasses no periodo: ${todas.length}`);
  logger.info(`PDFs baixados:       ${baixados.length}`);
  logger.info(`Falhas:              ${falhas.length}`);
  logger.info(`Meses sem repasse:   ${mesesSemRepasse.map((m) => m.mes).join(', ') || '(nenhum)'}`);
  logger.info(`Relatorio: ${path.join(config.paths.logs, 'repasses-cruzeiro.md')}`);
  logger.info('═'.repeat(64));

  process.exit(falhas.length ? 1 : 0);
}

main().catch((err) => {
  logger.error(String(err));
  process.exit(1);
});
