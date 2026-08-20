import { browserManager } from '../browser/BrowserManager.js';
import { config, getPeriodoFromEnv, garantirPastas } from '../config/index.js';
import type { Operadora, Unidade } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';
import { FaturamentoPage } from '../pages/FaturamentoPage.js';
import { fatiarPeriodo, fatiarPorMes, slugPeriodo, type JanelaDatas } from '../utils/dateChunks.js';
import type { TipoDownload } from '../utils/cli.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

export interface JobResult {
  operadora: string;
  unidade: string;
  tipo: 'faturamento' | 'pagamento' | 'analise';
  janela: JanelaDatas;
  ok: boolean;
  arquivos?: string[];
  erro?: string;
}

export interface RunSummary {
  total: number;
  ok: number;
  falhas: JobResult[];
  periodo: { inicio: string; fim: string };
}

function querExtrato(tipo: TipoDownload): boolean {
  return tipo === 'all' || tipo === 'extrato' || tipo === 'pagamento' || tipo === 'analise';
}

function querFaturamento(tipo: TipoDownload): boolean {
  return tipo === 'all' || tipo === 'faturamento';
}

export class DownloadService {
  private async loginComRetry(portalUrl: string, usuario: string, senha: string, unidade: Unidade): Promise<boolean> {
    const page = browserManager.getPage();
    if (!page) return false;
    const loginPage = new LoginPage(page);

    for (let tentativa = 1; tentativa <= 5; tentativa++) {
      logger.info(`Login tentativa ${tentativa}/5...`);
      await page.goto(portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      await sleep(1500);

      if (page.url().startsWith('chrome-error://')) {
        logger.warn('Pagina de login recusou conexao — aguardando 8s');
        await sleep(8000);
        continue;
      }

      const ok = await loginPage.performLogin(usuario, senha, unidade);
      if (ok) {
        await loginPage.selectUnidade(unidade.match);
        return true;
      }

      logger.warn('Login nao concluido — aguardando 8s e tentando de novo');
      await sleep(8000);
    }

    return false;
  }

  async processUnidade(
    operadora: Operadora,
    unidade: Unidade,
    inicio: string,
    fim: string,
    tipo: TipoDownload
  ): Promise<JobResult[]> {
    const results: JobResult[] = [];

    if (!operadora.portalUrl) {
      throw new Error(`portalUrl nao configurada para ${operadora.name}`);
    }

    const pastas = garantirPastas(operadora.name);
    logger.info(`Pastas: ${Object.values(pastas).join(' | ')}`);

    logger.info(`\n--- ${operadora.name} / ${unidade.id} ---`);

    const page = await browserManager.init();

    try {
      const loginOk = await this.loginComRetry(
        operadora.portalUrl,
        operadora.usuario,
        operadora.senha,
        unidade
      );

      if (!loginOk) {
        results.push({
          operadora: operadora.name,
          unidade: unidade.id,
          tipo: querFaturamento(tipo) ? 'faturamento' : 'pagamento',
          janela: { inicio, fim },
          ok: false,
          erro: 'Falha no login',
        });
        return results;
      }

      if (querExtrato(tipo)) {
        const janelas = fatiarPeriodo(inicio, fim, config.maxDiasJanela);
        try {
          const extratoPage = new ExtratoPagamentoPage(page);
          await extratoPage.navigateToExtrato();

          for (const janela of janelas) {
            try {
              logger.info(`Extrato ${janela.inicio} -> ${janela.fim}`);
              const saved = await extratoPage.processJanela(
                operadora.name,
                unidade.id,
                janela.inicio,
                janela.fim,
                tipo
              );

              if (tipo !== 'analise') {
                results.push({
                  operadora: operadora.name,
                  unidade: unidade.id,
                  tipo: 'pagamento',
                  janela,
                  ok: saved.pagamento.length > 0,
                  arquivos: saved.pagamento,
                  erro: saved.pagamento.length ? undefined : 'Sem Demonstrativo de Pagamento',
                });
              }
              if (tipo !== 'pagamento') {
                results.push({
                  operadora: operadora.name,
                  unidade: unidade.id,
                  tipo: 'analise',
                  janela,
                  ok: saved.analise.length > 0,
                  arquivos: saved.analise,
                  erro: saved.analise.length ? undefined : 'Sem Demonstrativo de Analise de Conta',
                });
              }
            } catch (error) {
              const msg = error instanceof Error ? error.message : String(error);
              logger.error(`Erro no extrato ${janela.inicio}-${janela.fim}: ${msg}`);
              await browserManager.screenshot(`erro-extrato-${operadora.id}-${unidade.id}`);
              results.push({
                operadora: operadora.name,
                unidade: unidade.id,
                tipo: 'pagamento',
                janela,
                ok: false,
                erro: msg,
              });
            }
            await sleep(1000);
          }
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          logger.warn(`Extrato de Pagamento indisponivel: ${msg}`);
          results.push({
            operadora: operadora.name,
            unidade: unidade.id,
            tipo: 'pagamento',
            janela: { inicio, fim },
            ok: false,
            erro: msg,
          });
        }
      }

      if (querFaturamento(tipo)) {
        const meses = fatiarPorMes(inicio, fim);
        const fatPage = new FaturamentoPage(page);
        await fatPage.navigateToFaturamento();

        for (const janela of meses) {
          try {
            logger.info(`Faturamento ${janela.inicio} -> ${janela.fim}`);
            const arquivos = await fatPage.processJanela(operadora.name, janela.inicio, janela.fim);
            results.push({
              operadora: operadora.name,
              unidade: unidade.id,
              tipo: 'faturamento',
              janela,
              ok: true,
              arquivos,
            });
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            logger.error(`Erro no faturamento ${janela.inicio}-${janela.fim}: ${msg}`);
            await browserManager.screenshot(`erro-fat-${operadora.id}-${unidade.id}`);
            results.push({
              operadora: operadora.name,
              unidade: unidade.id,
              tipo: 'faturamento',
              janela,
              ok: false,
              erro: msg,
            });
          }
          await sleep(1000);
        }
      }
    } finally {
      await browserManager.close();
    }

    return results;
  }

  async processOperadora(
    operadora: Operadora,
    inicio: string,
    fim: string,
    tipo: TipoDownload
  ): Promise<JobResult[]> {
    if (!operadora.usuario || !operadora.senha) {
      logger.warn(`Pulando ${operadora.name}: credenciais nao configuradas`);
      return [];
    }
    const all: JobResult[] = [];
    for (const unidade of operadora.unidades) {
      const partial = await this.processUnidade(operadora, unidade, inicio, fim, tipo);
      all.push(...partial);
      await sleep(3000);
    }
    return all;
  }

  async run(
    operadoras: Operadora[],
    inicio?: string,
    fim?: string,
    tipo: TipoDownload = 'all'
  ): Promise<RunSummary> {
    const periodo = getPeriodoFromEnv();
    const ini = inicio || periodo.inicio;
    const end = fim || periodo.fim;

    logger.info(`Periodo global: ${ini} -> ${end} (${slugPeriodo(ini, end)})`);
    logger.info(`Tipo: ${tipo}`);

    const falhas: JobResult[] = [];
    let ok = 0;
    let total = 0;

    for (const operadora of operadoras) {
      garantirPastas(operadora.name);
      const results = await this.processOperadora(operadora, ini, end, tipo);
      for (const r of results) {
        total++;
        if (r.ok) ok++;
        else falhas.push(r);
      }
    }

    return { total, ok, falhas, periodo: { inicio: ini, fim: end } };
  }
}

export const downloadService = new DownloadService();
