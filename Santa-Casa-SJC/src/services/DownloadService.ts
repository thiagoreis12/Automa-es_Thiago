import { browserManager } from '../browser/BrowserManager.js';
import { getPeriodoFromEnv } from '../config/index.js';
import type { Operadora, Unidade } from '../config/companies.js';
import { getRelatorio } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';
import { ExtratoPagamentoPage } from '../pages/ExtratoPagamentoPage.js';
import { fatiarPorMes, slugPeriodo, type JanelaDatas } from '../utils/dateChunks.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

export interface JobResult {
  operadora: string;
  unidade: string;
  janela: JanelaDatas;
  ok: boolean;
  arquivo?: string;
  /** identificacao do repasse (competencia / NF / Cd. Repasse) */
  repasse?: string;
  erro?: string;
}

export interface RunSummary {
  total: number;
  ok: number;
  falhas: JobResult[];
  periodo: { inicio: string; fim: string };
}

export class DownloadService {
  async processUnidade(
    operadora: Operadora,
    unidade: Unidade,
    inicio: string,
    fim: string
  ): Promise<JobResult[]> {
    const janelas = fatiarPorMes(inicio, fim);
    const results: JobResult[] = [];

    if (!operadora.portalUrl) {
      throw new Error(`portalUrl nao configurada para ${operadora.name}`);
    }

    logger.info(`\n--- ${operadora.name} / ${unidade.id} (${janelas.length} janela(s)) ---`);

    const page = await browserManager.init();

    try {
      await page.goto(operadora.portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

      const loginPage = new LoginPage(page);
      const loginOk = await loginPage.performLogin(operadora.usuario, operadora.senha, unidade);
      if (!loginOk) {
        for (const janela of janelas) {
          results.push({
            operadora: operadora.name,
            unidade: unidade.id,
            janela,
            ok: false,
            erro: 'Falha no login',
          });
        }
        return results;
      }

      const unidadeOk = await loginPage.selectUnidade(unidade.match);
      if (!unidadeOk) {
        for (const janela of janelas) {
          results.push({
            operadora: operadora.name,
            unidade: unidade.id,
            janela,
            ok: false,
            erro: `Unidade nao encontrada: ${unidade.match}`,
          });
        }
        return results;
      }

      const extratoPage = new ExtratoPagamentoPage(page, getRelatorio(operadora));
      await extratoPage.navigateToExtrato();

      for (const janela of janelas) {
        try {
          logger.info(`Janela ${janela.inicio} -> ${janela.fim}`);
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
              janela,
              ok: true,
              erro: 'Sem repasses no periodo',
            });
          }

          for (const { linha, arquivo, erro } of linhas) {
            results.push({
              operadora: operadora.name,
              unidade: unidade.id,
              janela,
              ok: arquivo !== null,
              arquivo: arquivo ?? undefined,
              repasse: `${linha.competencia} / ${linha.idNotaFiscal} / rep ${linha.cdRepasse}`,
              erro: arquivo !== null ? undefined : erro || 'download falhou',
            });
          }
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          logger.error(`Erro na janela ${janela.inicio}-${janela.fim}: ${msg}`);
          await browserManager.screenshot(`erro-${operadora.id}-${unidade.id}`);
          results.push({
            operadora: operadora.name,
            unidade: unidade.id,
            janela,
            ok: false,
            erro: msg,
          });
        }

        await sleep(1000);
      }
    } finally {
      await browserManager.close();
    }

    return results;
  }

  async processOperadora(operadora: Operadora, inicio: string, fim: string): Promise<JobResult[]> {
    if (!operadora.usuario || !operadora.senha) {
      logger.warn(`Pulando ${operadora.name}: credenciais nao configuradas`);
      return [];
    }
    const all: JobResult[] = [];
    for (const unidade of operadora.unidades) {
      const partial = await this.processUnidade(operadora, unidade, inicio, fim);
      all.push(...partial);
      await sleep(3000);
    }
    return all;
  }

  async run(operadoras: Operadora[], inicio?: string, fim?: string): Promise<RunSummary> {
    const periodo = getPeriodoFromEnv();
    const ini = inicio || periodo.inicio;
    const end = fim || periodo.fim;

    logger.info(`Periodo global: ${ini} -> ${end} (${slugPeriodo(ini, end)})`);

    const falhas: JobResult[] = [];
    let ok = 0;
    let total = 0;

    for (const operadora of operadoras) {
      const results = await this.processOperadora(operadora, ini, end);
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
