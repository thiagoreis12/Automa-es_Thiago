/**
 * Automação Policlin Saúde — Demonstrativo de Análise de Contas e Demonstrativo
 * de Pagamento (portal TISS GeneXus)
 *
 * Portal: https://policlinsaude.com.br/tiss/
 *
 * Fluxo:
 *  1. Login (#vTSSUSUCOD, #vTSSUSUSEN, botão BTNENTRAR) — GeneXus app faz o
 *     evento via AJAX (não navega); sucesso é confirmado pela URL mudar para
 *     htss604.aspx, falha por uma mensagem de erro no #gxErrorViewer.
 *  2. Para cada unidade (<select id="vFORCOD"> — normalmente só uma, mas o
 *     bot itera por todas as opções != "0" caso existam mais):
 *     a. Demonstrativo de Análise de Contas (htss676.aspx, acessível direto
 *        por URL): não tem filtro de data — a grade já lista um demonstrativo
 *        por Ano/Mês (histórico completo). Filtra localmente pelo período
 *        configurado (MES_INICIAL..MES_FINAL) e baixa só os que faltam.
 *     b. Demonstrativo de Pagamento (htss692.aspx): filtra mês a mês
 *        preenchendo #vMES / #vANO e clicando o refresh (#IMGREFRESH); cada
 *        linha é uma NF (identificada por RPPNUMTIT), pode ter várias por mês.
 *  3. Cada linha tem um botão "Demonstrativo formato da ANS" (ícone
 *     money_dollar, id vVISUANS_XXXX) que abre uma nova aba com o PDF no
 *     visualizador nativo do Chrome. O link é de uso único (não dá pra
 *     re-buscar a URL depois), então o download é feito clicando de verdade
 *     (via CDP Input, não .click() sintético — o visualizador não reage a
 *     clique sintético) no botão "Baixar" (cr-icon-button com
 *     iron-icon="cr:file-download" — cuidado, existe outro botão com o MESMO
 *     id="save" que é "Salvar no Google Drive", teria que ser filtrado pelo
 *     iron-icon, não pelo id) dentro do frame chrome-extension:// do
 *     visualizador (precisa atravessar shadow DOM). O download em si é
 *     capturado via CDP Browser.setDownloadBehavior (nível browser, setado uma
 *     vez) + eventos Browser.downloadWillBegin/downloadProgress.
 *  4. Paginação: botão IMGNEXT existe nas duas telas; na prática o histórico
 *     de Análise de Contas cabe todo numa página (confirmado ao vivo), mas o
 *     código trata paginação genericamente comparando os IDs de linha antes/
 *     depois do clique (se não mudou, é a última página).
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real minimizada (fora da área visível).
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const {
  USUARIO,
  SENHA,
  URL_BASE,
  URL_LOGIN,
  MES_INICIAL,
  MES_FINAL,
  mesDentroDoPeriodo,
  listarMesesDoPeriodo,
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
    fs.appendFileSync(path.join(__dirname, 'log_policlin.txt'), linha + '\n');
  } catch (_) {
    // ignora erro de log
  }
}

function garantirPasta(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

/** Chrome abre PDF no visualizador; preferência faz baixar direto (CDP captura em PASTA_TEMP). */
function configurarChromePdfDownloadExterno(userDataDir) {
  garantirPasta(path.join(userDataDir, 'Default'));
  const prefsPath = path.join(userDataDir, 'Default', 'Preferences');
  let prefs = {};
  if (fs.existsSync(prefsPath)) {
    try {
      prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
    } catch (_) {
      prefs = {};
    }
  }
  prefs.plugins = { ...(prefs.plugins || {}), always_open_pdf_externally: true };
  prefs.download = {
    ...(prefs.download || {}),
    prompt_for_download: false,
    directory_upgrade: true,
  };
  fs.writeFileSync(prefsPath, JSON.stringify(prefs), 'utf8');
}

function bufferParecePdf(buf) {
  return Buffer.isBuffer(buf) && buf.length > 100 && buf.subarray(0, 5).toString('utf8').startsWith('%PDF');
}

async function tentarBufferDeResponse(response) {
  try {
    const ct = (response.headers()['content-type'] || '').toLowerCase();
    const url = response.url().toLowerCase();
    if (!ct.includes('pdf') && !ct.includes('octet-stream') && !url.includes('.pdf')) return null;
    const buf = await response.buffer();
    return bufferParecePdf(buf) ? buf : null;
  } catch (_) {
    return null;
  }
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
    const arquivoHtml = path.join(PASTA_DEBUG, `${sanitizeNome(nome)}_${marca}.html`);
    fs.writeFileSync(arquivoHtml, await page.content(), 'utf8');
    const arquivoPng = path.join(PASTA_DEBUG, `${sanitizeNome(nome)}_${marca}.png`);
    await page.screenshot({ path: arquivoPng, fullPage: true, timeout: 10000 }).catch(() => {});
    log(`🩺 Debug salvo: ${arquivoHtml}`);
  } catch (err) {
    log(`⚠️ Falha ao salvar debug "${nome}": ${err.message}`);
  }
}

function arquivoJaBaixado(pasta, prefixo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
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

async function fecharPopupPropaganda(page) {
  await page
    .evaluate(() => {
      const el = document.getElementById('gxp0_cls');
      if (el && el.offsetParent !== null) el.click();
    })
    .catch(() => {});
}

async function aguardarLoginConcluido(page, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    let estado;
    try {
      estado = await page.evaluate(() => {
        const erroEl = document.getElementById('gxErrorViewer');
        const erroTexto = erroEl ? (erroEl.textContent || '').trim() : '';
        const logado = /htss604\.aspx/i.test(location.href) || !document.querySelector('#vTSSUSUCOD');
        return { erro: !!erroTexto, erroTexto, logado, url: location.href };
      });
    } catch (err) {
      if (/context was destroyed|navigation|detached/i.test(err.message)) {
        await sleep(500);
        continue;
      }
      throw err;
    }
    if (estado.erro) throw new Error(`Login rejeitado pelo portal: "${estado.erroTexto}"`);
    if (estado.logado) return;
    await sleep(500);
  }
  await salvarDebug(page, 'login_timeout');
  throw new Error('Login não confirmado a tempo.');
}

async function fazerLogin(page) {
  log('🔐 Fazendo login no Portal Policlin Saúde...');
  await page.goto(URL_LOGIN, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('#vTSSUSUCOD', { timeout: 20000 });
  await page.click('#vTSSUSUCOD', { clickCount: 3 });
  await page.type('#vTSSUSUCOD', USUARIO, { delay: 25 });
  await page.click('#vTSSUSUSEN', { clickCount: 3 });
  await page.type('#vTSSUSUSEN', SENHA, { delay: 25 });

  await page.evaluate(() => document.querySelector('input[name="BTNENTRAR"]')?.click());
  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);

  await sleep(600);
  await fecharPopupPropaganda(page);
  await sleep(400);
}

// ---------- Unidades ----------

async function listarUnidades(page) {
  return page.evaluate(() => {
    const sel = document.querySelector('#vFORCOD');
    if (!sel) return [];
    return [...sel.options]
      .map((o) => ({ value: o.value, nome: o.textContent.trim() }))
      .filter((o) => o.value && o.value !== '0');
  });
}

async function selecionarUnidade(page, valor) {
  await page.select('#vFORCOD', valor);
  await sleep(400);
}

// ---------- Download do PDF via popup do visualizador do Chrome ----------

async function aguardarFrameExtensao(newPage, timeoutMs = 10000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const frame = newPage.frames().find((f) => f.url().startsWith('chrome-extension://'));
    if (frame) return frame;
    await sleep(300);
  }
  return null;
}

async function aguardarBotaoDownload(extFrame, timeoutMs = 10000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const rect = await extFrame
      .evaluate(() => {
        function buscar(root) {
          const direto = root.querySelector('cr-icon-button[iron-icon="cr:file-download"]');
          if (direto) return direto;
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) {
              const achado = buscar(el.shadowRoot);
              if (achado) return achado;
            }
          }
          return null;
        }
        const el = buscar(document);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return null;
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      })
      .catch(() => null);
    if (rect) return rect;
    await sleep(300);
  }
  return null;
}

async function baixarPdfDaLinha(browser, page, elementId, destinoFinal, gerenciadorDownloads) {
  if (!isForceRedownload() && fs.existsSync(destinoFinal)) return; // idempotência extra

  const botao = await page.$(`#${elementId}`);
  if (!botao) {
    throw new Error(`Ícone "Demonstrativo formato ANS" (${elementId}) não encontrado na grade.`);
  }

  let pdfBuffer = null;
  const onResponse = async (response) => {
    if (pdfBuffer) return;
    const buf = await tentarBufferDeResponse(response);
    if (buf) pdfBuffer = buf;
  };
  page.on('response', onResponse);

  const targetPromise = new Promise((resolve) => browser.once('targetcreated', resolve));
  const downloadPromise = gerenciadorDownloads.aguardar(45000).catch(() => null);

  await comTimeout(
    botao.click(),
    20000,
    'Timeout clicando no ícone $ "Demonstrativo formato ANS" da linha.'
  );

  // 1) PDF na resposta HTTP da própria página
  for (let i = 0; i < 40 && !pdfBuffer; i++) await sleep(250);

  if (pdfBuffer) {
    page.off('response', onResponse);
    garantirPasta(path.dirname(destinoFinal));
    fs.writeFileSync(destinoFinal, pdfBuffer);
    log(`✅ Salvo (HTTP): ${destinoFinal}`);
    return;
  }

  // 2) Download direto (Chrome: always_open_pdf_externally)
  const caminhoTemp = await Promise.race([downloadPromise, sleep(8000).then(() => null)]);
  if (caminhoTemp && fs.existsSync(caminhoTemp)) {
    page.off('response', onResponse);
    garantirPasta(path.dirname(destinoFinal));
    fs.renameSync(caminhoTemp, destinoFinal);
    log(`✅ Salvo (download): ${destinoFinal}`);
    return;
  }

  const newTarget = await Promise.race([targetPromise, sleep(12000).then(() => null)]);
  page.off('response', onResponse);

  if (!newTarget) {
    await salvarDebug(page, `sem_pdf_apos_clique_${elementId}`);
    throw new Error('PDF não iniciou download nem abriu nova aba após clicar no ícone $.');
  }

  const newPage = await newTarget.page();
  if (!newPage) throw new Error('Não obteve o objeto Page da nova aba.');
  newPage.on('dialog', async (dialog) => {
    log(`⚠️ Diálogo na aba do PDF: "${dialog.message()}" — aceitando automaticamente.`);
    await dialog.accept().catch(() => {});
  });

  try {
    newPage.on('response', onResponse);
    for (let i = 0; i < 24 && !pdfBuffer; i++) await sleep(500);

    if (pdfBuffer) {
      garantirPasta(path.dirname(destinoFinal));
      fs.writeFileSync(destinoFinal, pdfBuffer);
      log(`✅ Salvo (HTTP aba PDF): ${destinoFinal}`);
      return;
    }

    const pdfUrl = newPage.url();
    if (pdfUrl.startsWith('http')) {
      const buf = await comTimeout(
        newPage.evaluate(async (url) => {
          const r = await fetch(url, { credentials: 'include' });
          if (!r.ok) return null;
          const ab = await r.arrayBuffer();
          return Array.from(new Uint8Array(ab));
        }, pdfUrl),
        30000,
        'Timeout baixando PDF pela URL da aba.'
      ).catch(() => null);
      if (buf && buf.length > 100 && String.fromCharCode(...buf.slice(0, 4)) === '%PDF') {
        garantirPasta(path.dirname(destinoFinal));
        fs.writeFileSync(destinoFinal, Buffer.from(buf));
        log(`✅ Salvo (URL aba): ${destinoFinal}`);
        return;
      }
    }

    const extFrame = await aguardarFrameExtensao(newPage, 20000);
    if (!extFrame) {
      await salvarDebug(newPage, `sem_frame_extensao_${elementId}`);
      throw new Error('Frame do visualizador de PDF (chrome-extension://) não apareceu.');
    }

    const rect = await aguardarBotaoDownload(extFrame, 25000);
    if (!rect) {
      await salvarDebug(newPage, `sem_botao_download_${elementId}`);
      throw new Error('Botão "Baixar" (cr:file-download) não apareceu no visualizador.');
    }

    await comTimeout(newPage.bringToFront(), 10000, 'Timeout dando foco na aba do PDF.');
    const esperaDownload = gerenciadorDownloads.aguardar(45000);
    await comTimeout(
      newPage.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2),
      10000,
      'Timeout clicando no botão de download.'
    );
    const caminhoViewer = await esperaDownload;

    garantirPasta(path.dirname(destinoFinal));
    fs.renameSync(caminhoViewer, destinoFinal);
    log(`✅ Salvo (visualizador): ${destinoFinal}`);
  } finally {
    newPage.off('response', onResponse);
    await comTimeout(newPage.close(), 8000, 'Timeout fechando aba do PDF.').catch(() => {});
  }
}

// ---------- Paginação genérica ----------

async function obterIdsLinhaVisuANS(page) {
  return comTimeout(
    page.evaluate(() => [...document.querySelectorAll('[id^="vVISUANS_"]')].map((b) => b.id)),
    20000,
    'Timeout lendo as linhas da grade.'
  );
}

async function avancarPagina(page) {
  const antes = await obterIdsLinhaVisuANS(page);
  await comTimeout(
    page.evaluate(() => document.querySelector('#IMGNEXT')?.click()),
    20000,
    'Timeout clicando em avançar página.'
  );
  await sleep(2500);
  const depois = await obterIdsLinhaVisuANS(page);
  const mudou = depois.length > 0 && (depois.length !== antes.length || depois[0] !== antes[0]);
  return mudou;
}

// ---------- Demonstrativo de Análise de Contas (sem filtro de data no portal) ----------

async function processarAnaliseContas(browser, page, gerenciadorDownloads, unidade) {
  log(`📄 Demonstrativo de Análise de Contas — unidade ${unidade.nome} (${unidade.value})`);
  await page.goto(URL_BASE + 'htss676.aspx', { waitUntil: 'networkidle2', timeout: 60000 });
  await selecionarUnidade(page, unidade.value);
  await comTimeout(
    page.evaluate(() => document.querySelector('#IMGREFRESH')?.click()),
    20000,
    'Timeout clicando em atualizar a grade (Análise).'
  );
  await sleep(2500);

  let pagina = 1;
  const MAX_PAGINAS = 50;
  while (pagina <= MAX_PAGINAS) {
    if (encerrarGraciosamente) break;
    const linhas = await comTimeout(
      page.evaluate(() => {
        return [...document.querySelectorAll('[id^="vVISUANS_"]')].map((btn) => {
          const row = btn.id.split('_')[1];
          const ano = document.getElementById(`span_vTSSDANANO_${row}`)?.textContent.trim() || '';
          const mes = document.getElementById(`span_vTSSDANMES_${row}`)?.textContent.trim() || '';
          return { elementId: btn.id, row, ano, mes };
        });
      }),
      20000,
      'Timeout lendo a grade de Análise de Contas.'
    );
    log(`   Página ${pagina}: ${linhas.length} demonstrativo(s) na grade.`);

    for (const linha of linhas) {
      if (encerrarGraciosamente) break;
      const ano = Number(linha.ano);
      const mes = Number(linha.mes);
      if (!ano || !mes || !mesDentroDoPeriodo(mes, ano)) continue;

      const mesPad = String(mes).padStart(2, '0');
      const pastaTipo = pastaDemonstrativo('AnaliseContas');
      const prefixo = `${ano}-${mesPad}_`;
      if (arquivoJaBaixado(pastaTipo, prefixo)) {
        log(`   ⏭️ ${ano}-${mesPad}: já baixado.`);
        continue;
      }
      const destino = path.join(pastaTipo, `${prefixo}demonstrativo.pdf`);
      try {
        await comTimeout(
          baixarPdfDaLinha(browser, page, linha.elementId, destino, gerenciadorDownloads),
          65000,
          'Timeout geral baixando o PDF (trava não coberta pelos timeouts internos).'
        );
      } catch (err) {
        log(`   ❌ Erro baixando ${ano}-${mesPad}: ${err.message}`);
        FALHAS.push(`AnaliseContas / ${unidade.nome} / ${ano}-${mesPad}`);
      }
      await sleep(500);
    }

    const avancou = await avancarPagina(page);
    if (!avancou) break;
    pagina++;
  }
}

// ---------- Demonstrativo de Pagamento (filtro mês a mês) ----------

async function processarPagamentoMes(browser, page, gerenciadorDownloads, unidade, mesInfo) {
  const mesPad = String(mesInfo.mm).padStart(2, '0');
  const labelMes = `${mesPad}/${mesInfo.yyyy}`;

  await selecionarUnidade(page, unidade.value);
  await page.click('#vMES', { clickCount: 3 });
  await page.type('#vMES', mesPad, { delay: 20 });
  await page.click('#vANO', { clickCount: 3 });
  await page.type('#vANO', String(mesInfo.yyyy), { delay: 20 });
  await sleep(200);
  await comTimeout(
    page.evaluate(() => document.querySelector('#IMGREFRESH')?.click()),
    20000,
    'Timeout clicando em atualizar a grade (Pagamento).'
  );
  await sleep(2500);

  const pastaTipo = pastaDemonstrativo('Pagamento');
  let pagina = 1;
  const MAX_PAGINAS = 50;
  let totalLinhas = 0;
  while (pagina <= MAX_PAGINAS) {
    if (encerrarGraciosamente) break;
    const linhas = await comTimeout(
      page.evaluate(() => {
        return [...document.querySelectorAll('[id^="vVISUANS_"]')].map((btn) => {
          const row = btn.id.split('_')[1];
          const numTit = document.getElementById(`span_RPPNUMTIT_${row}`)?.textContent.trim() || '';
          const numNfc = document.getElementById(`span_RPPNUMNFC_${row}`)?.textContent.trim() || '';
          const dataPg = document.getElementById(`span_RPPDATPGT_${row}`)?.textContent.trim() || '';
          return { elementId: btn.id, row, numTit, numNfc, dataPg };
        });
      }),
      20000,
      'Timeout lendo a grade de Pagamento.'
    );
    totalLinhas += linhas.length;

    for (const linha of linhas) {
      if (encerrarGraciosamente) break;
      const identificador = sanitizeNome(linha.numTit || linha.numNfc || linha.row);
      const prefixo = `${mesPad}-${mesInfo.yyyy}_${identificador}_`;
      if (arquivoJaBaixado(pastaTipo, prefixo)) {
        log(`   ⏭️ ${labelMes} NF ${identificador}: já baixado.`);
        continue;
      }
      const destino = path.join(pastaTipo, `${prefixo}demonstrativo.pdf`);
      try {
        await comTimeout(
          baixarPdfDaLinha(browser, page, linha.elementId, destino, gerenciadorDownloads),
          65000,
          'Timeout geral baixando o PDF (trava não coberta pelos timeouts internos).'
        );
      } catch (err) {
        log(`   ❌ Erro baixando ${labelMes} NF ${identificador}: ${err.message}`);
        FALHAS.push(`Pagamento / ${unidade.nome} / ${labelMes} / NF ${identificador}`);
      }
      await sleep(500);
    }

    const avancou = await avancarPagina(page);
    if (!avancou) break;
    pagina++;
  }

  if (totalLinhas === 0) {
    log(`   ℹ️ ${labelMes}: sem demonstrativo de pagamento nesse mês.`);
  }
}

async function processarPagamento(browser, page, gerenciadorDownloads, unidade) {
  log(`💰 Demonstrativo de Pagamento — unidade ${unidade.nome} (${unidade.value})`);
  const meses = listarMesesDoPeriodo();
  log(`   ${meses.length} mês(es) a processar: ${String(meses[0].mm).padStart(2, '0')}/${meses[0].yyyy} a ${String(meses[meses.length - 1].mm).padStart(2, '0')}/${meses[meses.length - 1].yyyy}`);

  for (const mesInfo of meses) {
    if (encerrarGraciosamente) break;
    await page.goto(URL_BASE + 'htss692.aspx', { waitUntil: 'networkidle2', timeout: 60000 });
    try {
      await comTimeout(
        processarPagamentoMes(browser, page, gerenciadorDownloads, unidade, mesInfo),
        150000,
        'Timeout geral processando o mês (trava não coberta pelos timeouts internos).'
      );
    } catch (err) {
      const label = `${String(mesInfo.mm).padStart(2, '0')}/${mesInfo.yyyy}`;
      log(`❌ Erro em Pagamento / ${unidade.nome} / ${label}: ${err.message}`);
      FALHAS.push(`Pagamento / ${unidade.nome} / ${label}`);
      await salvarDebug(page, `erro_pagamento_${unidade.value}_${label.replace('/', '-')}`);
    }
  }
}

// ---------- Browser / execução ----------

async function criarBrowser(headless) {
  const executablePath = resolverChrome();
  const userDataDir = path.join(PASTA_TEMP, 'chrome-policlin-profile');
  configurarChromePdfDownloadExterno(userDataDir);
  const args = ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=pt-BR'];
  if (!headless) args.push('--start-minimized', '--window-position=-32000,-32000');

  const browser = await puppeteer.launch({
    headless: headless ? 'new' : false,
    executablePath,
    userDataDir,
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
  page.on('dialog', async (dialog) => {
    log(`⚠️ Diálogo do navegador: "${dialog.message()}" — aceitando automaticamente.`);
    await dialog.accept().catch(() => {});
  });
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

    await page.goto(URL_BASE + 'htss676.aspx', { waitUntil: 'networkidle2', timeout: 60000 });
    const unidades = await listarUnidades(page);
    if (unidades.length === 0) {
      throw new Error('Nenhuma unidade encontrada no seletor #vFORCOD.');
    }
    log(`🏥 ${unidades.length} unidade(s) encontrada(s): ${unidades.map((u) => u.nome).join(', ')}`);

    for (const unidade of unidades) {
      if (encerrarGraciosamente) break;
      log('');
      log(`########## Unidade: ${unidade.nome} (${unidade.value}) ##########`);

      try {
        await processarAnaliseContas(browser, page, gerenciadorDownloads, unidade);
      } catch (err) {
        log(`❌ Erro em Análise de Contas / ${unidade.nome}: ${err.message}`);
        FALHAS.push(`AnaliseContas / ${unidade.nome}`);
        await salvarDebug(page, `erro_analisecontas_${unidade.value}`);
      }

      if (encerrarGraciosamente) break;
      try {
        await processarPagamento(browser, page, gerenciadorDownloads, unidade);
      } catch (err) {
        log(`❌ Erro em Pagamento / ${unidade.nome}: ${err.message}`);
        FALHAS.push(`Pagamento / ${unidade.nome}`);
        await salvarDebug(page, `erro_pagamento_${unidade.value}`);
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
  log('🚀 Iniciando automação Policlin Saúde — Demonstrativo de Análise de Contas e Demonstrativo de Pagamento');
  log(`📅 Período (Demonstrativo de Pagamento): ${String(MES_INICIAL.mm).padStart(2, '0')}/${MES_INICIAL.yyyy} a ${String(MES_FINAL.mm).padStart(2, '0')}/${MES_FINAL.yyyy}`);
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
