/**
 * Automação São Francisco Vida — Demonstrativo de Pagamento e Demonstrativo de Análise
 *
 * Portal: https://portal.sfvida.com.br/index.jsp
 *
 * O portal é montado com vários frames/iframes aninhados (frameset clássico):
 *   index.jsp
 *     > index_pls.jsp
 *         > montaTelaLogin.action   (formulário de login, ANTES de logar)
 *   ... depois de logado:
 *     > pls_menuEsquerdo.jsp        (menu lateral)
 *     > paginaPrincipal (nome do frame) — conteúdo principal, URL muda conforme navega
 *   Modais (ex.: download de XML) são injetados como `#divPadrao` no frame de
 *   nível mais alto (index.jsp), com um `<iframe name="frameModal">` dentro.
 *
 * Fluxo:
 *  1. Login: seleciona tipoUsuario=P (Prestador), preenche usuário/senha, clica Entrar
 *     — tudo dentro do frame `montaTelaLogin.action`.
 *  2. Clica no menu "Contas médicas" > "Demonstrativo de retorno" (frame
 *     `pls_menuEsquerdo.jsp`, elemento `#subItem_3_4`) — carrega a tela de
 *     Demonstrativo de Pagamento no frame `paginaPrincipal`.
 *  3. **Demonstrativo de Pagamento**: os campos de data (`#dtInicio`/`#dtFinal`)
 *     são inputs de texto comuns (o datepicker é só uma conveniência visual — o
 *     campo só considera Mês/Ano, dia é ignorado). Preenche direto via JS,
 *     sem abrir o calendário, clica Consultar. Para cada linha (lote), clica no
 *     ícone "Download XML retorno" — abre um modal (`#divPadrao` no frame
 *     index.jsp, com `iframe[name=frameModal]` apontando pra
 *     `pls_montarTelaDemonstrativoPagDownloadXml*.action`). Dentro do modal, a
 *     aba "Individual" lista um ou mais protocolos do lote, cada um com seu
 *     próprio link "Download" (chama `downloadProtocolo(...)` via DWR, que
 *     baixa um .zip com 1 XML dentro). Depois de baixar todos os protocolos do
 *     lote, fecha o modal clicando `#fechar` (esse elemento vive no frame
 *     index.jsp, não no frame do modal) e passa pro próximo lote.
 *  4. **Demonstrativo de Análise**: clica em `#demons_analise` (dropdown
 *     "Consultas" já carregado na mesma página) — navega
 *     `pls_montarTelaDemonstrativoAnalise.action`. Mesma lógica de data. Essa
 *     tela tem um checkbox "Todos" (`#ie_selecionar_todos`) + botão "Baixar
 *     Selecionados" (`#btnImprimirSelecionados`) que baixa um ÚNICO .zip com
 *     todos os protocolos selecionados de uma vez — mais eficiente que clicar
 *     um por um. Só marca os checkboxes dos protocolos que ainda não foram
 *     baixados (idempotência), não usa necessariamente "selecionar todos".
 *  5. Os arquivos vêm sempre zipados (1 XML por protocolo no zip individual do
 *     Pagamento; N XMLs no zip em lote da Análise) — extrai com `adm-zip` e
 *     salva só o(s) XML(s), descarta o .zip (pedido explícito do usuário).
 *
 * Roda headless por padrão; se o portal bloquear, cai para janela minimizada.
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');
const {
  USUARIO,
  SENHA,
  URL_LOGIN,
  PERIODO_DTINICIO,
  PERIODO_DTFIM,
  PASTA_SAIDA,
  PASTA_TEMP,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
  detectarClinica,
} = require('./config.js');

const FALHAS = [];
let encerrarGraciosamente = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function comTimeout(promise, ms, mensagem) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(mensagem || `Timeout após ${ms}ms`)), ms)),
  ]);
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const linha = `[${hora}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_sfvida.txt'), linha + '\n');
  } catch (_) {
    // ignora erro de log
  }
}

function garantirPasta(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function sanitizeNome(nome) {
  return String(nome).replace(/[\\/:*?"<>|]/g, '_').trim();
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
    const arquivoPng = path.join(PASTA_DEBUG, `${sanitizeNome(nome)}_${marca}.png`);
    await page.screenshot({ path: arquivoPng, fullPage: true, timeout: 10000 }).catch(() => {});
    log(`🩺 Debug salvo: ${arquivoPng}`);
  } catch (err) {
    log(`⚠️ Falha ao salvar debug "${nome}": ${err.message}`);
  }
}

function arquivoJaBaixado(pasta, prefixo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

// Extrai o(s) XML do zip baixado e salva na pasta final; descarta o zip.
function extrairZipParaPasta(caminhoZip, pastaDestino, mapeadorNome) {
  garantirPasta(pastaDestino);
  const zip = new AdmZip(caminhoZip);
  const salvos = [];
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const nomeFinal = mapeadorNome ? mapeadorNome(entry.entryName) : entry.entryName;
    if (!nomeFinal) continue;
    const destino = path.join(pastaDestino, nomeFinal);
    if (fs.existsSync(destino)) continue;
    fs.writeFileSync(destino, entry.getData());
    salvos.push(destino);
  }
  fs.unlinkSync(caminhoZip);
  return salvos;
}

// ---------- Gerenciador de downloads via CDP (nível browser) ----------

function criarGerenciadorDownloads(browserClient) {
  let waiting = null;
  browserClient.on('Browser.downloadProgress', (e) => {
    if (!waiting) return;
    if (e.state === 'completed') {
      const w = waiting;
      waiting = null;
      w.resolve(e.filePath);
    } else if (e.state === 'canceled') {
      const w = waiting;
      waiting = null;
      w.reject(new Error('Download cancelado pelo navegador'));
    }
  });
  return {
    aguardar(timeoutMs = 30000) {
      return new Promise((resolve, reject) => {
        waiting = { resolve, reject };
        setTimeout(() => {
          if (waiting) {
            waiting = null;
            reject(new Error('Timeout aguardando conclusão do download'));
          }
        }, timeoutMs);
      });
    },
  };
}

// ---------- Login ----------

async function aguardarFrame(page, testeUrl, timeoutMs = 20000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const frame = page.frames().find(testeUrl);
    if (frame) return frame;
    await sleep(300);
  }
  return null;
}

async function fazerLogin(page) {
  log('🔐 Fazendo login no Portal São Francisco Vida...');
  await page.goto(URL_LOGIN, { waitUntil: 'networkidle2', timeout: 60000 });

  const loginFrame = await aguardarFrame(page, (f) => f.url().includes('montaTelaLogin.action'));
  if (!loginFrame) throw new Error('Frame de login (montaTelaLogin.action) não apareceu.');

  await loginFrame.waitForSelector('#tipoUsuario', { timeout: 20000 });
  await loginFrame.select('#tipoUsuario', 'P');
  await sleep(300);
  await loginFrame.click('#nmUsuario', { clickCount: 3 });
  await loginFrame.type('#nmUsuario', USUARIO, { delay: 25 });
  await loginFrame.click('#dsSenha', { clickCount: 3 });
  await loginFrame.type('#dsSenha', SENHA, { delay: 25 });
  await loginFrame.evaluate(() => document.querySelector('#btn_entrar')?.click());

  const menuFrame = await aguardarFrame(page, (f) => f.url().includes('pls_menuEsquerdo.jsp'), 25000);
  if (!menuFrame) {
    const erro = await loginFrame
      .evaluate(() => document.body ? document.body.innerText.trim().slice(0, 300) : '')
      .catch(() => '');
    await salvarDebug(page, 'login_falhou');
    throw new Error(`Login não confirmado a tempo. Texto da tela: "${erro}"`);
  }
  log('✅ Login concluído.');
}

// ---------- Navegação até Demonstrativo de Retorno ----------

async function abrirDemonstrativoDeRetorno(page) {
  const menuFrame = page.frames().find((f) => f.url().includes('pls_menuEsquerdo.jsp'));
  if (!menuFrame) throw new Error('Frame do menu lateral não encontrado.');
  await menuFrame.evaluate(() => document.getElementById('subItem_3_4')?.click());
  const frame = await aguardarFrame(page, (f) => f.url().includes('pls_montarTelaDemonstrativoPagamentoNovaTela'));
  if (!frame) throw new Error('Tela de Demonstrativo de Pagamento não carregou.');
  return frame;
}

// ---------- Preenche datas e consulta ----------

async function preencherPeriodoEConsultar(page, frame, urlContem) {
  await frame.waitForSelector('#dtInicio', { timeout: 15000 });
  await frame.evaluate(
    (dtInicio, dtFinal) => {
      document.getElementById('dtInicio').value = dtInicio;
      document.getElementById('dtFinal').value = dtFinal;
    },
    PERIODO_DTINICIO,
    PERIODO_DTFIM
  );
  await sleep(200);
  await frame.evaluate(() => document.getElementById('btnVisualizar')?.click());
  const novoFrame = await aguardarFrame(page, (f) => f.url().includes(urlContem) && f.url().includes('dtInicio='));
  if (!novoFrame) throw new Error('Consulta não retornou (frame não recarregou com os parâmetros de data).');
  await sleep(500);
  return novoFrame;
}

// ---------- Demonstrativo de Pagamento ----------

async function processarPagamento(browser, page, frame, gerenciadorDownloads) {
  log('💰 Demonstrativo de Pagamento');
  frame = await preencherPeriodoEConsultar(page, frame, 'pls_montarTelaDemonstrativoPagamentoNovaTela');

  const lotes = await frame.evaluate(() => {
    return [...document.querySelectorAll('img[src*="enviado.png"]')].map((img, idx) => {
      const tr = img.closest('tr');
      const tds = tr ? [...tr.querySelectorAll('td')] : [];
      return {
        indice: idx,
        lote: tds[1] ? tds[1].textContent.trim() : '',
        competencia: tds[2] ? tds[2].textContent.trim() : '',
      };
    });
  });
  log(`   ${lotes.length} lote(s) encontrado(s) no período.`);

  const pastaTipo = pastaDemonstrativo('Pagamento');

  for (const loteInfo of lotes) {
    if (encerrarGraciosamente) break;
    try {
      await comTimeout(
        processarLotePagamento(browser, page, frame, loteInfo, pastaTipo, gerenciadorDownloads),
        90000,
        'Timeout geral processando o lote (trava não coberta pelos timeouts internos).'
      );
    } catch (err) {
      log(`   ❌ Erro no lote ${loteInfo.lote}: ${err.message}`);
      FALHAS.push(`Pagamento / Lote ${loteInfo.lote}`);
      await salvarDebug(page, `erro_pagamento_lote_${loteInfo.lote}`);
      await fecharModalSeAberto(page).catch(() => {});
    }
  }
}

async function processarLotePagamento(browser, page, frame, loteInfo, pastaTipo, gerenciadorDownloads) {
  const imgs = await frame.$$('img[src*="enviado.png"]');
  const img = imgs[loteInfo.indice];
  if (!img) throw new Error('Ícone de download não encontrado (DOM pode ter mudado).');

  await img.evaluate((el) => el.closest('a')?.click());
  const modalFrame = await aguardarFrame(page, (f) => f.url().includes('DemonstrativoPagDownloadXml'), 15000);
  if (!modalFrame) throw new Error('Modal de download não abriu.');
  await sleep(500);

  const protocolos = await modalFrame.evaluate(() => {
    const links = [...document.querySelectorAll('#tab-content1 a[onclick^="downloadProtocolo"]')];
    return links.map((a) => {
      const m = /downloadProtocolo\('([^']*)',\s*'?(\d+)'?/.exec(a.getAttribute('onclick') || '');
      return m ? { nrSeqPagPrestador: m[1], protocolo: m[2] } : null;
    }).filter(Boolean);
  });

  if (protocolos.length === 0) {
    log(`   ⚠️ Lote ${loteInfo.lote}: modal sem nenhum protocolo pra baixar.`);
  }

  for (const prot of protocolos) {
    if (encerrarGraciosamente) break;
    let mesPad = 'XX';
    let ano = 'XXXX';
    const mData = /(\d{2})\/(\d{2})\/(\d{4})/.exec(loteInfo.competencia);
    if (mData) {
      mesPad = mData[2];
      ano = mData[3];
    }
    const nomeArquivo = `${mesPad}-${ano}_prot${prot.protocolo}.xml`;
    if (fs.existsSync(path.join(pastaTipo, nomeArquivo))) {
      log(`   ⏭️ Protocolo ${prot.protocolo}: já baixado.`);
      continue;
    }

    const esperaDownload = gerenciadorDownloads.aguardar(30000);
    await modalFrame.evaluate(
      (protocolo) => {
        const link = [...document.querySelectorAll('#tab-content1 a[onclick^="downloadProtocolo"]')].find((a) =>
          a.getAttribute('onclick').includes(`'${protocolo}'`) || a.getAttribute('onclick').includes(`,${protocolo},`)
        );
        if (link) link.click();
      },
      prot.protocolo
    );
    const caminhoZip = await comTimeout(esperaDownload, 32000, 'Timeout aguardando o zip do protocolo.');

    const salvos = extrairZipParaPasta(caminhoZip, pastaTipo, () => nomeArquivo);
    if (salvos.length) {
      log(`   ✅ Salvo: ${salvos[0]}`);
    }
    await sleep(400);
  }

  await fecharModal(page);
}

async function fecharModal(page) {
  const topFrame = page.frames().find((f) => f.url().endsWith('index.jsp'));
  if (!topFrame) return;
  await comTimeout(
    topFrame.evaluate(() => document.getElementById('fechar')?.click()),
    8000,
    'Timeout fechando o modal.'
  );
  await sleep(500);
}

async function fecharModalSeAberto(page) {
  const topFrame = page.frames().find((f) => f.url().endsWith('index.jsp'));
  if (!topFrame) return;
  const aberto = await topFrame.evaluate(() => {
    const el = document.getElementById('divPadrao');
    return !!el && el.style.display !== 'none';
  }).catch(() => false);
  if (aberto) await fecharModal(page);
}

// ---------- Demonstrativo de Análise ----------

async function processarAnalise(browser, page, frame, gerenciadorDownloads) {
  log('📄 Demonstrativo de Análise');
  await frame.evaluate(() => document.getElementById('demons_analise')?.click());
  const frameAnalise = await aguardarFrame(page, (f) => f.url().includes('pls_montarTelaDemonstrativoAnalise'));
  if (!frameAnalise) throw new Error('Tela de Demonstrativo de Análise não carregou.');

  const frameResultado = await preencherPeriodoEConsultar(page, frameAnalise, 'pls_montarTelaDemonstrativoAnalise');

  const linhas = await frameResultado.evaluate(() => {
    const qt = Number(document.getElementById('qntCheckbox')?.value || 0);
    const resultado = [];
    for (let i = 1; i <= qt; i++) {
      const protocoloInput = document.getElementById(`nr_seq_protocolo_${i}`);
      const tr = protocoloInput ? protocoloInput.closest('tr') : null;
      const tds = tr ? [...tr.querySelectorAll('td')] : [];
      resultado.push({
        indice: i,
        protocolo: protocoloInput ? protocoloInput.value : '',
        mesComp: tds[4] ? tds[4].textContent.trim() : '',
      });
    }
    return resultado;
  });
  log(`   ${linhas.length} protocolo(s) encontrado(s) no período.`);
  if (linhas.length === 0) return;

  const pastaTipo = pastaDemonstrativo('AnaliseContas');
  const pendentes = linhas.filter((l) => {
    const [mesPad, ano] = (l.mesComp || '').split('/');
    if (!mesPad || !ano) return true;
    return !fs.existsSync(path.join(pastaTipo, `${mesPad}-${ano}_prot${l.protocolo}.xml`));
  });

  if (pendentes.length === 0) {
    log('   ⏭️ Todos os protocolos do período já foram baixados.');
    return;
  }
  log(`   ${pendentes.length} protocolo(s) pendente(s) de download.`);

  await frameResultado.evaluate((indices) => {
    for (const i of indices) {
      const cb = document.getElementById(`ie_selecionar_${i}`);
      if (cb && !cb.checked) cb.click();
    }
  }, pendentes.map((p) => p.indice));
  await sleep(300);

  const esperaDownload = gerenciadorDownloads.aguardar(60000);
  await frameResultado.evaluate(() => document.getElementById('btnImprimirSelecionados')?.click());
  const caminhoZip = await comTimeout(esperaDownload, 62000, 'Timeout aguardando o zip dos selecionados.');

  const mapaCompetencia = new Map(linhas.map((l) => [l.protocolo, l.mesComp]));
  const salvos = extrairZipParaPasta(caminhoZip, pastaTipo, (entryName) => {
    const m = /prot_?(\d+)/.exec(entryName);
    if (!m) return entryName;
    const protocolo = m[1];
    const mesComp = mapaCompetencia.get(protocolo);
    if (!mesComp) return entryName;
    const [mesPad, ano] = mesComp.split('/');
    return `${mesPad}-${ano}_prot${protocolo}.xml`;
  });
  log(`   ✅ ${salvos.length} arquivo(s) salvo(s).`);
}

// ---------- Browser / execução ----------

async function criarBrowser(headless) {
  const executablePath = resolverChrome();
  const args = ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=pt-BR'];
  if (!headless) args.push('--start-minimized', '--window-position=-32000,-32000');

  const browser = await puppeteer.launch({
    headless: headless ? 'new' : false,
    executablePath,
    ignoreHTTPSErrors: true,
    args,
    defaultViewport: { width: 1920, height: 1080 },
  });

  garantirPasta(PASTA_TEMP);
  const browserClient = await browser.target().createCDPSession();
  await browserClient.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: PASTA_TEMP,
    eventsEnabled: true,
  });
  const gerenciadorDownloads = criarGerenciadorDownloads(browserClient);

  const page = (await browser.pages())[0] || (await browser.newPage());
  page.setDefaultTimeout(60000);
  await aplicarStealth(page);
  return { browser, page, gerenciadorDownloads };
}

async function tentarSessao(headless) {
  const { browser, page, gerenciadorDownloads } = await criarBrowser(headless);
  try {
    await fazerLogin(page);
    const clinicaInfo = await detectarClinica(page);
    log(`Pasta clínica: ${clinicaInfo.name} (fonte: ${clinicaInfo.source})`);
    return { browser, page, gerenciadorDownloads, logado: true };
  } catch (err) {
    log(`  (${headless ? 'headless' : 'minimizado'}) login falhou: ${err.message}`);
    await browser.close().catch(() => {});
    return { browser: null, page: null, gerenciadorDownloads: null, logado: false };
  }
}

async function abrirSessaoLogada() {
  if (HEADLESS) {
    log('🕶️ Tentando login headless (invisível) ...');
    const s1 = await tentarSessao(true);
    if (s1.logado) return s1;

    log('⚠️ Login headless não confirmado — tentando janela minimizada (fora da área visível) ...');
    const s2 = await tentarSessao(false);
    if (s2.logado) return s2;

    throw new Error('Login falhou tanto headless quanto em janela minimizada.');
  }

  const s = await tentarSessao(false);
  if (!s.logado) throw new Error('Login falhou (janela minimizada).');
  return s;
}

async function executarAutomacao() {
  garantirPasta(PASTA_SAIDA);

  let browser;
  try {
    const sessao = await abrirSessaoLogada();
    browser = sessao.browser;
    const page = sessao.page;
    const gerenciadorDownloads = sessao.gerenciadorDownloads;

    let frame = await abrirDemonstrativoDeRetorno(page);

    try {
      await processarPagamento(browser, page, frame, gerenciadorDownloads);
    } catch (err) {
      log(`❌ Erro em Demonstrativo de Pagamento: ${err.message}`);
      FALHAS.push('Demonstrativo de Pagamento');
      await salvarDebug(page, 'erro_pagamento');
    }

    if (!encerrarGraciosamente) {
      frame = page.frames().find((f) => f.url().includes('pls_montarTelaDemonstrativoPagamentoNovaTela'));
      try {
        await processarAnalise(browser, page, frame, gerenciadorDownloads);
      } catch (err) {
        log(`❌ Erro em Demonstrativo de Análise: ${err.message}`);
        FALHAS.push('Demonstrativo de Análise');
        await salvarDebug(page, 'erro_analise');
      }
    }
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
  log('🚀 Iniciando automação São Francisco Vida — Demonstrativo de Pagamento e Demonstrativo de Análise');
  log(`📅 Período: ${PERIODO_DTINICIO} a ${PERIODO_DTFIM}`);
  log(`📁 Pasta de saída: ${PASTA_SAIDA}`);
  log(`🖥️ Modo: ${HEADLESS ? 'headless (com fallback minimizado)' : 'janela minimizada'}`);

  await executarAutomacao();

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
