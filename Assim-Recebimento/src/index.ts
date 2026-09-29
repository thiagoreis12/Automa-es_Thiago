import 'dotenv/config';
import path from 'path';
import { logger, logHeader, logEtapa, logSuccess } from './utils/logger.js';
import { getCompanyArg, getPeriodoArgs } from './utils/cli.js';
import { selecionarPrestador, perguntarPeriodo } from './utils/menu.js';
import { sanitizeForFilename } from './utils/sanitize.js';
import { config, dirDemonstrativoConta } from './config/index.js';
import { loadCompanies, getConfiguredCompanies, getCompanyById, type Company } from './config/companies.js';
import { resolverPeriodos, resolverOverride, anoMesCorrente } from './config/periodos.js';
import { AssimClient } from './services/AssimClient.js';
import { XmlExtractor } from './services/XmlExtractor.js';
import { XlsxExporter } from './services/XlsxExporter.js';

const TOTAL_ETAPAS = 4;

async function empresasAlvo(): Promise<Company[]> {
  const arg = getCompanyArg();
  const todas = getConfiguredCompanies();

  // --company=<id> explicito
  if (arg && arg !== '--all') {
    const c = getCompanyById(arg);
    if (!c) throw new Error(`Empresa nao encontrada: ${arg}`);
    return [c];
  }

  // --all explicito -> todas
  if (arg === '--all' || process.argv.slice(2).includes('--all')) {
    return todas;
  }

  // sem argumento + terminal interativo -> menu de selecao
  if (process.stdin.isTTY) {
    const escolha = await selecionarPrestador(todas);
    if (escolha === null) {
      logger.info('Selecao cancelada.');
      return [];
    }
    if (escolha === '--all') return todas;
    const c = getCompanyById(escolha);
    return c ? [c] : [];
  }

  // nao-interativo sem argumento -> todas
  return todas;
}

async function processarEmpresa(company: Company, periodos: string[]): Promise<void> {
  logHeader(`ASSIM — ${company.name}`);

  const nomeEmpresa = sanitizeForFilename(company.name);
  // Subpasta por empresa (regra do projeto): downloads/{name}/ — isola XMLs+XLSX.
  const downloadsDir = dirDemonstrativoConta(company.name);

  const client = new AssimClient(company);

  logEtapa(1, TOTAL_ETAPAS, `Login — ${company.name}`);
  await client.login();

  logEtapa(2, TOTAL_ETAPAS, `Buscando demonstrativos de analise (${periodos.length} mes(es))`);
  let totalBaixados = 0;
  for (const anoMes of periodos) {
    const linhas = await client.listarMes(anoMes);
    for (const linha of linhas) {
      const xmlPath = await client.baixarDemonstrativo(linha.protocolo, downloadsDir);
      if (xmlPath) totalBaixados++;
    }
  }
  logger.info(`Total de XMLs baixados: ${totalBaixados}`);

  if (totalBaixados === 0) {
    logger.warn(`Nenhum demonstrativo baixado para ${company.name} no periodo — pulando Excel.`);
    return;
  }

  logEtapa(3, TOTAL_ETAPAS, `Extraindo dados dos XMLs`);
  const extractor = new XmlExtractor();
  const dados = await extractor.extractFromDirectory(downloadsDir);

  logEtapa(4, TOTAL_ETAPAS, `Gerando Excel`);
  if (dados.length === 0) {
    logger.warn('Nenhum procedimento extraido dos XMLs.');
    return;
  }
  const exporter = new XlsxExporter();
  const filename = `analise_conta_${nomeEmpresa}.xlsx`; // deterministico (regra do projeto)
  const xlsxPath = exporter.exportToXlsx(
    dados,
    undefined, // dataPagamentoMap: Assim nao expoe pagamento p/ o credenciado (ver docs)
    { nome: company.name, cnpj: company.cnpj },
    filename,
    downloadsDir
  );
  logSuccess(`Excel gerado: ${xlsxPath} (${dados.length} procedimentos)`);
}

async function main(): Promise<void> {
  logHeader('Recebimento ASSIM — Demonstrativo de Analise de Conta');
  loadCompanies();

  const empresas = await empresasAlvo();
  if (empresas.length === 0) {
    logger.warn('Nenhuma empresa selecionada.');
    return;
  }

  // Periodos: CLI (--periodo/--inicio/--fim) > .env > (interativo) pergunta > mes atual.
  let { meses: periodos, fonte } = resolverPeriodos(getPeriodoArgs());
  if (fonte === 'nenhum') {
    if (process.stdin.isTTY) {
      const ov = await perguntarPeriodo();
      periodos = ov ? resolverOverride(ov) : [anoMesCorrente()];
    } else {
      periodos = [anoMesCorrente()];
    }
  }
  if (periodos.length === 0) periodos = [anoMesCorrente()];
  logger.info(`Periodos (anoMes): ${periodos.join(', ')} (fonte: ${fonte})`);

  let ok = 0;
  let falhas = 0;
  for (const company of empresas) {
    try {
      await processarEmpresa(company, periodos);
      ok++;
    } catch (error) {
      falhas++;
      logger.error(`Falha em ${company.name}: ${error instanceof Error ? error.message : error}`);
    }
  }

  logHeader(`Fim — ${ok} sucesso(s), ${falhas} falha(s)`);
  if (falhas > 0 && ok === 0) process.exitCode = 1;
}

main().catch((error) => {
  logger.error(`Erro fatal: ${error instanceof Error ? error.stack : error}`);
  process.exitCode = 1;
});
