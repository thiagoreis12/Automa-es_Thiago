import { browserManager } from '../browser/BrowserManager.js';
import { config, garantirPastas, getPeriodoFromEnv } from '../config/index.js';
import type { Credenciais } from '../config/companies.js';
import { LoginPage } from '../pages/LoginPage.js';
import { DemonstrativosPage } from '../pages/DemonstrativosPage.js';
import { DemonstrativosApi } from './DemonstrativosApi.js';
import { fatiarPeriodoMensalNoPortal, slugPeriodo } from '../utils/dateChunks.js';
import type { TipoDownload } from '../utils/cli.js';
import { logger } from '../utils/logger.js';
import { sleep } from '../utils/retry.js';

export interface JobResult {
  tipo: 'analise' | 'pagamento';
  janela: { inicio: string; fim: string };
  ok: boolean;
  arquivos?: string[];
  erro?: string;
}

export interface RunSummary {
  total: number;
  ok: number;
  falhas: JobResult[];
  periodo: { inicio: string; fim: string };
  avisos: string[];
}

function querAnalise(tipo: TipoDownload): boolean {
  return tipo === 'all' || tipo === 'analise';
}

function querPagamento(tipo: TipoDownload): boolean {
  return tipo === 'all' || tipo === 'pagamento';
}

export class DownloadService {
  private async login(credenciais: Credenciais): Promise<boolean> {
    const page = browserManager.getPage();
    if (!page) return false;
    const loginPage = new LoginPage(page);

    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      logger.info(`Login tentativa ${tentativa}/3...`);
      await page.goto(config.loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      await sleep(1500);

      const ok = await loginPage.performLogin(credenciais.usuario, credenciais.senha);
      if (ok) {
        await loginPage.abrirAreaCredenciados();
        return true;
      }

      logger.warn('Login nao concluido — aguardando 5s e tentando de novo');
      await sleep(5000);
    }

    return false;
  }

  async run(credenciais: Credenciais, inicio?: string, fim?: string, tipo: TipoDownload = 'all'): Promise<RunSummary> {
    const periodo = getPeriodoFromEnv();
    const ini = inicio || periodo.inicio;
    const end = fim || periodo.fim;

    logger.info(`Periodo solicitado: ${ini} -> ${end} (${slugPeriodo(ini, end)})`);
    logger.info(`Tipo: ${tipo}`);

    const { janelas, avisos } = fatiarPeriodoMensalNoPortal(ini, end);
    for (const aviso of avisos) logger.warn(aviso);
    if (janelas.length) {
      logger.info(`Janelas mensais dentro do portal: ${janelas.map((j) => `${j.inicio}-${j.fim}`).join(', ')}`);
    }

    garantirPastas();

    const falhas: JobResult[] = [];
    let ok = 0;
    let total = 0;

    await browserManager.init();

    try {
      const loginOk = await this.login(credenciais);
      if (!loginOk) {
        throw new Error('Falha no login');
      }

      const page = browserManager.getPage();
      if (!page) throw new Error('Pagina indisponivel apos login');

      // Sessao/cookies no browser; buscas e downloads via POST+GET (links no HTML da resposta).
      await new DemonstrativosPage(page).navigateToDemonstrativos();
      const api = new DemonstrativosApi(page);

      if (!janelas.length) {
        logger.warn('Nenhuma janela dentro do limite do portal Cabesp — encerrando.');
        return { total: 0, ok: 0, falhas, periodo: { inicio: ini, fim: end }, avisos };
      }

      for (const janela of janelas) {
        if (querAnalise(tipo)) {
          total++;
          try {
            logger.info(`Analise de Conta Medica ${janela.inicio} -> ${janela.fim}`);
            const arquivos = await api.processJanela('DAnContaMedica', janela.inicio, janela.fim);
            ok++;
            void arquivos;
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            logger.error(`Erro na Analise de Conta ${janela.inicio}-${janela.fim}: ${msg}`);
            await browserManager.screenshot(`erro-analise-${slugPeriodo(janela.inicio, janela.fim)}`);
            falhas.push({ tipo: 'analise', janela, ok: false, erro: msg });
          }
          await sleep(500);
        }

        if (querPagamento(tipo)) {
          total++;
          try {
            logger.info(`Pagamento ${janela.inicio} -> ${janela.fim}`);
            const arquivos = await api.processJanela('DPagamento', janela.inicio, janela.fim);
            ok++;
            void arquivos;
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            logger.error(`Erro no Pagamento ${janela.inicio}-${janela.fim}: ${msg}`);
            await browserManager.screenshot(`erro-pagamento-${slugPeriodo(janela.inicio, janela.fim)}`);
            falhas.push({ tipo: 'pagamento', janela, ok: false, erro: msg });
          }
          await sleep(500);
        }
      }
    } finally {
      await browserManager.close();
    }

    return { total, ok, falhas, periodo: { inicio: ini, fim: end }, avisos };
  }
}

export const downloadService = new DownloadService();
