import 'dotenv/config';
import path from 'path';
import { writeFileSync, existsSync, mkdirSync, readFileSync, renameSync } from 'fs';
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
import { parseAnalise, parsePagamento, parsePdfAnalise } from './services/HtmlParser.js';
import { escreverRelatorioFalhas, escreverResumoPrestador, extrairXmlAnalise, extrairXmlPagamento, SEM_LOTE, type Falha } from './services/downloads.js';
import { RelatorioXlsxService } from './services/RelatorioXlsxService.js';
import { publicarNaClinica } from './services/publicar.js';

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

/**
 * Nome do arquivo a partir da CHAVE do item. A chave e o que gera o token e o que aparece no
 * relatorio-falhas.csv (lote no pagamento, protocolo na analise) — o nome do arquivo pode ser
 * mais rico. Default: o proprio valor da chave.
 */
type NomeArquivo = (chave: string) => string;
const nomeIgualChave: NomeArquivo = (k) => k;

/**
 * Nome dos PDFs de ANALISE: `<lote>-<protocolo>`. O lote nao vem das chamadas
 * montarRelatorioAnaliseConta (so tem o protocolo) — sai da coluna "Lote" da MESMA tabela, casada
 * pelo protocolo. Guia liberada que ainda nao foi amarrada a um lote tem a coluna vazia (visto ao
 * vivo: protocolo 212016 em 07/2026); essa vira `sem-lote-<protocolo>` em vez de `-<protocolo>`.
 */
function loteDaTela(anHtml: string): (proto: string) => string {
  const loteDe = new Map<string, string>();
  for (const l of parseAnalise(anHtml)) {
    if (l.lote.trim()) loteDe.set(l.protocolo, sanitizeForFilename(l.lote.trim()));
  }
  return (proto) => loteDe.get(proto) ?? '';
}

function nomeArquivoAnalise(anHtml: string): NomeArquivo {
  const lote = loteDaTela(anHtml);
  return (proto) => `${lote(proto) || SEM_LOTE}-${proto}`;
}

/** Baixa os PDFs de `itens` ({nome,url}) em PARALELO (lotes de `conc`). Retorna as CHAVES que falharam. */
async function baixarPdfsParalelo(
  client: KliniClient, itens: { nome: string; url: string }[], dir: string, sub: string, conc = 6,
  nomeArq: NomeArquivo = nomeIgualChave
): Promise<string[]> {
  const d = path.join(dir, sub);
  if (itens.length && !existsSync(d)) mkdirSync(d, { recursive: true });
  const falharam: string[] = [];
  for (let i = 0; i < itens.length; i += conc) {
    const lote = itens.slice(i, i + conc);
    const res = await Promise.all(lote.map(async (it) => {
      try { const pdf = await client.baixarPdf(it.url); if (pdf) { writeFileSync(path.join(d, `${nomeArq(it.nome)}.pdf`), pdf); return null; } } catch { /* cai como falha */ }
      return it.nome;
    }));
    for (const f of res) if (f) falharam.push(f);
  }
  return falharam;
}

/**
 * Baixa os PDFs de uma tela (pagamento/analise) com 3 fases, com a tela AINDA ATIVA:
 *  1) gera as URLs (usa `urlsBatch` se veio; senao `gerarUrl` item a item);
 *  2) baixa com concorrencia `conc` (ver a ressalva do PAGAMENTO abaixo);
 *  3) RE-TENTA cada falha (sem-url OU download-falhou) UMA vez, INDIVIDUAL/sequencial, RE-GERANDO o
 *     token (fresco) — e o que evita o `fetch failed` do paralelo. So o que falhar nas 2 vira falha.
 *
 * `conc` = 1 NOS DOIS. Nem pls_imprimirDemonstrativoPagamento.action nem
 * pls_imprimirAnaliseContaMedica.action sao reentrantes: cada uma monta o relatorio em estado de
 * SESSAO, e GETs concorrentes no mesmo JSESSIONID recebem todos o relatorio que ganhou a corrida —
 * com 200 e %PDF valido. Falha SILENCIOSA: nome certo, conteudo de outro lote/protocolo, e nada
 * cai no relatorio-falhas.csv. O portal ainda derruba parte dos GETs concorrentes (fetch failed).
 *
 * Medido ao vivo (prontobaby 07/2026):
 *   pagamento — lote 25723 sozinho = 160.071 bytes; junto com o 26243 vinha 471.685, identico ao
 *     26243 a menos de 82 bytes de carimbo.
 *   analise — 6 protocolos, conferindo o protocolo IMPRESSO dentro do PDF:
 *     token individual + download sequencial ..... 6/6 certos
 *     token em lote     + download sequencial ..... 6/6 certos
 *     token em lote     + download PARALELO ....... 3/6 TROCADOS
 * O token nunca foi o problema (o `relat` carrega nrSeqLote/nrSeqProtocolo corretos nos tres
 * modos) — quebra no GET concorrente. Por isso a geracao de token em LOTE continua (e a parte
 * cara, roda no browser) e so o download virou serial.
 */
async function baixarTelaComRetry(
  client: KliniClient, nomes: string[], dir: string, sub: string,
  gerarUrl: (nome: string) => Promise<string | null>, ultimoErro: () => string,
  urlsBatch?: Map<string, string>, conc = 6, nomeArq: NomeArquivo = nomeIgualChave
): Promise<{ ok: number; falhas: { nome: string; motivo: string }[] }> {
  const itens: { nome: string; url: string }[] = [];
  const semUrl: string[] = [];
  for (const nome of nomes) {
    const url = urlsBatch?.get(nome) ?? (await gerarUrl(nome));
    if (url) itens.push({ nome, url }); else semUrl.push(nome);
  }
  const falharamDl = await baixarPdfsParalelo(client, itens, dir, sub, conc, nomeArq);

  // Fase 3: retry individual (sem-url + falha de download), re-gerando o token.
  const d = path.join(dir, sub);
  const falhas: { nome: string; motivo: string }[] = [];
  for (const nome of [...semUrl, ...falharamDl]) {
    const url = await gerarUrl(nome);
    const pdf = url ? await client.baixarPdf(url) : null;
    if (pdf) { if (!existsSync(d)) mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, `${nomeArq(nome)}.pdf`), pdf); }
    else falhas.push({ nome, motivo: url ? 'download nao e PDF (2 tentativas)' : `sem token (${ultimoErro()})` });
  }
  return { ok: nomes.length - falhas.length, falhas };
}

/**
 * Lote de RECURSO DE GLOSA? A coluna "Periodo" do Demonstrativo de pagamento traz a natureza do
 * lote ("Recurso de Glosas" contra o nome do prestador), e e a unica fonte direta disso — o numero
 * do lote nao diz nada. Classificar por aqui, e nao pelo XML vazio, porque sao coisas diferentes:
 * "e recurso de glosa" e um fato do lote; "o XML veio vazio" e uma consequencia que hoje coincide,
 * mas que tambem pode acontecer por falha do portal num lote comum.
 */
function ehRecursoGlosa(periodo: string): boolean {
  return /recurso\s*de\s*glosa/i.test(periodo || '');
}

/**
 * Move para `pagamento-so-pdf/` o PDF de lote COMUM que nao produziu XML — a pasta separada e o
 * aviso de que ali o PDF nao e complemento do XML, e a unica fonte do dado.
 *
 * Recurso de glosa NAO cai aqui: ele ja nasce em `recurso-glosa/` por classificacao (ver
 * ehRecursoGlosa), e o `existsSync` abaixo simplesmente nao o encontra em `pagamento/`. Esta
 * funcao existe para o caso que sobra: lote comum cujo XML falhou.
 */
function separarPdfSemXml(dir: string, lotes: string[], prestador: string): void {
  const origem = path.join(dir, 'pagamento');
  const destino = path.join(dir, 'pagamento-so-pdf');
  const movidos: string[] = [];
  for (const lote of lotes) {
    const de = path.join(origem, `${lote}.pdf`);
    if (!existsSync(de)) continue;
    if (!existsSync(destino)) mkdirSync(destino, { recursive: true });
    renameSync(de, path.join(destino, `${lote}.pdf`));
    movidos.push(lote);
  }
  if (movidos.length) logger.warn(`  ${prestador}: ${movidos.length} lote(s) SEM XML -> pagamento-so-pdf/: ${movidos.join(', ')}`);
}

async function processarPrestador(
  acesso: Acesso, sess: KliniSession, pr: { id: string; nome: string },
  c: Competencia, flags: { pdfAnalise: boolean; status: string }, falhas: Falha[]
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
      const linhasPag = parsePagamento(pagHtml).filter((l) => dentroCompetencia(l.competencia, c));
      const lotesGlosa = linhasPag.filter((l) => ehRecursoGlosa(l.periodo)).map((l) => l.lote);
      const lotesComuns = linhasPag.filter((l) => !ehRecursoGlosa(l.periodo)).map((l) => l.lote);
      const lotes = [...lotesComuns, ...lotesGlosa];

      // conc=1 OBRIGATORIO aqui: a action de pagamento nao e reentrante (ver baixarTelaComRetry).
      // Duas passadas so p/ separar a pasta; a concorrencia continua 1 e o token e o mesmo.
      for (const [sub, doGrupo] of [['pagamento', lotesComuns], ['recurso-glosa', lotesGlosa]] as [string, string[]][]) {
        if (doGrupo.length === 0) continue;
        const r = await baixarTelaComRetry(client, doGrupo, dir, sub, (n) => sess.gerarUrlPdfLote(n), () => sess.ultimoErroPdf(), undefined, 1);
        for (const f of r.falhas) falha('pdf', `${sub} lote ${f.nome}: ${f.motivo}`);
        logger.info(`  ${nome}: ${r.ok}/${doGrupo.length} PDF de ${sub === 'recurso-glosa' ? 'recurso de glosa' : 'pagamento'}`);
      }

      // XML do pagamento, por lote. O goto da tela de XML derruba o menu do app, entao so agora.
      const semXml: string[] = [];
      const xmlPagPorArquivo = new Map<string, string>(); // nome gravado -> demonstrativo dono (ver DonoDoArquivo)
      for (const lote of lotes) {
        try {
          const refs = await sess.abrirXmlPagamento(lote);
          if (refs.length === 0) {
            semXml.push(lote);
            // recurso de glosa nao tem XML — a tela nao listar protocolo e a 2a forma disso se
            // manifestar (a 1a e listar e devolver envelope vazio). So e falha em lote COMUM.
            if (lotesGlosa.includes(lote)) logger.info(`  ${nome}: lote ${lote} (recurso de glosa) sem XML, como esperado — so o PDF`);
            else falha('pagamento', `XML lote ${lote}: a tela nao listou protocolo`);
            continue;
          }
          let gravados = 0, vazios = 0; const divergentes: string[] = [];
          for (const ref of refs) {
            const tk = await sess.exportarXmlPagamento(lote, ref);
            const zip = tk ? await client.baixarZip(`/DownloadArquivo?file=${encodeURIComponent(tk)}`) : null;
            if (!zip) { falha('pdf', `XML pagamento ${lote}/${ref.protocolo}: ${sess.ultimoErroPdf()}`); continue; }
            const x = extrairXmlPagamento(zip, path.join(dir, 'pagamento-xml'), ref.protocolo,
              { demonstrativo: lote, porArquivo: xmlPagPorArquivo });
            for (const col of x.colisoes) falha('pagamento', `XML pagamento: ${col}`);
            gravados += x.gravados; vazios += x.vazios.length; divergentes.push(...x.divergentes);
          }
          for (const d of divergentes) falha('pagamento', `XML pagamento ${lote} descartado (protocolo nao confere): ${d}`);
          if (gravados === 0) {
            // lote inteiro sem XML util (o caso do recurso de glosa): o PDF e a UNICA fonte
            semXml.push(lote);
            logger.warn(`  ${nome}: lote ${lote} — ${vazios} XML vazio(s), nenhum com dado; so o PDF tem o conteudo`);
          } else {
            logger.info(`  ${nome}: ${gravados}/${refs.length} XML de pagamento (lote ${lote})${vazios ? `, ${vazios} vazio(s)` : ''}`);
          }
        } catch (e) { semXml.push(lote); falha('pagamento', `XML lote ${lote}: ${msg(e)}`); }
      }
      if (semXml.length) separarPdfSemXml(dir, semXml, nome);
    }
  } catch (e) { falha('pagamento', msg(e)); }

  // ANALISE — via goto na .action (destroi o menu, por isso vem depois).
  // XML (padrao): 1 request para o acervo inteiro. PDF: so com --pdf-analise, e OBRIGATORIAMENTE
  // em serie — os dois saem com o mesmo nome <lote>-<protocolo>, em pastas separadas.
  try {
    const anHtml = await sess.abrirAnalise(c);
    if (anHtml === '') { falha('analise', 'tela de analise nao carregou (goto/consultar)'); }
    else {
      const refs = parsePdfAnalise(anHtml);
      const protocolos = refs.map((r) => r.protocolo);
      const nomeArq = nomeArquivoAnalise(anHtml);

      // mes sem movimento NAO e falha: sem guia na tela nao ha o que exportar. Poluir o
      // relatorio-falhas.csv com isso esconde a falha de verdade no meio do ruido.
      if (protocolos.length === 0) logger.info(`  ${nome}: sem guias de analise no periodo`);
      else {
      const token = await sess.exportarZipAnalise(refs);
      const zip = token ? await client.baixarZip(`/DownloadArquivo?file=${encodeURIComponent(token)}`) : null;
      if (!zip) falha('analise', `XML: ${token ? 'DownloadArquivo nao devolveu ZIP' : `DWR sem arquivo (${sess.ultimoErroPdf()})`}`);
      else {
        const x = extrairXmlAnalise(zip, path.join(dir, 'analise-xml'), nomeArq, loteDaTela(anHtml));
        logger.info(`  ${nome}: ${x.gravados}/${protocolos.length} XML de analise`);
        // o ZIP vem do mesmo filtro da tela, entao faltar protocolo aqui e sinal de problema
        const faltando = protocolos.filter((p) => !x.protocolos.includes(p));
        if (faltando.length) falha('analise', `XML: ${faltando.length} protocolo(s) fora do ZIP: ${faltando.slice(0, 10).join(',')}`);
        for (const d of x.divergentes) falha('analise', `XML descartado (protocolo nao confere): ${d}`);
        for (const i of x.ignorados) falha('analise', `XML: entrada ignorada no ZIP: ${i}`);
      }

      }

      if (flags.pdfAnalise && protocolos.length) {
        const urlsBatch = await sess.gerarUrlsPdfAnaliseBatch(protocolos); // fase rapida em lote no browser
        // conc=1 tambem aqui: a action de analise nao e reentrante (ver baixarTelaComRetry).
        const r = await baixarTelaComRetry(client, protocolos, dir, 'analise', (n) => sess.gerarUrlPdfAnalise(n), () => sess.ultimoErroPdf(), urlsBatch, 1, nomeArq);
        for (const f of r.falhas) falha('pdf', `analise guia ${f.nome}: ${f.motivo}`);
        logger.info(`  ${nome}: ${r.ok}/${protocolos.length} PDF de analise`);
      }
    }
  } catch (e) { falha('analise', msg(e)); }

  // resumo da clinica, lido do que ficou no disco
  try {
    if (existsSync(dir)) {
      escreverResumoPrestador(dir, slugCompetencia(c).replace('-', '/'), nome);
      logger.info(`  ${nome}: resumo.csv`);
    }
  } catch (e) { falha('analise', `resumo.csv: ${msg(e)}`); }

  try { publicarNaClinica(dir, nome); }
  catch (e) { falha('analise', `copia p/ Arquivos_Dowloads_Clínicas: ${msg(e)}`); }
}

async function processarAcesso(acesso: Acesso, c: Competencia, flags: { pdfAnalise: boolean; status: string }, falhas: Falha[]): Promise<void> {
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

async function baixarItem(
  client: KliniClient, dir: string, sub: string, item: string, url: string | null,
  nomeArq: NomeArquivo = nomeIgualChave
): Promise<boolean> {
  const pdf = url ? await client.baixarPdf(url) : null;
  if (!pdf) return false;
  const d = path.join(dir, sub);
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, `${nomeArq(item)}.pdf`), pdf);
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
          const anHtml = await sess.abrirAnalise(c);
          const nomeArq = nomeArquivoAnalise(anHtml); // mesmo padrao <lote>-<protocolo> da 1a passada
          for (const it of guias) {
            const okd = await baixarItem(client, dir, 'analise', it.item, await sess.gerarUrlPdfAnalise(it.item), nomeArq);
            if (okd) recuperado.add(key(it));
            logger.info(`  ${nome}: analise guia ${it.item} ${okd ? 'OK' : 'ainda falhou'}`);
          }
        }
        try { publicarNaClinica(dir, nome); }
        catch (e) { logger.error(`  copia p/ Arquivos_Dowloads_Clínicas falhou: ${msg(e)}`); }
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

  // Relatorio XLSX da competencia, lido do disco. Try/catch PROPRIO e de proposito: a planilha e
  // um extra em cima de arquivos que ja estao gravados, entao falhar aqui nao pode derrubar um run
  // que deu certo nem mexer no exitCode. O `resumo.csv` por prestador continua saindo normalmente.
  try {
    const gerados = await new RelatorioXlsxService().gerar([slugCompetencia(c)]);
    if (gerados.length === 0) logger.warn('Relatorio XLSX nao gerado (sem XML na competencia).');
  } catch (e) {
    logger.error(`Relatorio XLSX falhou (o restante do run esta ok): ${msg(e)}`);
  }

  logHeader(`Fim — ${ok} acesso(s) ok, ${comFalha} com erro, ${falhas.length} falha(s)`);
  if (comFalha > 0 && ok === 0) process.exitCode = 1;
}
main().catch((e) => { logger.error(`Erro fatal: ${e instanceof Error ? e.stack : e}`); process.exitCode = 1; });
