/**
 * Automação Petrobras — Portal TISS > Extrato > Demonstrativo TISS
 *
 * Portal: https://portaltiss.saudepetrobras.com.br/saudeweb/seguranca/login
 *
 * Fluxo:
 *  1. Login (#username, #password, botão #submitPrestador)
 *  2. Aceita cookies se aparecer o banner
 *  3. Extrato -> Demonstrativo TISS
 *  4. Seleciona o período (dias) mais próximo que cobre a data pedida e Consulta
 *  5. Para cada demonstrativo da lista:
 *     - Clica na lupa ("Detalhar Demonstrativo")
 *     - Para cada lote (link #btPagCred / numerolote): abre modal, baixa XML de
 *       Análise de Conta, fecha modal (Voltar)
 *     - Por último: baixa XML Demonstrativo de Pagamento
 *     - Volta pelo HISTÓRICO DO NAVEGADOR (page.goBack) para a lista
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real do Chrome minimizada (fora da área visível).
 *
 * Script independente — não altera as outras automações.
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const {
  detectarClinica,
  getPastaSaida,
  getPastaAnalise,
  getPeriodoDiasFixo,
  USUARIO,
  SENHA,
  URL_LOGIN,
  PERIODOS_DISPONIVEIS,
  DATA_INICIAL,
  DATA_FINAL,
  USAR_API,
  ENV_FILE,
  PASTA_DEBUG,
  HEADLESS,
} = require('./config.js');

const FALHAS = [];
let encerrarGraciosamente = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const linha = `[${hora}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_petrobras.txt'), linha + '\n');
  } catch (_) {
    // ignora erro de log
  }
}

function garantirPasta(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function sanitizeNome(nome) {
  return String(nome).replace(/[\\/:*?"<>|]/g, '_');
}

function resolverChrome() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean);

  for (const caminho of candidatos) {
    if (fs.existsSync(caminho)) return caminho;
  }
  return undefined;
}

async function aplicarStealth(page) {
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  );
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });
}

async function salvarDebug(page, nome) {
  try {
    garantirPasta(PASTA_DEBUG);
    const marca = Date.now();
    const arquivoHtml = path.join(PASTA_DEBUG, `${sanitizeNome(nome)}_${marca}.html`);
    fs.writeFileSync(arquivoHtml, await page.content(), 'utf8');
    const arquivoPng = path.join(PASTA_DEBUG, `${sanitizeNome(nome)}_${marca}.png`);
    await page.screenshot({ path: arquivoPng, fullPage: true, timeout: 10000 }).catch(() => {});
    log(`🩺 Debug salvo: ${arquivoHtml}`);
  } catch (err) {
    log(`⚠️ Falha ao salvar debug "${nome}": ${err.message}`);
  }
}

// ---------- Período (dias) ----------

function calcularPeriodoDias() {
  const fixo = getPeriodoDiasFixo();
  if (fixo) return fixo;

  if (!DATA_INICIAL) return PERIODOS_DISPONIVEIS[PERIODOS_DISPONIVEIS.length - 1];

  const hoje = new Date();
  const diffDias = Math.ceil((hoje - DATA_INICIAL) / 86400000);
  const disponivel = PERIODOS_DISPONIVEIS.find((p) => p >= diffDias);

  if (!disponivel) {
    log(
      `⚠️ Período pedido (${diffDias} dias) é maior que o máximo do portal (${PERIODOS_DISPONIVEIS[PERIODOS_DISPONIVEIS.length - 1]}) — usando o máximo.`
    );
    return PERIODOS_DISPONIVEIS[PERIODOS_DISPONIVEIS.length - 1];
  }

  return disponivel;
}

// ---------- Downloads ----------

function listarArquivosNaPasta(pasta) {
  if (!fs.existsSync(pasta)) return new Set();
  return new Set(fs.readdirSync(pasta).filter((nome) => !nome.endsWith('.crdownload') && !nome.endsWith('.tmp')));
}

async function aguardarNovoDownload(pasta, arquivosAntes, timeoutMs = 60000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    await sleep(1000);
    const agora = listarArquivosNaPasta(pasta);
    for (const nome of agora) {
      if (arquivosAntes.has(nome)) continue;
      const caminho = path.join(pasta, nome);
      if (!fs.existsSync(caminho)) continue;
      try {
        const s1 = fs.statSync(caminho);
        await sleep(800);
        const s2 = fs.statSync(caminho);
        if (s1.size > 0 && s1.size === s2.size) return { nome, caminho };
      } catch (_) {
        // arquivo ainda sendo escrito
      }
    }
  }
  return null;
}

function prefixoArquivo(periodoLabel, indice) {
  return `${periodoLabel}_${String(indice + 1).padStart(2, '0')}_`;
}

function arquivoComPrefixoExiste(pasta, prefixo) {
  if (!fs.existsSync(pasta)) return false;
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

const TAMANHO_MINIMO_XML = 200;
const MAX_TENTATIVAS_DOWNLOAD = 3;

/** XML TISS mínimo: tamanho e tags de abertura/fechamento. */
function xmlDemonstrativoValido(caminho) {
  try {
    if (!caminho || !fs.existsSync(caminho)) return false;
    const st = fs.statSync(caminho);
    if (st.size < TAMANHO_MINIMO_XML) return false;
    const buf = fs.readFileSync(caminho);
    const texto = buf.toString('utf8', 0, Math.min(buf.length, 12000));
    const cauda = buf.toString('utf8', Math.max(0, buf.length - 6000));
    if (!texto.includes('<')) return false;
    if (/mensagemTISS/i.test(texto) && !/<\/(\w+:)?mensagemTISS/i.test(cauda)) return false;
    return true;
  } catch {
    return false;
  }
}

function caminhoComPrefixo(pasta, prefixo) {
  if (!fs.existsSync(pasta)) return null;
  const nome = fs.readdirSync(pasta).find((f) => f.startsWith(prefixo));
  return nome ? path.join(pasta, nome) : null;
}

/** Remove XML 0 bytes (sobra do Chrome) e invalida prefixado para permitir re-download. */
function limparArquivoInvalidoSeExistir(pasta, periodoLabel, indice, sufixo = '') {
  const prefixo = `${prefixoArquivo(periodoLabel, indice)}${sufixo}`;
  const caminho = caminhoComPrefixo(pasta, prefixo);
  if (!caminho) return;
  if (!xmlDemonstrativoValido(caminho)) {
    try {
      fs.unlinkSync(caminho);
      log(`   🗑️ Removido arquivo inválido: ${path.basename(caminho)}`);
    } catch (_) {
      /* ignore */
    }
  }
}

function analiseJaBaixadaValida(pasta, periodoLabel, indice, sufixo = '') {
  if (isForceRedownload()) return false;
  const prefixo = `${prefixoArquivo(periodoLabel, indice)}${sufixo}`;
  const caminho = caminhoComPrefixo(pasta, prefixo);
  if (!caminho) return false;
  if (xmlDemonstrativoValido(caminho)) return true;
  limparArquivoInvalidoSeExistir(pasta, periodoLabel, indice, sufixo);
  return false;
}

function pagamentoJaBaixadoValido(pasta, periodoLabel, indice) {
  if (isForceRedownload()) return false;
  const sufixo = 'pagamento_';
  const prefixo = `${prefixoArquivo(periodoLabel, indice)}${sufixo}`;
  const caminho = caminhoComPrefixo(pasta, prefixo);
  if (!caminho) return false;
  if (xmlDemonstrativoValido(caminho)) return true;
  limparArquivoInvalidoSeExistir(pasta, periodoLabel, indice, sufixo);
  return false;
}

/** Apaga XML vazio sem prefixo (download paralelo do navegador). */
function limparOrfaosXmlVazios(pasta) {
  if (!fs.existsSync(pasta)) return;
  for (const nome of fs.readdirSync(pasta)) {
    if (!nome.toLowerCase().endsWith('.xml')) continue;
    const caminho = path.join(pasta, nome);
    try {
      if (fs.statSync(caminho).size === 0) {
        fs.unlinkSync(caminho);
        log(`   🗑️ Órfão vazio removido: ${nome}`);
      }
    } catch (_) {
      /* ignore */
    }
  }
}

function arquivoJaBaixado(pasta, periodoLabel, indice, sufixo = '') {
  if (isForceRedownload()) return false;
  const prefixo = `${prefixoArquivo(periodoLabel, indice)}${sufixo}`;
  return arquivoComPrefixoExiste(pasta, prefixo);
}

function moverArquivoFinal(caminhoOrigem, pastaDownload, periodoLabel, indice) {
  const ext = path.extname(caminhoOrigem) || '';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(pastaDownload, `${prefixoArquivo(periodoLabel, indice)}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaDownload, `${prefixoArquivo(periodoLabel, indice)}${Date.now()}_${base}${ext}`);
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

// ---------- Ações na página ----------

// Alguns links deste portal (`javascript:void(0)` + `onclick="submitForm(...)"`)
// nao disparam de forma confiavel com page.click() (o clique sintetico do Puppeteer
// as vezes nao aciona o handler — confirmado ao vivo). Extrai o atributo onclick e
// executa direto, que e exatamente o que o navegador faria ao clicar de verdade.
async function clicarComOnclick(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const handler = el.getAttribute('onclick');
    if (handler) {
      new Function(handler).call(el);
      return true;
    }
    el.click();
    return true;
  }, selector);
}

async function aceitarCookies(page) {
  try {
    await page.waitForSelector('div.dp-bar-dismiss', { timeout: 4000 });
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('div.dp-bar-dismiss')].find((e) =>
        /aceitar/i.test(e.getAttribute('title') || e.textContent || '')
      );
      if (el) el.click();
    });
    log('🍪 Cookies aceitos.');
    await sleep(300);
  } catch (_) {
    // banner não apareceu — segue sem problema
  }
}

async function aguardarLoginConcluido(page, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    let estado;
    try {
      estado = await page.evaluate(() => {
        const corpo = document.body?.innerText || '';
        const mensagemErro = [...document.querySelectorAll('p, span, div, li')]
          .map((el) => (el.textContent || '').trim())
          .find((t) =>
            /usu[aá]rio.*inv[aá]lid|senha.*inv[aá]lid|credenciais inv[aá]lidas|falha (no|de) login|acesso negado/i.test(
              t
            )
          );
        const logado = [...document.querySelectorAll('a.menu-principal-li')].some(
          (a) => (a.textContent || '').trim() === 'Extrato'
        );
        return { erro: !!mensagemErro, mensagemErro: mensagemErro || '', logado, corpoVazio: corpo.length === 0 };
      });
    } catch (err) {
      // Pagina navegando bem na hora do evaluate (pos-login) — normal, so tenta de novo.
      if (/context was destroyed|navigation|detached/i.test(err.message)) {
        await sleep(500);
        continue;
      }
      throw err;
    }
    if (estado.erro) throw new Error(`Login rejeitado pelo portal: "${estado.mensagemErro}"`);
    if (estado.logado) return;
    await sleep(500);
  }
  await salvarDebug(page, 'login_timeout');
  throw new Error('Login não confirmado a tempo (menu "Extrato" não apareceu).');
}

async function fazerLogin(page) {
  log('🔐 Fazendo login no Portal TISS Saúde Petrobras ...');
  await page.goto(URL_LOGIN, { waitUntil: 'networkidle2', timeout: 60000 });
  await aceitarCookies(page);

  await page.waitForSelector('#username', { timeout: 20000 });
  await page.click('#username', { clickCount: 3 });
  await page.type('#username', USUARIO, { delay: 25 });
  await page.click('#password', { clickCount: 3 });
  await page.type('#password', SENHA, { delay: 25 });

  await page.click('#submitPrestador');
  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);
  await aceitarCookies(page);
}

// Depois do login/cookies a home ainda pode recarregar: refaz o evaluate se a página navegar no meio.
async function avaliarAposNavegacao(page, fn) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await page.evaluate(fn);
    } catch (err) {
      if (tentativa >= 5 || !/Execution context was destroyed|Cannot find context/i.test(err.message)) throw err;
      await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
      await sleep(1000);
    }
  }
}

async function abrirDemonstrativoTiss(page) {
  log('📂 Abrindo "Extrato" ...');
  const clicouExtrato = await avaliarAposNavegacao(page, () => {
    const el = [...document.querySelectorAll('a.menu-principal-li')].find(
      (a) => (a.textContent || '').trim() === 'Extrato'
    );
    if (!el) return false;
    el.click();
    return true;
  });
  if (!clicouExtrato) {
    await salvarDebug(page, 'menu_extrato_nao_encontrado');
    throw new Error('Menu "Extrato" não encontrado.');
  }
  await sleep(800);

  log('📂 Abrindo "Demonstrativo TISS" ...');
  const clicouDemonstrativo = await page.evaluate(() => {
    const el = [...document.querySelectorAll('a[href*="buscarDemonstrativo.htm"]')].find(
      (a) => (a.textContent || '').trim() === 'Demonstrativo TISS'
    );
    if (!el) return false;
    el.click();
    return true;
  });
  if (!clicouDemonstrativo) {
    await salvarDebug(page, 'menu_demonstrativo_tiss_nao_encontrado');
    throw new Error('Link "Demonstrativo TISS" não encontrado.');
  }

  await page.waitForSelector('#cmbPeriodo', { timeout: 20000 });
  await sleep(500);
}

async function selecionarPeriodoEBuscar(page, dias) {
  log(`📅 Selecionando período de ${dias} dias e consultando ...`);
  await page.select('#cmbPeriodo', String(dias));
  await sleep(300);

  const clicou = await clicarComOnclick(page, '#btnConsultarExtratoPeriodo');
  if (!clicou) {
    await salvarDebug(page, 'botao_consultar_nao_encontrado');
    throw new Error('Botão "Consultar" (#btnConsultarExtratoPeriodo) não encontrado.');
  }
  await sleep(3000);

  await page.waitForSelector('img[alt="Detalhar Demonstrativo"]', { timeout: 20000 }).catch(() => {});
}

async function contarLinhasResultado(page) {
  return page.evaluate(() => document.querySelectorAll('img[alt="Detalhar Demonstrativo"]').length);
}

async function obterDataExtratoLinha(page, idx) {
  return page.evaluate((i) => {
    const linhas = [...document.querySelectorAll('tr')].filter((tr) =>
      tr.querySelector('img[alt="Detalhar Demonstrativo"]')
    );
    const tr = linhas[i];
    if (!tr) return '';
    const td = tr.querySelector('td');
    return (td?.textContent || '').trim();
  }, idx);
}

async function listarLotesNoDetalhe(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('a#btPagCred[numerolote], a[numerolote][onclick*="buscarDadosLote"]')].map((a) => ({
      numerolote: a.getAttribute('numerolote') || '',
      numerocontrole: a.getAttribute('numerocontrole') || '',
      rotulo: (a.textContent || '').trim(),
    }))
  );
}

async function clicarLotePorIndice(page, idx) {
  return page.evaluate((i) => {
    const links = [
      ...document.querySelectorAll('a#btPagCred[numerolote], a[numerolote][onclick*="buscarDadosLote"]'),
    ];
    const el = links[i];
    if (!el) return false;
    const handler = el.getAttribute('onclick');
    if (handler) {
      new Function(handler).call(el);
      return true;
    }
    el.click();
    return true;
  }, idx);
}

async function clicarLinkOnclickContendo(page, trechoOnclick) {
  return page.evaluate((trecho) => {
    const el = [...document.querySelectorAll('a')].find((a) => (a.getAttribute('onclick') || '').includes(trecho));
    if (!el) return false;
    const handler = el.getAttribute('onclick');
    if (handler) {
      new Function(handler).call(el);
      return true;
    }
    el.click();
    return true;
  }, trechoOnclick);
}

async function fecharModalPagCred(page) {
  const ok = await clicarLinkOnclickContendo(page, "fecharModal($('#modalPagCred'))");
  if (!ok) {
    await clicarLinkOnclickContendo(page, 'fecharModal');
  }
  await sleep(800);
}

async function salvarXmlAposClique(page, pastaDownload, prefixoNome, trechoOnclick) {
  await definirPastaDownload(page, pastaDownload);
  const arquivosAntes = listarArquivosNaPasta(pastaDownload);
  const respostaPromise = page
    .waitForResponse((res) => {
      const headers = res.headers();
      const tipo = `${headers['content-type'] || ''} ${headers['content-disposition'] || ''}`.toLowerCase();
      return (
        tipo.includes('xml') ||
        tipo.includes('octet-stream') ||
        tipo.includes('attachment') ||
        tipo.includes('zip')
      );
    }, { timeout: 45000 })
    .catch(() => null);

  const clicou = await clicarLinkOnclickContendo(page, trechoOnclick);
  if (!clicou) return null;

  let destinoSalvo = null;
  const resposta = await respostaPromise;
  if (resposta) {
    const buf = await resposta.buffer().catch(() => null);
    if (buf && buf.length > 20) {
      const cd = resposta.headers()['content-disposition'] || '';
      const nomeMatch = /filename="?([^";]+)"?/i.exec(cd);
      const nome = nomeMatch ? nomeMatch[1] : `demonstrativo.xml`;
      destinoSalvo = path.join(pastaDownload, `${prefixoNome}${nome}`);
      fs.writeFileSync(destinoSalvo, buf);
    }
  }

  if (!destinoSalvo) {
    const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 45000);
    if (baixado) {
      destinoSalvo = path.join(pastaDownload, `${prefixoNome}${sanitizeNome(baixado.nome)}`);
      if (fs.existsSync(destinoSalvo)) {
        destinoSalvo = path.join(pastaDownload, `${prefixoNome}${Date.now()}_${sanitizeNome(baixado.nome)}`);
      }
      fs.renameSync(baixado.caminho, destinoSalvo);
    }
  }

  limparOrfaosXmlVazios(pastaDownload);

  if (destinoSalvo && !xmlDemonstrativoValido(destinoSalvo)) {
    log(`   ⚠️ XML salvo inválido (${path.basename(destinoSalvo)}) — descartando para retry.`);
    try {
      fs.unlinkSync(destinoSalvo);
    } catch (_) {
      /* ignore */
    }
    return null;
  }

  return destinoSalvo;
}

async function salvarXmlComRetry(page, pastaDownload, prefixoNome, trechoOnclick, rotuloLog) {
  for (let t = 1; t <= MAX_TENTATIVAS_DOWNLOAD; t++) {
    if (t > 1) {
      log(`   🔁 Retry ${t}/${MAX_TENTATIVAS_DOWNLOAD} — ${rotuloLog} ...`);
      await sleep(1200 * t);
    }
    const dest = await salvarXmlAposClique(page, pastaDownload, prefixoNome, trechoOnclick);
    if (dest && xmlDemonstrativoValido(dest)) return dest;
  }
  return null;
}

async function tentarVoltarParaLista(page) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    await page.goBack({ waitUntil: 'networkidle2', timeout: 20000 }).catch(() => {});
    await sleep(500);
    const total = await contarLinhasResultado(page);
    if (total > 0) return true;
  }
  return false;
}

const ONCLICK_ANALISE = 'downloadDemonstrativoAnaliseContaLote';
const ONCLICK_PAGAMENTO_CANDIDATOS = [
  'downloadDemonstrativoPagamento',
  'downloadDemonstrativoDePagamento',
  'downloadDemonstrativoPagamentoLote',
];

async function baixarTodosDemonstrativos(page, pastaPagamento, pastaAnalise, periodoLabel, dias) {
  let total = await contarLinhasResultado(page);
  log(`📊 ${total} demonstrativo(s) de pagamento na lista (${periodoLabel}).`);
  if (total === 0) return;

  const lotesPorExtrato = {};

  for (let i = 0; i < total; i++) {
    if (encerrarGraciosamente) return;

    const dataExtrato = await obterDataExtratoLinha(page, i);
    const prefixoDem = prefixoArquivo(periodoLabel, i);
    const pagamentoPronto = pagamentoJaBaixadoValido(pastaPagamento, periodoLabel, i);

    log(`➡️ Abrindo demonstrativo ${i + 1}/${total}${dataExtrato ? ` (extrato ${dataExtrato})` : ''} ...`);
    const abriu = await page.evaluate((idx) => {
      const icones = [...document.querySelectorAll('img[alt="Detalhar Demonstrativo"]')];
      if (!icones[idx]) return false;
      icones[idx].click();
      return true;
    }, i);

    if (!abriu) {
      log(`⚠️ Não consegui abrir o demonstrativo ${i + 1}/${total}.`);
      FALHAS.push(`demonstrativo ${i + 1} (abrir)`);
      continue;
    }
    await sleep(2000);

    const lotes = await listarLotesNoDetalhe(page);
    lotesPorExtrato[dataExtrato || `idx_${i + 1}`] = lotes.length;
    log(`   📦 ${lotes.length} lote(s) neste extrato${dataExtrato ? ` (${dataExtrato})` : ''}.`);

    for (let j = 0; j < lotes.length; j++) {
      if (encerrarGraciosamente) return;
      const lote = lotes[j];
      const sufixoAnalise = `analise_lote_${lote.numerolote || j + 1}_`;
      if (analiseJaBaixadaValida(pastaAnalise, periodoLabel, i, sufixoAnalise)) {
        log(`   ⏭️ Análise lote ${lote.rotulo || j + 1} já baixada (XML OK).`);
        continue;
      }

      log(`   🔹 Lote ${j + 1}/${lotes.length}: ${lote.rotulo || lote.numerolote} ...`);
      const abriuLote = await clicarLotePorIndice(page, j);
      if (!abriuLote) {
        FALHAS.push(`demonstrativo ${i + 1} lote ${lote.rotulo} (abrir modal)`);
        continue;
      }
      await sleep(1500);

      const prefixoAnalise = `${prefixoDem}${sufixoAnalise}`;
      const destAnalise = await salvarXmlComRetry(
        page,
        pastaAnalise,
        prefixoAnalise,
        ONCLICK_ANALISE,
        `análise lote ${lote.rotulo || lote.numerolote}`
      );
      if (!destAnalise) {
        await salvarDebug(page, `analise_nao_baixou_${i + 1}_${lote.numerolote}`);
        log(`   ⚠️ Análise do lote ${lote.rotulo} inválida após ${MAX_TENTATIVAS_DOWNLOAD} tentativas.`);
        FALHAS.push(`demonstrativo ${i + 1} lote ${lote.rotulo} (análise XML)`);
      } else {
        log(`   ✅ Análise: ${destAnalise}`);
      }

      await fecharModalPagCred(page);
      await sleep(400);
    }

    if (pagamentoPronto) {
      log(`   ⏭️ Pagamento do extrato ${i + 1} já baixado.`);
    } else {
      log(`   💰 Baixando XML de pagamento (por último) ...`);
      const prefixoPag = `${prefixoDem}pagamento_`;
      let destPag = null;
      for (const trecho of ONCLICK_PAGAMENTO_CANDIDATOS) {
        destPag = await salvarXmlComRetry(page, pastaPagamento, prefixoPag, trecho, `pagamento extrato ${i + 1}`);
        if (destPag) break;
      }
      if (!destPag) {
        await definirPastaDownload(page, pastaPagamento);
        const arquivosAntes = listarArquivosNaPasta(pastaPagamento);
        const respostaPromise = page
          .waitForResponse((res) => {
            const headers = res.headers();
            const tipo = `${headers['content-type'] || ''} ${headers['content-disposition'] || ''}`.toLowerCase();
            return (
              tipo.includes('xml') ||
              tipo.includes('octet-stream') ||
              tipo.includes('attachment') ||
              tipo.includes('zip')
            );
          }, { timeout: 45000 })
          .catch(() => null);

        const clicouPag = await page.evaluate((analiseOnclick) => {
          const el = [...document.querySelectorAll('a.ico-baixarXml')].find(
            (a) => !(a.getAttribute('onclick') || '').includes(analiseOnclick)
          );
          if (!el) return false;
          const handler = el.getAttribute('onclick');
          if (handler) new Function(handler).call(el);
          else el.click();
          return true;
        }, ONCLICK_ANALISE);

        if (clicouPag) {
          const resposta = await respostaPromise;
          if (resposta) {
            const buf = await resposta.buffer().catch(() => null);
            if (buf && buf.length > 20) {
              const cd = resposta.headers()['content-disposition'] || '';
              const nomeMatch = /filename="?([^";]+)"?/i.exec(cd);
              const nome = nomeMatch ? nomeMatch[1] : `pagamento.xml`;
              destPag = path.join(pastaPagamento, `${prefixoPag}${nome}`);
              fs.writeFileSync(destPag, buf);
            }
          }
          if (!destPag) {
            const baixado = await aguardarNovoDownload(pastaPagamento, arquivosAntes, 45000);
            if (baixado) {
              destPag = path.join(pastaPagamento, `${prefixoPag}${sanitizeNome(baixado.nome)}`);
              fs.renameSync(baixado.caminho, destPag);
            }
          }
        }
      }

      if (!destPag) {
        await salvarDebug(page, `pagamento_nao_baixou_${i + 1}`);
        log(`   ⚠️ Pagamento do extrato ${i + 1} não confirmado.`);
        FALHAS.push(`demonstrativo ${i + 1} (pagamento XML)`);
      } else {
        log(`   ✅ Pagamento: ${destPag}`);
      }
    }

    const recuperou = await tentarVoltarParaLista(page);
    if (!recuperou) {
      log('⚠️ Não recuperei a lista — refazendo a busca do período ...');
      await abrirDemonstrativoTiss(page);
      await selecionarPeriodoEBuscar(page, dias);
      total = await contarLinhasResultado(page);
    }

    await sleep(600);
  }

  if (lotesPorExtrato['31/08/2026'] !== undefined) {
    log(`📋 Extrato 31/08/2026: ${lotesPorExtrato['31/08/2026']} lote(s) (links numerolote) dentro desse pagamento.`);
  }

  limparOrfaosXmlVazios(pastaAnalise);
  limparOrfaosXmlVazios(pastaPagamento);
}

function removerArquivosPorNumerolote(pasta, numerosLote) {
  if (!fs.existsSync(pasta)) return;
  const alvo = new Set(numerosLote.map(String));
  for (const nome of fs.readdirSync(pasta)) {
    for (const n of alvo) {
      if (nome.includes(`analise_lote_${n}_`) || nome.includes(`_${n}L.xml`)) {
        try {
          fs.unlinkSync(path.join(pasta, nome));
          log(`🗑️ Removido para re-download: ${nome}`);
        } catch (_) {
          /* ignore */
        }
      }
    }
  }
}

/** Rebaixa só os numerolote informados (extrato 270 dias já consultado). */
async function rebaixarLotesAnaliseEspecificos(page, pastaAnalise, periodoLabel, dias, numerosLote) {
  const pendentes = new Set(numerosLote.map(String));
  log(`🔧 Reparo: rebaixar ${pendentes.size} lote(s): ${[...pendentes].join(', ')}`);

  let total = await contarLinhasResultado(page);
  if (total === 0) throw new Error('Lista de demonstrativos vazia — consulte o período antes.');

  for (let i = 0; i < total && pendentes.size > 0; i++) {
    if (encerrarGraciosamente) return;

    const dataExtrato = await obterDataExtratoLinha(page, i);
    const abriu = await page.evaluate((idx) => {
      const icones = [...document.querySelectorAll('img[alt="Detalhar Demonstrativo"]')];
      if (!icones[idx]) return false;
      icones[idx].click();
      return true;
    }, i);
    if (!abriu) continue;
    await sleep(2000);

    const lotes = await listarLotesNoDetalhe(page);
    const prefixoDem = prefixoArquivo(periodoLabel, i);

    for (let j = 0; j < lotes.length; j++) {
      const lote = lotes[j];
      const id = String(lote.numerolote || lote.rotulo || '');
      if (!pendentes.has(id)) continue;

      log(`   🔹 Reparo lote ${id} (extrato ${dataExtrato || i + 1}) ...`);
      const sufixoAnalise = `analise_lote_${id}_`;
      const abriuLote = await clicarLotePorIndice(page, j);
      if (!abriuLote) {
        FALHAS.push(`reparo lote ${id} (abrir modal)`);
        continue;
      }
      await sleep(1500);

      const prefixoAnalise = `${prefixoDem}${sufixoAnalise}`;
      const dest = await salvarXmlComRetry(page, pastaAnalise, prefixoAnalise, ONCLICK_ANALISE, `reparo lote ${id}`);
      if (dest) {
        log(`   ✅ Reparo OK: ${dest}`);
        pendentes.delete(id);
      } else {
        FALHAS.push(`reparo lote ${id} (análise XML)`);
      }
      await fecharModalPagCred(page);
      await sleep(400);
    }

    const recuperou = await tentarVoltarParaLista(page);
    if (!recuperou) {
      await abrirDemonstrativoTiss(page);
      await selecionarPeriodoEBuscar(page, dias);
      total = await contarLinhasResultado(page);
    }
  }

  if (pendentes.size > 0) {
    log(`⚠️ Lotes não encontrados no período: ${[...pendentes].join(', ')}`);
    for (const id of pendentes) FALHAS.push(`reparo lote ${id} (não encontrado)`);
  }
  limparOrfaosXmlVazios(pastaAnalise);
}

function parseLotesReparoArgv() {
  const arg = process.argv.find((a) => a.startsWith('--lotes='));
  if (!arg) return null;
  return arg
    .slice('--lotes='.length)
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Varredura no portal: total de lotes (XML análise) em cada extrato, sem baixar. */
async function contarAnalisesNoPortal(page, dias) {
  let total = await contarLinhasResultado(page);
  log(`📊 ${total} extrato(s) de pagamento no período (${dias} dias).`);

  const porExtrato = [];
  let somaLotes = 0;

  for (let i = 0; i < total; i++) {
    const dataExtrato = await obterDataExtratoLinha(page, i);
    const abriu = await page.evaluate((idx) => {
      const icones = [...document.querySelectorAll('img[alt="Detalhar Demonstrativo"]')];
      if (!icones[idx]) return false;
      icones[idx].click();
      return true;
    }, i);
    if (!abriu) {
      porExtrato.push({ idx: i + 1, dataExtrato, lotes: 0, erro: 'não abriu detalhe' });
      continue;
    }
    await sleep(2000);
    const lotes = await listarLotesNoDetalhe(page);
    somaLotes += lotes.length;
    porExtrato.push({ idx: i + 1, dataExtrato, lotes: lotes.length });
    log(`   Extrato ${i + 1}/${total} (${dataExtrato || '?'}) → ${lotes.length} lote(s) análise`);

    const recuperou = await tentarVoltarParaLista(page);
    if (!recuperou) {
      await abrirDemonstrativoTiss(page);
      await selecionarPeriodoEBuscar(page, dias);
      total = await contarLinhasResultado(page);
    }
    await sleep(400);
  }

  log('');
  log('══════════════════════════════════════════');
  log(`📋 TOTAL análise de conta (270 dias): ${somaLotes} XML(s) esperado(s)`);
  log(`   (${total} extratos de pagamento × lotes dentro de cada um)`);
  log('══════════════════════════════════════════');
  porExtrato.forEach((e) => {
    log(`   ${String(e.idx).padStart(2, '0')}. ${e.dataExtrato || '?'} — ${e.lotes} lote(s)${e.erro ? ` (${e.erro})` : ''}`);
  });

  return { extratos: total, totalLotesAnalise: somaLotes, detalhe: porExtrato };
}

async function executarContagemAnalise() {
  const dias = calcularPeriodoDias();
  let browser;
  try {
    const pasta = path.resolve(getPastaSaida());
    const sessao = await abrirSessaoLogada(pasta);
    browser = sessao.browser;
    const page = sessao.page;
    await abrirDemonstrativoTiss(page);
    await selecionarPeriodoEBuscar(page, dias);
    return await contarAnalisesNoPortal(page, dias);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function executarReparoLotes(numerosLote) {
  let pastaAnalise = path.resolve(getPastaAnalise());
  garantirPasta(pastaAnalise);
  removerArquivosPorNumerolote(pastaAnalise, numerosLote);

  const dias = calcularPeriodoDias();
  const periodoLabel = `ultimos_${dias}dias`;

  let browser;
  try {
    const sessao = await abrirSessaoLogada(pastaAnalise);
    browser = sessao.browser;
    const page = sessao.page;
    await definirPastaDownload(page, pastaAnalise);
    await abrirDemonstrativoTiss(page);
    await selecionarPeriodoEBuscar(page, dias);
    await rebaixarLotesAnaliseEspecificos(page, pastaAnalise, periodoLabel, dias, numerosLote);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ---------- Modo API (rotas internas do portal, sem clicar nas telas) ----------
//
// Rotas (mesmas que os formulários da tela usam, com a sessão logada):
//   POST buscarDemonstrativo.htm {periodo}                       → HTML com um <form> por pagamento
//   POST detalharDemonstrativo.htm {codigoEmpresa, periodo, controle, dataPagamento, dataLimite}
//                                                                  → HTML com os lotes (numerolote)
//   POST downloadXMLDemonstrativoPagamento.htm {periodo, codigoEmpresa, dataPagamento, dataLimite, dataTransacao}
//                                                                  → XML Demonstrativo de Pagamento
//   POST downloadXMLDemonstrativoAnaliseConta.htm {periodo, codigoEmpresa, dataLimite, dataTransacao, numeroProtocolo: <lote>L}
//                                                                  → XML Demonstrativo de Análise de Conta do lote

const URL_DEMONSTRATIVO = 'https://portaltiss.saudepetrobras.com.br/conectividade/prestador/demonstrativo/';

async function apiPostPortal(page, rota, dados) {
  const r = await page.evaluate(
    async (url, corpo) => {
      const resp = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: new URLSearchParams(corpo).toString(),
      });
      const bytes = new Uint8Array(await resp.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { status: resp.status, b64: btoa(bin) };
    },
    URL_DEMONSTRATIVO + rota,
    dados
  );
  return { status: r.status, buf: Buffer.from(r.b64, 'base64') };
}

function bufferEhXmlTiss(buf) {
  if (!buf || buf.length < TAMANHO_MINIMO_XML) return false;
  const t = buf.toString('latin1');
  return /^\s*<\?xml/i.test(t) && /mensagemTISS/i.test(t) && /<\/(?:ans:)?mensagemTISS>\s*$/i.test(t);
}

function dataBr(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
}

function hojeBr() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function gravarXmlAtomico(destino, buf) {
  const tmp = `${destino}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, destino);
}

/** Baixa um XML com até MAX_TENTATIVAS_DOWNLOAD tentativas; devolve o buffer ou null. */
async function baixarXmlApi(page, rota, dados, rotulo) {
  let ultimo = '';
  for (let t = 1; t <= MAX_TENTATIVAS_DOWNLOAD; t++) {
    if (t > 1) {
      log(`   🔁 Retry ${t}/${MAX_TENTATIVAS_DOWNLOAD} — ${rotulo} ...`);
      await sleep(1500 * t);
    }
    try {
      const r = await apiPostPortal(page, rota, dados);
      if (r.status === 200 && bufferEhXmlTiss(r.buf)) return r.buf;
      const html = /<html/i.test(r.buf.toString('latin1', 0, 400));
      ultimo = `HTTP ${r.status}, ${r.buf.length} bytes${html ? ' (página HTML, não XML)' : ''}`;
    } catch (err) {
      ultimo = err.message;
    }
  }
  log(`   ⚠️ ${rotulo}: não veio XML válido (${ultimo}).`);
  return null;
}

async function executarViaApi(page, pastaPagamento, pastaAnalise, dias) {
  const forcar = isForceRedownload();
  await page.goto(URL_DEMONSTRATIVO + 'buscarDemonstrativo.htm', { waitUntil: 'networkidle2', timeout: 60000 });

  log(`🔎 [API] Listando pagamentos dos últimos ${dias} dias ...`);
  const lista = await apiPostPortal(page, 'buscarDemonstrativo.htm', { periodo: String(dias) });
  const html = lista.buf.toString('latin1');
  if (lista.status !== 200 || !/<form|<table/i.test(html)) {
    throw new Error(`Lista de demonstrativos não carregou (HTTP ${lista.status}).`);
  }

  const pagamentos = [];
  for (const m of html.matchAll(/<form[^>]*id="formularioDetalharDemonstrativo_[^"]*"[\s\S]*?<\/form>/gi)) {
    const campos = {};
    for (const i of m[0].matchAll(/<input[^>]*>/gi)) {
      const nome = /name="([^"]+)"/i.exec(i[0]);
      const valor = /value="([^"]*)"/i.exec(i[0]);
      if (nome) campos[nome[1]] = valor ? valor[1] : '';
    }
    if (campos.controle && campos.dataPagamento) pagamentos.push(campos);
  }

  const noPeriodo = pagamentos.filter((p) => {
    const d = dataBr(p.dataPagamento);
    if (!d) return false;
    if (DATA_INICIAL && d < DATA_INICIAL) return false;
    if (DATA_FINAL && d > DATA_FINAL) return false;
    return true;
  });
  log(
    `📊 [API] ${pagamentos.length} pagamento(s) na lista; ${noPeriodo.length} no período` +
      ` (${noPeriodo.map((p) => p.dataPagamento).join(', ') || 'nenhum'}).`
  );

  const dataTransacao = hojeBr();
  let totalPag = 0;
  let totalAnalise = 0;

  for (const p of noPeriodo) {
    if (encerrarGraciosamente) return;
    const rotuloData = p.dataPagamento.replace(/\//g, '-');
    const periodo = p.periodo || String(dias);
    const codigoEmpresa = p.codigoEmpresa || USUARIO;
    log(`➡️ Pagamento de ${p.dataPagamento} (controle ${p.controle}) ...`);

    // Detalhe: abre o demonstrativo no servidor (contexto da sessão) e traz os lotes.
    const det = await apiPostPortal(page, 'detalharDemonstrativo.htm', {
      codigoEmpresa,
      periodo,
      controle: p.controle,
      dataPagamento: p.dataPagamento,
      dataLimite: p.dataLimite || '',
    });
    const lotes = [...new Set([...det.buf.toString('latin1').matchAll(/numerolote="(\d+)"/gi)].map((m) => m[1]))];
    log(`   📦 ${lotes.length} lote(s).`);

    const base = { periodo, codigoEmpresa, dataLimite: p.dataLimite || '', dataTransacao };

    // Demonstrativo de Pagamento
    const destPag = path.join(pastaPagamento, `Pagamento_${rotuloData}.xml`);
    if (!forcar && xmlDemonstrativoValido(destPag)) {
      log(`   ⏭️ Pagamento já baixado: ${path.basename(destPag)}`);
    } else {
      const buf = await baixarXmlApi(
        page,
        'downloadXMLDemonstrativoPagamento.htm',
        { ...base, dataPagamento: p.dataPagamento },
        `pagamento ${p.dataPagamento}`
      );
      if (buf) {
        gravarXmlAtomico(destPag, buf);
        totalPag++;
        log(`   ✅ Pagamento: ${path.basename(destPag)}`);
      } else {
        FALHAS.push(`pagamento ${p.dataPagamento} (XML)`);
      }
    }

    // Demonstrativo de Análise de Conta — um XML por lote
    let okLotes = 0;
    for (const lote of lotes) {
      if (encerrarGraciosamente) return;
      const destAn = path.join(pastaAnalise, `AnaliseConta_${rotuloData}_lote${lote}.xml`);
      if (!forcar && xmlDemonstrativoValido(destAn)) {
        okLotes++;
        continue;
      }
      const buf = await baixarXmlApi(
        page,
        'downloadXMLDemonstrativoAnaliseConta.htm',
        { ...base, numeroProtocolo: `${lote}L` },
        `análise lote ${lote}`
      );
      if (buf) {
        gravarXmlAtomico(destAn, buf);
        totalAnalise++;
        okLotes++;
      } else {
        FALHAS.push(`pagamento ${p.dataPagamento} lote ${lote} (análise XML)`);
      }
      await sleep(250);
    }
    log(`   ✅ Análise de conta: ${okLotes}/${lotes.length} lote(s) em XML.`);
  }

  log(`📥 [API] Gravados agora: ${totalPag} pagamento(s), ${totalAnalise} análise(s) de conta.`);
}

// ---------- Browser / execução ----------

async function criarBrowser(pastaDownload, headless) {
  const executablePath = resolverChrome();
  const args = [
    '--disable-blink-features=AutomationControlled',
    '--disable-popup-blocking',
    '--disable-dev-shm-usage',
    '--no-sandbox',
    '--lang=pt-BR',
    '--window-size=1920,1080',
  ];
  if (!headless) {
    // Janela real (necessária se o portal bloquear headless), mas minimizada e fora
    // da área visível — não fica na frente do usuário.
    args.push('--start-minimized', '--window-position=-32000,-32000');
  }

  const browser = await puppeteer.launch({
    headless: headless ? 'new' : false,
    executablePath,
    ignoreHTTPSErrors: true,
    args,
    defaultViewport: { width: 1920, height: 1080 },
  });
  const [page] = await browser.pages();
  page.setDefaultTimeout(60000);
  await aplicarStealth(page);

  garantirPasta(pastaDownload);
  await definirPastaDownload(page, pastaDownload);

  return { browser, page };
}

async function definirPastaDownload(page, pastaDownload) {
  const absoluta = path.resolve(pastaDownload);
  garantirPasta(absoluta);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: absoluta,
  });
  try {
    const browserClient = await page.browser().target().createCDPSession();
    await browserClient.send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: absoluta,
      eventsEnabled: true,
    });
  } catch (_) {
    // Page.setDownloadBehavior acima já aponta o Chrome para a pasta absoluta.
  }
}

async function tentarSessao(pastaDownload, headless) {
  const { browser, page } = await criarBrowser(pastaDownload, headless);
  try {
    await fazerLogin(page);
        const clinicaInfo = await detectarClinica(page);
        log(`Pasta clínica: ${clinicaInfo.name} (fonte: ${clinicaInfo.source})`);
    return { browser, page, logado: true };
  } catch (err) {
    log(`  (${headless ? 'headless' : 'minimizado'}) login falhou: ${err.message}`);
    await browser.close().catch(() => {});
    return { browser: null, page: null, logado: false };
  }
}

async function abrirSessaoLogada(pastaDownload) {
  if (HEADLESS) {
    log('🕶️ Tentando login headless (invisível) ...');
    const s1 = await tentarSessao(pastaDownload, true);
    if (s1.logado) return s1;

    log('⚠️ Login headless não confirmado — tentando janela minimizada (fora da área visível) ...');
    const s2 = await tentarSessao(pastaDownload, false);
    if (s2.logado) return s2;

    throw new Error('Login falhou tanto headless quanto em janela minimizada.');
  }

  const s = await tentarSessao(pastaDownload, false);
  if (!s.logado) throw new Error('Login falhou (janela minimizada).');
  return s;
}

async function executarAutomacao() {
  let pastaSaida = getPastaSaida();
  let pastaAnalise = getPastaAnalise();
  garantirPasta(pastaSaida);
  garantirPasta(pastaAnalise);

  const dias = calcularPeriodoDias();
  const periodoLabel = `ultimos_${dias}dias`;

  let browser;
  try {
    const sessao = await abrirSessaoLogada(pastaSaida);
    browser = sessao.browser;
    const page = sessao.page;
    pastaSaida = path.resolve(getPastaSaida());
    pastaAnalise = path.resolve(getPastaAnalise());
    garantirPasta(pastaSaida);
    garantirPasta(pastaAnalise);
    await definirPastaDownload(page, pastaSaida);

    limparOrfaosXmlVazios(pastaAnalise);

    if (USAR_API) {
      await executarViaApi(page, pastaSaida, pastaAnalise, dias);
      return;
    }

    await abrirDemonstrativoTiss(page);
    await selecionarPeriodoEBuscar(page, dias);
    await baixarTodosDemonstrativos(page, pastaSaida, pastaAnalise, periodoLabel, dias);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

function gracefulShutdown(signal) {
  if (encerrarGraciosamente) return;
  encerrarGraciosamente = true;
  log(`⏹️ Recebido ${signal}. Aguardando a etapa atual terminar...`);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

(async () => {
  const lotesReparo = parseLotesReparoArgv();
  log('🚀 Iniciando automação Petrobras — Demonstrativo TISS (Pagamento + Análise de Conta, XML)');
  log(`🔐 Config: ${ENV_FILE} | Modo: ${USAR_API ? 'API (rotas internas)' : 'telas (cliques)'}`);
  log(`📁 Pagamento: ${getPastaSaida()}`);
  log(`📁 Análise: ${getPastaAnalise()}`);
  log(`📅 Período: ${calcularPeriodoDias()} dias`);
  log(`🖥️ Modo: ${HEADLESS ? 'headless (com fallback minimizado)' : 'janela minimizada'}`);

  if (process.argv.includes('--contar-analise')) {
    log('📐 Modo contagem — só leitura no portal (sem download)');
    await executarContagemAnalise();
  } else if (lotesReparo && lotesReparo.length > 0) {
    log(`🔧 Modo reparo — lotes: ${lotesReparo.join(', ')}`);
    await executarReparoLotes(lotesReparo);
  } else {
    await executarAutomacao();
  }

  log('');
  if (FALHAS.length > 0) {
    log(`⚠️ ${FALHAS.length} falha(s) registrada(s):`);
    FALHAS.forEach((f) => log(`   - ${f}`));
    process.exitCode = 1;
  } else {
    log('✅ Automação concluída sem falhas registradas.');
  }
})().catch((err) => {
  log(`❌ Erro não tratado: ${err.message}`);
  console.error(err);
  process.exit(1);
});
