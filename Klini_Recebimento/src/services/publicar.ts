import * as path from 'path';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'fs';
import { createRequire } from 'module';
import { logger } from '../utils/logger.js';

const require = createRequire(import.meta.url);
const clinicaDownloads = require(path.join(process.cwd(), '..', 'lib', 'clinicaDownloads.js')) as {
  resolveEmpresa: (nome: string) => { clinica: string; subclinica: string };
  pathDemonstrativoConta: (clinica: string, convenio: string, subclinica?: string) => string;
  pathDemonstrativoPagamento: (clinica: string, convenio: string, subclinica?: string) => string;
};

const CONVENIO = 'Klini';

/** Subpasta de trabalho (downloads/{competencia}/{prestador}/...) -> demonstrativo de destino. */
const DESTINO: Record<string, 'conta' | 'pagamento'> = {
  'analise-xml': 'conta',
  analise: 'conta',
  'pagamento-xml': 'pagamento',
  pagamento: 'pagamento',
  'pagamento-so-pdf': 'pagamento',
  'recurso-glosa': 'pagamento',
};

/** Pastas {Clínica}/Klini/[{Subclínica}/]Demonstrativo de Conta|Pagamento do prestador. */
export function pastasClinica(prestador: string): { conta: string; pagamento: string } {
  const { clinica, subclinica } = clinicaDownloads.resolveEmpresa(prestador);
  return {
    conta: clinicaDownloads.pathDemonstrativoConta(clinica, CONVENIO, subclinica),
    pagamento: clinicaDownloads.pathDemonstrativoPagamento(clinica, CONVENIO, subclinica),
  };
}

/**
 * Copia os arquivos baixados do prestador (pasta de trabalho da competencia) para
 * Arquivos_Dowloads_Clínicas, todos os meses juntos. A pasta de trabalho continua intacta
 * porque o resumo.csv, o relatorio XLSX e o --retry-falhas leem dela.
 */
export function publicarNaClinica(dirTrabalho: string, prestador: string): number {
  if (!existsSync(dirTrabalho)) return 0;
  const destinos = pastasClinica(prestador);
  let copiados = 0;
  for (const [sub, tipo] of Object.entries(DESTINO)) {
    const origem = path.join(dirTrabalho, sub);
    if (!existsSync(origem)) continue;
    const destino = destinos[tipo];
    for (const arquivo of readdirSync(origem)) {
      const de = path.join(origem, arquivo);
      if (!statSync(de).isFile()) continue;
      if (!existsSync(destino)) mkdirSync(destino, { recursive: true });
      copyFileSync(de, path.join(destino, arquivo));
      copiados++;
    }
  }
  if (copiados) logger.info(`  ${prestador}: ${copiados} arquivo(s) copiados para ${path.dirname(destinos.conta)}`);
  return copiados;
}
