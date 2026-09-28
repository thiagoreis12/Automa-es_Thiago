import 'dotenv/config';
import path from 'path';
import { logger, logHeader, logEtapa } from './utils/logger.js';
import { getCompanyArg, getPeriodoArgs } from './utils/cli.js';
import { selecionarPrestador } from './utils/menu.js';
import { sanitizeForFilename } from './utils/sanitize.js';
import { config, dirDemonstrativoPagamento } from './config/index.js';
import { loadAcessos, getAcessoById, type Acesso } from './config/companies.js';
import { getPeriodo, getMonthlyRanges } from './config/periodos.js';
import { LeveClient } from './services/LeveClient.js';
import { baixarPagamentos, escreverRelatorioFalhas, type Falha } from './services/downloads.js';

const CONVENIO_NOME = 'Leve Saúde';

async function acessosAlvo(acessos: Acesso[]): Promise<Acesso[]> {
  const arg = getCompanyArg();
  if (arg === '--all') return acessos;
  if (arg) {
    const a = getAcessoById(acessos, arg);
    if (!a) throw new Error(`Acesso nao encontrado: ${arg}`);
    return [a];
  }
  if (process.stdin.isTTY) {
    const escolha = await selecionarPrestador(acessos);
    if (escolha === null) return [];
    if (escolha === '--all') return acessos;
    const a = getAcessoById(acessos, escolha);
    return a ? [a] : [];
  }
  return acessos;
}

async function processarAcesso(acesso: Acesso, dtInicial: string, dtFinal: string, falhas: Falha[]): Promise<void> {
  logHeader(`Leve Saude — ${acesso.name} (${acesso.id})`);
  const client = new LeveClient(acesso);

  logEtapa(1, 3, 'Login');
  await client.login();

  // downloads/{clinica}/{convenio}/ — pasta fixa por clinica+convenio (sem pasta de
  // periodo): rodar de novo so acrescenta mais arquivos na mesma pasta, sem duplicar
  // estrutura por data (pedido do usuario, pra manter tudo junto e facil de copiar).
  // So ha 1 operadora (Leve Saude), entao nao ha split por congenere — alem de o filtro
  // por congenere do portal retornar vazio (confirmado ao vivo). Listamos "Todas" (congenere='').
  const nomeEmpresa = sanitizeForFilename(acesso.name);
  const baseDir = dirDemonstrativoPagamento(acesso.name);

  logEtapa(2, 3, 'Listando pagamentos');
  // O portal so retorna ~10 linhas por consulta: varre mes a mes e deduplica
  // por idPagamento (evita perder pagamentos fora da 1a pagina de um pedido amplo).
  const vistos = new Set<string>();
  const pagamentos: Awaited<ReturnType<typeof client.listarPagamentos>> = [];
  for (const mesRange of getMonthlyRanges(dtInicial, dtFinal)) {
    const doMes = await client.listarPagamentos('', mesRange.dtInicial, mesRange.dtFinal);
    for (const p of doMes) {
      if (vistos.has(p.idPagamento)) continue;
      vistos.add(p.idPagamento);
      pagamentos.push(p);
    }
  }
  logger.info(`${pagamentos.length} pagamento(s) no periodo`);

  // Blindagem POR PAGAMENTO (ver services/downloads.ts): uma falha so pula aquele
  // download e vira uma linha no relatorio — nao derruba o resto do acesso.
  const t = await baixarPagamentos(client, pagamentos.map((p) => p.idPagamento), baseDir, acesso.name, falhas);
  // Sem Excel: as colunas da tabela do portal ficam numa linha separada da do ppre e nao
  // sao confiaveis (pedido do usuario). Os XML TISS (pagamento+analise) sao a entrega.

  logEtapa(3, 3, 'Fim do acesso');
  logger.info(`${acesso.id}: ${t.pagamento} XML pagamento | ${t.analise} XML analise`);
}

async function main(): Promise<void> {
  logHeader('Recebimento Leve Saude — Demonstrativos de Pagamento + Analise');
  const acessos = loadAcessos();
  const alvo = await acessosAlvo(acessos);
  if (alvo.length === 0) { logger.warn('Nenhum acesso selecionado.'); return; }

  const { dtInicial, dtFinal } = getPeriodo(getPeriodoArgs());
  logger.info(`Periodo: ${dtInicial} a ${dtFinal} | ${alvo.length} acesso(s)`);

  let ok = 0, acessosComFalha = 0;
  const falhas: Falha[] = []; // downloads (por ppre) que nao baixaram
  for (const a of alvo) {
    try { await processarAcesso(a, dtInicial, dtFinal, falhas); ok++; }
    catch (e) {
      acessosComFalha++;
      logger.error(`Falha no acesso ${a.id}: ${e instanceof Error ? e.message : e}`);
      falhas.push({ acesso: a.name, ppre: '(acesso inteiro)', tipo: 'pagamento', motivo: `acesso falhou: ${e instanceof Error ? e.message : e}` });
    }
  }

  // Relatorio das falhas por ppre (p/ conferir manualmente no portal). Fica solto na
  // raiz de downloads/ (nao pertence a uma clinica so) e reflete a ultima execucao.
  if (falhas.length > 0) {
    const file = escreverRelatorioFalhas(falhas, config.paths.downloads);
    logger.warn(`${falhas.length} download(s) NAO baixados — relatorio (por ppre): ${file}`);
    for (const f of falhas) logger.warn(`  falta: ${f.acesso} | ppre ${f.ppre} | ${f.tipo}`);
  } else {
    logger.info('Nenhuma falha de download.');
  }

  logHeader(`Fim — ${ok} acesso(s) ok, ${acessosComFalha} acesso(s) com erro, ${falhas.length} download(s) faltando`);
  if (acessosComFalha > 0 && ok === 0) process.exitCode = 1;
}

main().catch((e) => { logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`); process.exitCode = 1; });
