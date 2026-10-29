import { browserManager } from '@browser/BrowserManager.js';
import { config, isDevelopment } from '@config/index.js';
import {
  getConfiguredCompanies,
  getCompanyById,
  loadCompanies,
  type Company,
} from '@config/companies.js';
import { LoginPage } from '@pages/LoginPage.js';
import { DemonstrativosPage, type ResultadoCompetencia } from '@pages/DemonstrativosPage.js';
import { logger, logHeader, logSection, logSuccess, logEtapa } from '@utils/logger.js';
import { getCompanyArg } from '@utils/cli.js';

function competenciaAtual(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function noPeriodo(c: string): boolean {
  const fim = config.periodo.final || competenciaAtual();
  return c >= config.periodo.inicial && c <= fim;
}

class CapesespBot {
  async run(): Promise<void> {
    logHeader('CAPESESP — DEMONSTRATIVOS');
    logger.info(`Ambiente: ${config.env} | Headless: ${config.browser.headless}`);
    logger.info(`Periodo: ${config.periodo.inicial} a ${config.periodo.final || competenciaAtual()}`);

    try {
      loadCompanies();
      const companies = this.getCompaniesToProcess();
      if (!companies.length) {
        logger.error('Nenhuma empresa para processar');
        return;
      }
      for (const company of companies) {
        await this.processCompany(company);
      }
      logSuccess('Processamento concluido!');
    } catch (error) {
      logger.error(`Erro fatal: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot('error-fatal');
      process.exitCode = 1;
    } finally {
      if (!isDevelopment()) await browserManager.close();
    }
  }

  private getCompaniesToProcess(): Company[] {
    const arg = getCompanyArg();
    if (arg) {
      if (arg === 'all') return getConfiguredCompanies();
      const c = getCompanyById(arg);
      if (c?.login && c.password) return [c];
      logger.error(`Empresa nao encontrada: ${arg}`);
      return [];
    }
    return getConfiguredCompanies();
  }

  private async processCompany(company: Company): Promise<void> {
    const TOTAL = 3;
    logSection(`Processando: ${company.name}`);
    const resultados: ResultadoCompetencia[] = [];

    try {
      const page = await browserManager.init();

      logEtapa(1, TOTAL, `Login — ${company.name}`);
      await page.goto(config.urls.login, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const login = new LoginPage(page);
      if (!(await login.performLogin(company.login, company.password))) {
        logger.error(`Falha no login: ${company.name}`);
        await browserManager.screenshot(`login-failed-${company.id}`);
        process.exitCode = 1;
        return;
      }
      await login.fecharAvisos();
      const urlInicio = page.url();
      const demo = new DemonstrativosPage(page, company.name);

      const tipos = config.tipos;

      logEtapa(2, TOTAL, 'Demonstrativos de Pagamento');
      if (!tipos.includes('pagamento')) {
        logger.info('Pagamento desabilitado por hora (XML do portal e o mesmo de Analise). Use TIPOS=pagamento,analise para reativar.');
      }
      const framePag = tipos.includes('pagamento') ? await demo.abrirMenu('pagamento', urlInicio) : null;
      if (framePag) {
        const compsPag = (await demo.competenciasDisponiveis(framePag, 'pagamento')).filter(noPeriodo).sort();
        logger.info(`Competencias de pagamento: ${compsPag.join(', ')}`);
        for (const c of compsPag) {
          try {
            resultados.push(await demo.processarPagamento(framePag, c));
          } catch (e) {
            const msg = `Pagamento ${c}: ${e instanceof Error ? e.message : e}`;
            logger.error(msg);
            resultados.push({ competencia: c, tipo: 'pagamento', baixados: [], falhas: [msg], pendentes: [], vazio: false });
          }
        }
      }

      logEtapa(3, TOTAL, 'Demonstrativos de Análise de Contas');
      if (!tipos.includes('analise')) {
        logger.info('Analise ignorada (TIPOS)');
        return;
      }
      const frameAna = await demo.abrirMenu('analise', urlInicio);
      const compsAna = (await demo.competenciasDisponiveis(frameAna, 'analise')).filter(noPeriodo).sort();
      logger.info(`Competencias de analise: ${compsAna.join(', ')}`);
      for (const c of compsAna) {
        try {
          resultados.push(await demo.processarAnalise(c));
        } catch (e) {
          const msg = `Analise ${c}: ${e instanceof Error ? e.message : e}`;
          logger.error(msg);
          resultados.push({ competencia: c, tipo: 'analise', baixados: [], falhas: [msg], pendentes: [], vazio: false });
        }
      }
    } catch (error) {
      logger.error(`Erro ao processar ${company.name}: ${error instanceof Error ? error.message : error}`);
      await browserManager.screenshot(`error-${company.id}`);
      process.exitCode = 1;
    } finally {
      if (resultados.some((r) => r.falhas.length > 0)) {
        process.exitCode = 1;
      }
      await browserManager.close();
      this.resumo(resultados);
    }
  }

  private resumo(resultados: ResultadoCompetencia[]): void {
    logSection('RESUMO');
    for (const tipo of ['pagamento', 'analise'] as const) {
      const rs = resultados.filter((r) => r.tipo === tipo);
      const total = rs.reduce((n, r) => n + r.baixados.length, 0);
      const falhas = rs.reduce((n, r) => n + r.falhas.length, 0);
      logger.info(`${tipo === 'pagamento' ? 'Pagamento' : 'Analise'}: ${total} XML(s), ${falhas} falha(s)`);
      for (const r of rs) {
        const status = r.falhas.length
          ? `${r.falhas.length} falha(s)`
          : r.pendentes.length
            ? `${r.pendentes.length} PEG(s) sem XML no portal (em análise)`
            : r.vazio
              ? 'sem demonstrativo'
              : 'ok';
        logger.info(`  ${r.competencia}: ${r.baixados.length} XML(s) — ${status}`);
      }
    }
  }
}

process.on('SIGINT', async () => {
  await browserManager.close();
  process.exit(0);
});

new CapesespBot().run().catch((error) => {
  logger.error(`Erro nao tratado: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
