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

/** Loga como Cruzeiro, pesquisa um periodo e despeja TODA a estrutura da tela de
 *  resultados: tabelas, linhas, links/botoes de download, selects, iframes. */
async function main(): Promise<void> {
  const ini = process.argv[2] || '01/07/2025';
  const fim = process.argv[3] || '30/09/2025';

  const op =
    getOperadoraById(loadOperadoras(), 'santa-casa-cruzeiro') ||
    getOperadoraById(loadOperadoras(), 'santa-casa')!;
  const unidade = op.unidades[0];

  const page = await browserManager.init();
  try {
    await page.goto(op.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const login = new LoginPage(page);
    const ok = await login.performLogin(op.usuario, op.senha, unidade);
    logger.info(`login: ${ok}`);
    if (unidade) await login.selectUnidade(unidade.match);

    const extrato = new ExtratoPagamentoPage(page, getRelatorio(op));
    await extrato.navigateToExtrato();
    await extrato.setPeriodo(ini, fim);
    await extrato.pesquisar();
    await sleep(4000);

    // evaluate via string p/ evitar o helper __name que o tsx/esbuild injeta
    const dump = (await page.evaluate(`(() => {
      const T = (el) => (el && el.textContent || '').replace(/\\s+/g, ' ').trim();

      const tables = Array.from(document.querySelectorAll('table')).map((t, i) => {
        const rows = Array.from(t.querySelectorAll('tr'));
        return {
          idx: i, id: t.id, className: t.className, rowCount: rows.length,
          headers: Array.from((rows[0] && rows[0].querySelectorAll('th,td')) || []).map(T),
          sampleRows: rows.slice(1, 8).map((r) => Array.from(r.querySelectorAll('td')).map(T)),
        };
      });

      const selects = Array.from(document.querySelectorAll('select')).map((s) => ({
        id: s.id, name: s.name, visible: !!s.offsetParent,
        options: Array.from(s.options).map((o) => ({ v: o.value, t: (o.textContent || '').trim() })),
      }));

      const clickies = Array.from(document.querySelectorAll('a, button, cr-icon-button, [onclick], img[onclick], i[onclick]'))
        .filter((el) => /download|baixar|pdf|imprim|relat|demonstr|save|exportar|xls|excel/i.test(el.outerHTML || ''))
        .slice(0, 50)
        .map((el) => ({
          tag: el.tagName, id: el.id, href: el.getAttribute('href'),
          onclick: el.getAttribute('onclick'), title: el.getAttribute('title'),
          aria: el.getAttribute('aria-label'), text: T(el).slice(0, 80),
        }));

      const dataRowsWithLinks = Array.from(document.querySelectorAll('table tr'))
        .filter((r) => r.querySelector('a[href], a[onclick], [onclick]')).length;

      return {
        url: location.href,
        bodyText: document.body.innerText.slice(0, 3000),
        tables, selects, clickies, dataRowsWithLinks,
        totalRows: document.querySelectorAll('table tr').length,
        totalLinks: document.querySelectorAll('a[href]').length,
        iframes: Array.from(document.querySelectorAll('iframe')).map((f) => f.src),
        paginacao: T(document.querySelector('[class*="pag"], [id*="pag"], .paginacao, .pagination')),
      };
    })()`)) as Record<string, unknown>;

    const outDir = config.paths.logs;
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, 'probe-resultados-cruzeiro.json');
    fs.writeFileSync(outFile, JSON.stringify({ periodo: { ini, fim }, ...dump }, null, 2), 'utf-8');
    console.log(JSON.stringify(dump, null, 2));
    console.log('\n--> salvo em', outFile);

    const htmlFile = path.join(outDir, 'probe-resultados-cruzeiro.html');
    fs.writeFileSync(htmlFile, await page.content(), 'utf-8');
    console.log('--> html completo em', htmlFile);

    await browserManager.screenshot('probe-resultados-cruzeiro');
  } finally {
    await browserManager.close();
  }
}

main().catch((e) => {
  logger.error(String(e));
  process.exit(1);
});
