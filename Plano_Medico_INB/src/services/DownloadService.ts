import type { BrowserContext } from 'playwright';
import fs from 'fs';
import path from 'path';
import { PASTAS, config, getPeriodoFromEnv, garantirPastas, pastaDemonstrativo } from '../config/index.js';
import { DemonstrativosPage, baixarViaApi, tentarVariantesXml } from './DemonstrativosService.js';
import { logger } from '../utils/logger.js';
import { referenciaNoPeriodo, formatCompetenciaFilename } from '../utils/retry.js';
import type { Page } from 'playwright';

function identificadorPagamento(row: { competencia: string; dataPagamento: string; dataSolicitacao: string }): string {
  if (row.competencia) return `pagamento_${formatCompetenciaFilename(row.competencia)}`;
  if (row.dataPagamento) return `pagamento_${row.dataPagamento.replace(/\//g, '-')}`;
  return `pagamento_${row.dataSolicitacao.replace(/[:\s]/g, '_')}`;
}

function identificadorAnalise(row: { protocolo: string; dataSolicitacao: string }): string {
  if (row.protocolo) return `analise_${row.protocolo}`;
  return `analise_${row.dataSolicitacao.replace(/[:\s]/g, '_')}`;
}

export class DownloadService {
  constructor(
    private page: Page,
    private context: BrowserContext
  ) {}

  async baixarPagamentos(): Promise<number> {
    const periodo = getPeriodoFromEnv();
    const destDir = pastaDemonstrativo(PASTAS.pagamento);
    const demo = new DemonstrativosPage(this.page);
    await demo.irParaPagamento();

    const rows = await demo.listarDemonstrativos();
    logger.info(`Pagamento: ${rows.length} demonstrativo(s) na tabela`);

    let baixados = 0;
    for (const row of rows) {
      const ref = row.competencia || row.dataPagamento;
      if (!referenciaNoPeriodo(row, periodo.inicio, periodo.fim)) {
        logger.info(`Ignorando ${ref || row.dataSolicitacao} — fora do periodo ${periodo.inicio} a ${periodo.fim}`);
        continue;
      }
      if (row.situacao && row.situacao !== 'Emitido') {
        logger.info(`Ignorando ${ref} — situacao: ${row.situacao}`);
        continue;
      }

      const baseName = identificadorPagamento(row);
      const xmlPath = await tentarVariantesXml(this.context, row.downloadHref, destDir, baseName);
      if (xmlPath) {
        baixados++;
        continue;
      }

      const saved = await baixarViaApi(this.context, row.downloadHref, destDir, baseName);
      if (saved) baixados++;
    }

    return baixados;
  }

  async baixarAnalises(): Promise<number> {
    const destDir = pastaDemonstrativo(PASTAS.analiseConta);
    const demo = new DemonstrativosPage(this.page);

    await demo.irParaAnalise();
    let rows = await demo.listarDemonstrativos();
    logger.info(`Analise: ${rows.length} demonstrativo(s) emitido(s) na tabela`);

    const protocolosConhecidos = await this.coletarProtocolos(rows);

    for (const protocolo of protocolosConhecidos) {
      const jaNaTabela = rows.some((r) => r.protocolo === protocolo);
      if (!jaNaTabela) {
        await demo.emitirAnalisePorProtocolo(protocolo).catch((e) =>
          logger.warn(`Emitir protocolo ${protocolo}: ${e}`)
        );
      }
    }

    await demo.irParaAnalise();
    rows = await demo.listarDemonstrativos();
    logger.info(`Analise apos tentativas: ${rows.length} demonstrativo(s)`);

    let baixados = 0;
    for (const row of rows) {
      if (row.situacao && row.situacao !== 'Emitido') continue;

      const baseName = identificadorAnalise(row);
      const xmlPath = await tentarVariantesXml(this.context, row.downloadHref, destDir, baseName);
      if (xmlPath) {
        baixados++;
        continue;
      }

      const saved = await baixarViaApi(this.context, row.downloadHref, destDir, baseName);
      if (saved) baixados++;
    }

    if (rows.length <= 2) {
      logger.warn(
        'Analise de conta: poucos demonstrativos no portal. Emissao retroativa exige numero de protocolo por competencia — apenas os emitidos manualmente aparecem na tabela.'
      );
    }

    return baixados;
  }

  private async coletarProtocolos(rows: { protocolo: string }[]): Promise<string[]> {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.protocolo) set.add(r.protocolo);
    }

    const extras = (process.env.PROTOCOLOS_EXTRA || '205314,198128')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    extras.forEach((p) => set.add(p));

    return [...set];
  }
}

export async function executarDownloads(page: Page, context: BrowserContext): Promise<void> {
  garantirPastas();
  const svc = new DownloadService(page, context);

  const nPag = await svc.baixarPagamentos();
  logger.info(`Pagamento: ${nPag} arquivo(s) baixado(s)`);

  const nAn = await svc.baixarAnalises();
  logger.info(`Analise de conta: ${nAn} arquivo(s) baixado(s)`);

  const root = path.join(config.paths.downloads, config.clinica, config.operadoraNome);
  logger.info(`Downloads em: ${root}`);
}
