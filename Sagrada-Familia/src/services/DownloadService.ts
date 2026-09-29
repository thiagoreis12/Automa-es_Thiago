import { browserManager } from '../browser/BrowserManager.js';
import { getPeriodoFromEnv, garantirPastaFaturamento } from '../config/index.js';
import type { Operadora, Unidade } from '../config/companies.js';
import { getRelatorio } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';
import { FaturamentoPage } from '../pages/FaturamentoPage.js';
import { fatiarPorMes, slugPeriodo, type JanelaDatas } from '../utils/dateChunks.js';
import type { TipoDownload } from '../utils/cli.js';
import { logger } from '../utils/logger.js';
import { sleep, sanitizeForFilename } from '../utils/retry.js';

export interface JobResult {
  operadora: string;
  unidade: string;
  tipo: 'extrato' | 'faturamento';
  janela: JanelaDatas;
  ok: boolean;
  arquivo?: string;
  arquivos?: string[];
  /** identificacao do repasse (competencia / NF / Cd. Repasse), so' p/ tipo 'extrato' */
  repasse?: string;
  erro?: string;
}

export interface RunSummary {
  total: number;
  ok: number;
  falhas: JobResult[];
  periodo: { inicio: string; fim: string };
}

function querExtrato(tipo: TipoDownload): boolean {
  return tipo === 'all' || tipo === 'extrato';
}

function querFaturamento(tipo: TipoDownload): boolean {
  return tipo === 'all' || tipo === 'faturamento';
}

export class DownloadService {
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

    logger.info(`\n--- ${operadora.name} / ${unidade.id} ---`);

    const page = await browserManager.init();

    try {
      await page.goto(operadora.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

      const loginPage = new LoginPage(page);
      const loginOk = await loginPage.performLogin(operadora.usuario, operadora.senha, unidade);
      if (!loginOk) {
        results.push({
          operadora: operadora.name,
          unidade: unidade.id,
          tipo: querFaturamento(tipo) && !querExtrato(tipo) ? 'faturamento' : 'extrato',
          janela: { inicio, fim },
          ok: false,
          erro: 'Falha no login',
        });
        return results;
      }

      const unidadeOk = await loginPage.selectUnidade(unidade.match);
      if (!unidadeOk) {
        results.push({
          operadora: operadora.name,
          unidade: unidade.id,
          tipo: querFaturamento(tipo) && !querExtrato(tipo) ? 'faturamento' : 'extrato',
          janela: { inicio, fim },
          ok: false,
          erro: `Unidade nao encontrada: ${unidade.match}`,
        });
        return results;
      }

      if (querExtrato(tipo)) {
        // Janela mensal: o filtro do Extrato trabalha por competencia — janelas de
        // 90 dias que cruzam a virada do mes trazem a mesma competencia repetida.
        const janelas = fatiarPorMes(inicio, fim);
        try {
          const extratoPage = new ExtratoPagamentoPage(page, getRelatorio(operadora));
          await extratoPage.navigateToExtrato();

          for (const janela of janelas) {
            try {
              logger.info(`Extrato ${janela.inicio} -> ${janela.fim}`);
              const linhas = await extratoPage.processJanela(
                operadora.name,
                unidade.id,
                janela.inicio,
                janela.fim
              );

              if (!linhas.length) {
                results.push({
                  operadora: operadora.name,
                  unidade: unidade.id,
                  tipo: 'extrato',
                  janela,
                  ok: true,
                  erro: 'Sem repasses no periodo',
                });
              }

              for (const { linha, arquivo, erro } of linhas) {
                results.push({
                  operadora: operadora.name,
                  unidade: unidade.id,
                  tipo: 'extrato',
                  janela,
                  ok: arquivo !== null,
                  arquivo: arquivo ?? undefined,
                  repasse: `${linha.competencia} / ${linha.idNotaFiscal} / rep ${linha.cdRepasse}`,
                  erro: arquivo !== null ? undefined : erro || 'download falhou',
                });
              }
            } catch (error) {
              const msg = error instanceof Error ? error.message : String(error);
              logger.error(`Erro no extrato ${janela.inicio}-${janela.fim}: ${msg}`);
              await browserManager.screenshot(`erro-extrato-${operadora.id}-${unidade.id}`);
              results.push({
                operadora: operadora.name,
                unidade: unidade.id,
                tipo: 'extrato',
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
            tipo: 'extrato',
            janela: { inicio, fim },
            ok: false,
            erro: msg,
          });
        }
      }

      if (querFaturamento(tipo)) {
        garantirPastaFaturamento(
          sanitizeForFilename(operadora.name),
          sanitizeForFilename(unidade.id)
        );
        const meses = fatiarPorMes(inicio, fim);
        const fatPage = new FaturamentoPage(page);
        await fatPage.navigateToFaturamento();

        for (const janela of meses) {
          try {
            logger.info(`Faturamento ${janela.inicio} -> ${janela.fim}`);
            const arquivos = await fatPage.processJanela(
              operadora.name,
              unidade.id,
              janela.inicio,
              janela.fim
            );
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
