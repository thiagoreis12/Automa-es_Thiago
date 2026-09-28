import type { Page } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'module';
import { DemonstrativosPage } from '@pages/DemonstrativosPage.js';
import { DEMONSTRATIVOS, ROOT_DIR, dirs, type DemonstrativoKey } from '@config/index.js';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const clinicaDownloads = require(path.join(ROOT_DIR, '..', 'lib', 'clinicaDownloads.js'));
import { buildMonthRange, type MesAno } from '@config/dates.js';
import { logger } from '@utils/logger.js';
import { retry } from '@utils/retry.js';
import type { Company } from '@config/companies.js';

function sanitizeFolderName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/[^a-zA-Z0-9\- _]/g, '')
    .trim();
}

export class DownloadService {
  private readonly demonstrativosPage: DemonstrativosPage;

  constructor(private readonly page: Page, private readonly company: Company) {
    this.demonstrativosPage = new DemonstrativosPage(page);
  }

  /** Baixa um tipo de demonstrativo (Conta Medica ou Pagamento) para todo o periodo configurado. */
  async baixarPeriodo(tipo: DemonstrativoKey, meses: MesAno[] = buildMonthRange()): Promise<string[]> {
    const config = DEMONSTRATIVOS[tipo];
    const destino = this.getDestDir(config.tipo);
    fs.mkdirSync(destino, { recursive: true });

    const arquivosSalvos: string[] = [];

    for (const mesAno of meses) {
      await retry(
        async () => {
          logger.info(`[${this.company.id}] Abrindo ${config.label} para ${mesAno.label}`);
          // Reabre o menu e o demonstrativo a cada mes, replicando o fluxo
          // manual: header_logo_topdown -> link do demonstrativo -> mes/ano.
          await this.demonstrativosPage.abrirDemonstrativo(tipo);

          const download = await this.demonstrativosPage.baixarMesAno(mesAno);
          const destPath = path.join(destino, `${mesAno.mes}_${mesAno.ano}.txt`);
          await download.saveAs(destPath);

          logger.info(`[${this.company.id}] Arquivo salvo: ${destPath}`);
          arquivosSalvos.push(destPath);
        },
        { attempts: 2, label: `${config.label} ${mesAno.label}` }
      );
    }

    return arquivosSalvos;
  }

  /** Baixa Conta Medica e Pagamento para todo o periodo configurado. */
  async baixarTudo(meses: MesAno[] = buildMonthRange()): Promise<Record<string, string[]>> {
    const resultado: Record<string, string[]> = {};

    for (const tipo of Object.keys(DEMONSTRATIVOS) as DemonstrativoKey[]) {
      resultado[tipo] = await this.baixarPeriodo(tipo, meses);
    }

    return resultado;
  }

  private getDestDir(tipoPasta: string): string {
    if (process.env.DOWNLOADS_DIR?.trim()) {
      return path.join(dirs.downloads, sanitizeFolderName(this.company.name), tipoPasta);
    }
    const { clinica, subclinica: sub } = clinicaDownloads.resolveEmpresa(this.company.name);
    if (tipoPasta.toLowerCase().includes('pagamento')) {
      return clinicaDownloads.pathDemonstrativoPagamento(clinica, 'Gama', sub);
    }
    return clinicaDownloads.pathDemonstrativoConta(clinica, 'Gama', sub);
  }
}
