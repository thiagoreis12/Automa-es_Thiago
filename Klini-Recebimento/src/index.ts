import 'dotenv/config';
import path from 'path';
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'fs';
import { logger, logHeader, logEtapa } from './utils/logger.js';
import { getCompanyArg, getCompetenciaArgs, getFlags } from './utils/cli.js';
import { selecionarPrestador } from './utils/menu.js';
import { sanitizeForFilename } from './utils/sanitize.js';
import { config } from './config/index.js';
import { loadAcessos, getAcessoById, type Acesso } from './config/companies.js';
import { getCompetencia, slugCompetencia, type Competencia } from './config/periodos.js';
import { KliniSession } from './browser/KliniSession.js';
import { KliniClient } from './services/KliniClient.js';
import { HttpClient } from './services/HttpClient.js';
import { parsePagamento, parsePdfAnalise } from './services/HtmlParser.js';
import { escreverRelatorioFalhas, type Falha } from './services/downloads.js';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Competencia 'DD/MM/AAAA' (coluna do pagamento) dentro do periodo [mesIni..mesFim]? */
function dentroCompetencia(comp: string, c: Competencia): boolean {
  const m = comp.match(/(\d{2})\/(\d{4})/); // MM/AAAA de 'DD/MM/AAAA'
  if (!m) return true;
  const v = +`${m[2]}${m[1]}`;
  const ini = +`${c.mesIni.split('/')[1]}${c.mesIni.split('/')[0]}`;
  const fim = +`${c.mesFim.split('/')[1]}${c.mesFim.split('/')[0]}`;
  return v >= ini && v <= fim;
}

async function acessosAlvo(acessos: Acesso[]): Promise<Acesso[]> {
  const arg = getCompanyArg();
  if (arg === '--all') return acessos;
  if (arg) { const a = getAcessoById(acessos, arg); if (!a) throw new Error(`Acesso nao encontrado: ${arg}`); return [a]; }
  if (process.stdin.isTTY) { const e = await selecionarPrestador(acessos); if (e === null) return []; if (e === '--all') return acessos; const a = getAcessoById(acessos, e); return a ? [a] : []; }
  return acessos;
}

/** Baixa os PDFs de `itens` ({nome,url}) em PARALELO (lotes de `conc`). Retorna os nomes que falharam. */
async function baixarPdfsParalelo(
  client: KliniClient, itens: { nome: string; url: string }[], dir: string, sub: string, conc = 6
): Promise<string[]> {
  const d = path.join(dir, sub);
  if (itens.length && !existsSync(d)) mkdirSync(d, { recursive: true });
  const falharam: string[] = [];
  for (let i = 0; i < itens.length; i += conc) {
    const lote = itens.slice(i, i + conc);
    const res = await Promise.all(lote.map(async (it) => {
      try { const pdf = await client.baixarPdf(it.url); if (pdf) { writeFileSync(path.join(d, `${it.nome}.pdf`), pdf); return null; } } catch { /* cai como falha */ }
      return it.nome;
    }));
    for (const f of res) if (f) falharam.push(f);
  }
  return falharam;
}

/**
 * Baixa os PDFs de uma tela (pagamento/analise) com 3 fases, com a tela AINDA ATIVA:
 *  1) gera as URLs (usa `urlsBatch` se veio; senao `gerarUrl` item a item);
 *  2) baixa em PARALELO (rapido);
 *  3) RE-TENTA cada falha (sem-url OU download-falhou) UMA vez, INDIVIDUAL/sequencial, RE-GERANDO o
 *     token (fresco) — e o que evita o `fetch failed` do paralelo. So o que falhar nas 2 vira falha.
 */
async function baixarTelaComRetry(
  client: KliniClient, nomes: string[], dir: string, sub: string,
  gerarUrl: (nome: string) => Promise<string | null>, ultimoErro: () => string,
  urlsBatch?: Map<string, string>
): Promise<{ ok: number; falhas: { nome: string; motivo: string }[] }> {
  const itens: { nome: string; url: string }[] = [];
  const semUrl: string[] = [];
  for (const nome of nomes) {
    const url = urlsBatch?.get(nome) ?? (await gerarUrl(nome));
    if (url) itens.push({ nome, url }); else semUrl.push(nome);
  }
  const falharamDl = await baixarPdfsParalelo(client, itens, dir, sub);

  // Fase 3: retry individual (sem-url + falha de download), re-gerando o token.
  const d = path.join(dir, sub);
  const falhas: { nome: string; motivo: string }[] = [];
  for (const nome of [...semUrl, ...falharamDl]) {
    const url = await gerarUrl(nome);
    const pdf = url ? await client.baixarPdf(url) : null;
    if (pdf) { if (!existsSync(d)) mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, `${nome}.pdf`), pdf); }
    else falhas.push({ nome, motivo: url ? 'download nao e PDF (2 tentativas)' : `sem token (${ultimoErro()})` });
  }
  return { ok: nomes.length - falhas.length, falhas };
}

async function processarPrestador(
  acesso: Acesso, sess: KliniSession, pr: { id: string; nome: string },
  c: Competencia, flags: { status: string }, falhas: Falha[]
): Promise<void> {
  const cookies = await sess.selecionar(pr.id);
  const nome = (await sess.nomePrestadorAtual()) || pr.nome; // nome real do cabecalho (parse da selecao e falho)
  const dir = path.join(config.paths.downloads, slugCompetencia(c), sanitizeForFilename(nome));
  const client = new KliniClient(acesso, new HttpClient());
  client.semear(cookies);
  const falha = (tipo: 'pagamento' | 'analise' | 'pdf', motivo: string) =>
    falhas.push({ acesso: acesso.name, prestador: nome, tipo, motivo });

  // PAGAMENTO (PDF por lote) — PRIMEIRO, pois usa o menu do app (a analise faz goto e destroi o menu).
  try {
    const pagHtml = await sess.rasparPagamento(c);
    if (pagHtml === '') { falha('pagamento', 'tela de pagamento nao carregou (menu/navegacao)'); }
    else {
      const lotes = parsePagamento(pagHtml).filter((l) => dentroCompetencia(l.competencia, c)).map((l) => l.lote);
      const r = await baixarTelaComRetry(client, lotes, dir, 'pagamento', (n) => sess.gerarUrlPdfLote(n), () => sess.ultimoErroPdf());
      for (const f of r.falhas) falha('pdf', `pagamento lote ${f.nome}: ${f.motivo}`);
      logger.info(`  ${nome}: ${r.ok}/${lotes.length} PDF de pagamento`);
    }
  } catch (e) { falha('pagamento', msg(e)); }

  // ANALISE (PDF por guia) — via goto na .action (destroi o menu, por isso vem depois).
  try {
    const anHtml = await sess.abrirAnalise(c);
    if (anHtml === '') { falha('analise', 'tela de analise nao carregou (goto/consultar)'); }
    else {
      const protocolos = parsePdfAnalise(anHtml).map((r) => r.protocolo);
      const urlsBatch = await sess.gerarUrlsPdfAnaliseBatch(protocolos); // fase rapida em lote no browser
      const r = await baixarTelaComRetry(client, protocolos, dir, 'analise', (n) => sess.gerarUrlPdfAnalise(n), () => sess.ultimoErroPdf(), urlsBatch);
      for (const f of r.falhas) falha('pdf', `analise guia ${f.nome}: ${f.motivo}`);
      logger.info(`  ${nome}: ${r.ok}/${protocolos.length} PDF de analise`);
    }
  } catch (e) { falha('analise', msg(e)); }
}

async function processarAcesso(acesso: Acesso, c: Competencia, flags: { pdf: boolean; status: string }, falhas: Falha[]): Promise<void> {
  logHeader(`Klini — ${acesso.name} (${acesso.id})`);
  logEtapa(1, 2, 'Login (browser) + prestadores');
  const disc = new KliniSession(acesso);
  let prestadores;
  try { prestadores = await disc.login(); }
  catch (e) { await disc.fechar(); throw e; }
  logger.info(`${prestadores.length} prestador(es): ${prestadores.map((p) => p.nome).join(' | ')}`);

  logEtapa(2, 2, 'Por prestador: analise (HTTP) + pagamento (menu)');
  // Cada prestador precisa do app "limpo" (a navegacao de pagamento suja o estado); por isso o
  // 1o reusa a sessao do login e os demais re-logam. 1 pasta por prestador.
  for (let i = 0; i < prestadores.length; i++) {
    const pr = prestadores[i];
    const sess = i === 0 ? disc : new KliniSession(acesso);
    try {
      if (i > 0) await sess.login();
      await processarPrestador(acesso, sess, pr, c, flags, falhas);
    } catch (e) {
      falhas.push({ acesso: acesso.name, prestador: pr.nome, tipo: 'analise', motivo: `prestador: ${msg(e)}` });
    } finally {
      await sess.fechar();
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Modo --retry-falhas: rele o relatorio-falhas.csv da competencia e rebaixa SO os itens (guia/lote)
// que falharam, um a um (token fresco). Reescreve o relatorio com o que sobrou.
// ---------------------------------------------------------------------------------------------
interface FalhaItem { acesso: string; prestador: string; sub: 'pagamento' | 'analise'; item: string; }

function parseFalhasCsv(csv: string): { itens: FalhaItem[]; mantidas: Falha[] } {
  const linhas = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const itens: FalhaItem[] = []; const mantidas: Falha[] = [];
  for (const l of linhas.slice(1)) { // pula cabecalho acesso;prestador;tipo;motivo
    const partes = l.split(';');
    const [acesso, prestador, tipo] = partes;
    const motivo = partes.slice(3).join(';');
    const m = motivo.match(/(pagamento|analise)\s+(?:lote|guia)\s+(\d+)/i);
    if (tipo === 'pdf' && m) itens.push({ acesso, prestador, sub: m[1].toLowerCase() as 'pagamento' | 'analise', item: m[2] });
    else mantidas.push({ acesso, prestador, tipo: (tipo as Falha['tipo']) || 'analise', motivo }); // nao-item: preserva
  }
  return { itens, mantidas };
}

async function baixarItem(client: KliniClient, dir: string, sub: string, item: string, url: string | null): Promise<boolean> {
  const pdf = url ? await client.baixarPdf(url) : null;
  if (!pdf) return false;
  const d = path.join(dir, sub);
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, `${item}.pdf`), pdf);
  return true;
}

async function retryFalhasMode(alvo: Acesso[], c: Competencia): Promise<void> {
  const dirComp = path.join(config.paths.downloads, slugCompetencia(c));
  const file = path.join(dirComp, 'relatorio-falhas.csv');
  if (!existsSync(file)) { logger.warn(`Sem relatorio-falhas.csv em ${dirComp} — nada p/ re-tentar.`); return; }
  const { itens, mantidas } = parseFalhasCsv(readFileSync(file, 'latin1'));
  const alvoNomes = new Set(alvo.map((a) => a.name));
  const doAlvo = itens.filter((i) => alvoNomes.has(i.acesso));
  if (doAlvo.length === 0) { logger.info('Nenhuma falha de item (pdf) p/ re-tentar no(s) acesso(s) alvo.'); return; }
  logHeader(`Retry de falhas — ${doAlvo.length} item(ns) em ${slugCompetencia(c)}`);

  const key = (it: FalhaItem) => `${it.acesso}|${it.prestador}|${it.sub}|${it.item}`;
  const itemFalha = (it: FalhaItem, motivo: string): Falha =>
    ({ acesso: it.acesso, prestador: it.prestador, tipo: 'pdf', motivo: `${it.sub} ${it.sub === 'pagamento' ? 'lote' : 'guia'} ${it.item}: ${motivo}` });
  const recuperado = new Set<string>();

  for (const acesso of alvo) {
    const seus = doAlvo.filter((i) => i.acesso === acesso.name);
    if (seus.length === 0) continue;
    const nomesComFalha = new Set(seus.map((i) => i.prestador));
    const disc = new KliniSession(acesso);
    let prestadores;
    try { prestadores = await disc.login(); }
    catch (e) { await disc.fechar(); logger.error(`retry login ${acesso.id}: ${msg(e)}`); continue; }
    for (let i = 0; i < prestadores.length; i++) {
      const sess = i === 0 ? disc : new KliniSession(acesso);
      try {
        if (i > 0) await sess.login();
        const cookies = await sess.selecionar(prestadores[i].id);
        const nome = (await sess.nomePrestadorAtual()) || prestadores[i].nome;
        if (!nomesComFalha.has(nome)) continue;
        const client = new KliniClient(acesso, new HttpClient()); client.semear(cookies);
        const dir = path.join(dirComp, sanitizeForFilename(nome));
        const lotes = seus.filter((x) => x.prestador === nome && x.sub === 'pagamento');
        const guias = seus.filter((x) => x.prestador === nome && x.sub === 'analise');
        if (lotes.length) {
          await sess.rasparPagamento(c);
          for (const it of lotes) {
            const okd = await baixarItem(client, dir, 'pagamento', it.item, await sess.gerarUrlPdfLote(it.item));
            if (okd) recuperado.add(key(it));
            logger.info(`  ${nome}: pagamento lote ${it.item} ${okd ? 'OK' : 'ainda falhou'}`);
          }
        }
        if (guias.length) {
          await sess.abrirAnalise(c);
          for (const it of guias) {
            const okd = await baixarItem(client, dir, 'analise', it.item, await sess.gerarUrlPdfAnalise(it.item));
            if (okd) recuperado.add(key(it));
            logger.info(`  ${nome}: analise guia ${it.item} ${okd ? 'OK' : 'ainda falhou'}`);
          }
        }
      } catch (e) { logger.error(`  retry prestador falhou: ${msg(e)}`); }
      finally { await sess.fechar(); }
      if (seus.every((it) => recuperado.has(key(it)))) break; // ja recuperou tudo desse acesso
    }
  }

  const restantes = doAlvo.filter((it) => !recuperado.has(key(it))).map((it) => itemFalha(it, 'ainda falhando apos retry'));
  const naoAlvo = itens.filter((i) => !alvoNomes.has(i.acesso)).map((it) => itemFalha(it, 'fora do alvo (nao re-tentado)'));
  const novo = [...mantidas, ...naoAlvo, ...restantes];
  if (novo.length > 0) escreverRelatorioFalhas(novo, dirComp);
  else { try { const { unlinkSync } = await import('fs'); unlinkSync(file); } catch { /* */ } }
  logHeader(`Retry — ${recuperado.size} recuperado(s), ${restantes.length} ainda falhando`);
}

async function main(): Promise<void> {
  const acessos = loadAcessos();
  const alvo = await acessosAlvo(acessos);
  if (alvo.length === 0) { logger.warn('Nenhum acesso selecionado.'); return; }
  const c = getCompetencia(getCompetenciaArgs());
  const flags = getFlags();
  if (flags.retryFalhas) { await retryFalhasMode(alvo, c); return; }
  logHeader('Recebimento Klini — PDFs de Analise + Pagamento');
  logger.info(`Competencia: ${c.mesIni}..${c.mesFim} (dt ${c.deData}..${c.ateData}) | ${alvo.length} acesso(s)`);
  let ok = 0, comFalha = 0; const falhas: Falha[] = [];
  for (const a of alvo) {
    try { await processarAcesso(a, c, flags, falhas); ok++; }
    catch (e) { comFalha++; logger.error(`Falha no acesso ${a.id}: ${e instanceof Error ? e.message : e}`); falhas.push({ acesso: a.name, prestador: '(login)', tipo: 'analise', motivo: e instanceof Error ? e.message : String(e) }); }
  }
  if (falhas.length > 0) { const f = escreverRelatorioFalhas(falhas, path.join(config.paths.downloads, slugCompetencia(c))); logger.warn(`${falhas.length} falha(s) — relatorio: ${f}`); }
  else logger.info('Nenhuma falha.');
  logHeader(`Fim — ${ok} acesso(s) ok, ${comFalha} com erro, ${falhas.length} falha(s)`);
  if (comFalha > 0 && ok === 0) process.exitCode = 1;
}
main().catch((e) => { logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`); process.exitCode = 1; });
