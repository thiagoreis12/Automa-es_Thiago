import 'dotenv/config';
import path from 'path';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { logger, logHeader, logEtapa } from './utils/logger.js';
import { sanitizeForFilename } from './utils/sanitize.js';
import { descomprimirXmlGuia } from './utils/xmlGuia.js';
import { pastaFaturamentoOperadora } from './config/index.js';
import { getPeriodo } from './config/periodos.js';
import { loadContas, type Conta } from './config/credenciais.js';
import { OrizonSession } from './browser/OrizonSession.js';
import { OrizonApi, type LoteExportado } from './services/OrizonApi.js';
import { exportarGuiasXlsx, type LinhaGuia } from './services/XlsxExporter.js';

const TOTAL_ETAPAS = 4;

function salvarXmlGuia(baseDir: string, lote: LoteExportado, guiaPrestador: string, xmlGuia: string): boolean {
  const xml = descomprimirXmlGuia(xmlGuia);
  if (!xml) return false;
  const dir = path.join(baseDir, 'XML', sanitizeForFilename(String(lote.Numero_Lote)));
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const nome = `guia_${sanitizeForFilename(guiaPrestador || 'sem-numero')}.xml`; // deterministico
  writeFileSync(path.join(dir, nome), xml); // bytes descomprimidos (iso-8859-1)
  return true;
}

async function processarConta(conta: Conta, dtInicial: string, dtFinal: string): Promise<{ guias: number; lotes: number }> {
  logHeader(`Orizon — acesso "${conta.id}"`);
  const session = new OrizonSession(conta);
  try {
    logEtapa(1, TOTAL_ETAPAS, `Login (${conta.id})`);
    await session.iniciar();
    const api = new OrizonApi(session.http, { prestadorId: session.prestadorId });
    logger.info(`Prestador ${session.prestadorId} | periodo ${dtInicial}..${dtFinal}`);

    logEtapa(2, TOTAL_ETAPAS, 'Listando lotes EXPORTADOS');
    const lotes = await api.listarLotesExportados(dtInicial, dtFinal);
    if (lotes.length === 0) {
      logger.warn(`Acesso ${conta.id}: nenhum lote exportado no periodo.`);
      return { guias: 0, lotes: 0 };
    }

    const periodo = `${dtInicial}_a_${dtFinal}`.replace(/\//g, '-');
    const pastaOp = (opNome: string) => pastaFaturamentoOperadora(conta, sanitizeForFilename(opNome), periodo);

    logEtapa(3, TOTAL_ETAPAS, `Baixando guias de ${lotes.length} lote(s) + XMLs (por operadora)`);
    const porOperadora = new Map<string, LinhaGuia[]>();
    let totalGuias = 0;
    let totalXml = 0;
    let lotesFalhos = 0;
    for (const lote of lotes) {
      const opNome = lote.Nm_Operadora || 'sem-operadora';
      const opDir = pastaOp(opNome);
      let guias;
      try {
        guias = await api.listarGuias(lote.Lote_Id);
      } catch (e) {
        lotesFalhos++;
        logger.error(`  Lote ${lote.Numero_Lote}: falhou (${e instanceof Error ? e.message : e}) — pulando.`);
        continue;
      }
      logger.info(`  Lote ${lote.Numero_Lote} (${opNome}): ${guias.length} guia(s)`);
      if (!porOperadora.has(opNome)) porOperadora.set(opNome, []);
      const bucket = porOperadora.get(opNome)!;
      for (const guia of guias) {
        bucket.push({ lote, guia });
        totalGuias++;
        if (salvarXmlGuia(opDir, lote, guia.Numero_Guia_Prestador, guia.Xml_Guia)) totalXml++;
      }
    }
    logger.info(
      `Acesso ${conta.id}: ${totalGuias} guias | ${totalXml} XMLs | ${porOperadora.size} operadora(s)` +
        (lotesFalhos ? ` | ${lotesFalhos} lote(s) pulado(s) por erro` : '')
    );

    logEtapa(4, TOTAL_ETAPAS, 'Gerando Excel por operadora');
    for (const [opNome, linhas] of porOperadora) {
      const opSafe = sanitizeForFilename(opNome);
      exportarGuiasXlsx(linhas, path.join(pastaOp(opNome), `guias_${opSafe}_${periodo}.xlsx`));
    }
    return { guias: totalGuias, lotes: lotes.length };
  } finally {
    await session.fechar();
  }
}

async function main(): Promise<void> {
  logHeader('Faturamento Orizon — Lotes exportados + Guias por periodo');
  const contas = loadContas();
  const { dtInicial, dtFinal } = getPeriodo();
  logger.info(`Periodo: ${dtInicial} a ${dtFinal} | ${contas.length} acesso(s)`);

  let totGuias = 0;
  let totLotes = 0;
  let falhas = 0;
  for (const conta of contas) {
    try {
      const r = await processarConta(conta, dtInicial, dtFinal);
      totGuias += r.guias;
      totLotes += r.lotes;
    } catch (e) {
      falhas++;
      logger.error(`Acesso ${conta.id} falhou: ${e instanceof Error ? e.message : e}`);
    }
  }
  logHeader(`Fim — ${totLotes} lotes, ${totGuias} guias | ${falhas} acesso(s) com falha`);
  if (falhas > 0 && totLotes === 0) process.exitCode = 1;
}

main().catch((error) => {
  logger.error(`Erro fatal: ${error instanceof Error ? error.stack : error}`);
  process.exitCode = 1;
});
