import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '../config/index.js';
import { loadOperadoras, getOperadoraById, getRelatorio } from '../config/companies.js';
import { browserManager } from '../browser/BrowserManager.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

/** Faz UMA pesquisa no intervalo dado e lista TODAS as linhas do grid (sem baixar nada). */
const EVAL = `(() => {
  const T = (el) => (el && el.textContent || '').replace(/\\s+/g, ' ').trim();
  const selects = Array.from(document.querySelectorAll('select[id^="ext-relatorios"]'));
  return selects.map((sel, i) => {
    const tds = sel.closest('tr') ? Array.from(sel.closest('tr').querySelectorAll('td')).map(T) : [];
    return { i, comp: tds[0]||'', id: tds[1]||'', liq: tds[11]||'', prev: tds[12]||'', dtpg: tds[13]||'', rep: tds[14]||'' };
  });
})()`;

async function main(): Promise<void> {
  const ini = process.argv[2] || '01/07/2025';
  const fim = process.argv[3] || '10/09/2026';

  const op = getOperadoraById(loadOperadoras(), 'santa-casa-cruzeiro')!;
  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const login = new LoginPage(page);
    await login.performLogin(op.usuario, op.senha, op.unidades[0]);
    await login.selectUnidade(op.unidades[0].match);

    const extrato = new ExtratoPagamentoPage(page, getRelatorio(op));
    await extrato.navigateToExtrato();
    await extrato.setPeriodo(ini, fim);
    await extrato.pesquisar();
    await sleep(4000);

    const rows = (await page.evaluate(EVAL)) as Array<Record<string, string | number>>;
    logger.info(`Intervalo ${ini} -> ${fim}: ${rows.length} linha(s) de repasse`);

    const porMes = new Map<string, number>();
    for (const r of rows) {
      const c = String(r.comp || '??');
      porMes.set(c, (porMes.get(c) || 0) + 1);
    }
    for (const [k, v] of [...porMes.entries()].sort()) logger.info(`  comp ${k}: ${v}`);

    const out = path.join(config.paths.logs, 'contagem-repasses-cruzeiro.json');
    fs.writeFileSync(out, JSON.stringify({ intervalo: { ini, fim }, total: rows.length, rows }, null, 2));
    console.log('salvo:', out);
    for (const r of rows) console.log(`#${r.i}  ${r.comp}  ${r.id}  rep ${r.rep}  prev ${r.prev}  dtpg ${r.dtpg}  liq ${r.liq}`);
  } finally {
    await browserManager.close();
  }
}

main().catch((e) => {
  logger.error(String(e));
  process.exit(1);
});
