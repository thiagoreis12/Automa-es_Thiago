/**
 * Automação Life Empresarial — Demonstrativo de Análise e Demonstrativo de Pagamento
 *
 * Portal: https://portal.lifeempresarial.com.br/PlanodeSaude/ (Tasy — mesma plataforma da São Francisco Vida)
 *
 * Frames depois de logado:
 *   pls_menuEsquerdo.jsp  (menu lateral, frame "menuLateral")
 *   paginaPrincipal       (conteúdo; a URL muda a cada consulta)
 *   Modais (download do Pagamento) entram como #divPadrao no frame index_pls.jsp, com iframe "frameModal".
 *
 * Fluxo:
 *  1. Login: tipoUsuario=P (Prestador), usuário/senha, Entrar. O portal abre um alert de resolução
 *     logo ao carregar — sem aceitar o alert o navegador headless trava.
 *  2. Contas médicas > Demonstrativo de retorno (#subItem_3_1).
 *  3. Demonstrativo de Análise (#demons_analise), mês a mês: preenche #dtInicio/#dtFinal, Consultar,
 *     e em cada linha clica no ícone "Download XML retorno" (downloadProtocolo → DownloadArquivo).
 *  4. Demonstrativo de Pagamento (#demons_pagamento), mês a mês: em cada lote clica no ícone, abre o modal
 *     com os protocolos do lote e baixa cada um.
 *  5. Arquivos zipados são extraídos (fica só o XML).
 */

const puppeteer = require('puppeteer');
const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const {
  USUARIO,
  SENHA,
  URL_LOGIN,
  MES_INICIAL,
  MES_FINAL,
  listarMesesDoPeriodo,
  PASTA_TEMP,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
} = require('./config.js');

const FALHAS = [];
const CONTAGEM = { Analise: 0, Pagamento: 0 };
let ultimoAlerta = '';
let nrSeqPrestador = '';
let encerrarGraciosamente = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function comTimeout(promise, ms, mensagem) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(mensagem || `Timeout após ${ms}ms`)), ms)),
  ]);
}

function log(msg) {
  const linha = `[${new Date().toLocaleTimeString('pt-BR')}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_life.txt'), linha + '\n');
  } catch (_) {
    // ignora erro de log
  }
}

function garantirPasta(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function resolverChrome() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean);
  return candidatos.find((c) => fs.existsSync(c));
}

async function salvarDebug(page, nome) {
  try {
    garantirPasta(PASTA_DEBUG);
    const arquivo = path.join(PASTA_DEBUG, `${String(nome).replace(/[\\/:*?"<>|]/g, '_')}_${Date.now()}.png`);
    await page.screenshot({ path: arquivo, fullPage: true, timeout: 10000 }).catch(() => {});
    log(`🩺 Debug salvo: ${arquivo}`);
  } catch (err) {
    log(`⚠️ Falha ao salvar debug "${nome}": ${err.message}`);
  }
}

function arquivoJaBaixado(pasta, nome) {
  if (isForceRedownload()) return false;
  return fs.existsSync(path.join(pasta, nome));
}

// Salva o arquivo baixado como XML na pasta final (extrai se vier zipado).
function salvarDownload(caminho, pastaDestino, nomeFinal) {
  garantirPasta(pastaDestino);
  const salvos = [];
  const buf = fs.readFileSync(caminho);
  if (buf.slice(0, 2).toString() === 'PK') {
    const entradas = new AdmZip(buf).getEntries().filter((e) => !e.isDirectory);
    entradas.forEach((e, i) => {
      const nome = entradas.length > 1 ? nomeFinal.replace(/\.xml$/i, `_${i + 1}.xml`) : nomeFinal;
      const destino = path.join(pastaDestino, nome);
      fs.writeFileSync(destino, e.getData());
      salvos.push(destino);
    });
  } else {
    const destino = path.join(pastaDestino, nomeFinal);
    fs.writeFileSync(destino, buf);
    salvos.push(destino);
  }
  fs.unlinkSync(caminho);
  return salvos;
}

// ---------- Downloads via CDP (nível browser) ----------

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
    aguardar(timeoutMs = 60000) {
      ultimoAlerta = '';
      const espera = new Promise((resolve, reject) => {
        waiting = { resolve, reject };
        const inicio = Date.now();
        const timer = setInterval(() => {
          if (!waiting) return clearInterval(timer);
          if (ultimoAlerta) {
            clearInterval(timer);
            waiting = null;
            reject(new Error(`Portal respondeu: ${ultimoAlerta}`));
          } else if (Date.now() - inicio > timeoutMs) {
            clearInterval(timer);
            waiting = null;
            reject(new Error('Timeout aguardando conclusão do download'));
          }
        }, 300);
      });
      // Evita "unhandled rejection" quando o clique falha e ninguém chega a aguardar a espera.
      espera.catch(() => {});
      return espera;
    },
    cancelar() {
      if (!waiting) return;
      const w = waiting;
      waiting = null;
      w.reject(new Error('Espera de download cancelada'));
    },
  };
}

// ---------- Frames ----------

async function aguardarFrame(page, teste, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const frame = page.frames().find(teste);
    if (frame) return frame;
    await sleep(300);
  }
  return null;
}

const framePrincipal = (page) => page.frames().find((f) => f.name() === 'paginaPrincipal');

async function aguardarTela(page, urlContem, extra = '', timeoutMs = 45000) {
  const frame = await aguardarFrame(page, (f) => f.name() === 'paginaPrincipal' && f.url().includes(urlContem) && f.url().includes(extra), timeoutMs);
  if (!frame) throw new Error(`Tela "${urlContem}" não carregou.`);
  await frame.waitForSelector('#btnVisualizar', { timeout: timeoutMs });
  await sleep(500);
  return frame;
}

// ---------- Login ----------

async function fazerLogin(page) {
  log('🔐 Fazendo login no Portal Life Empresarial...');
  await page.goto(URL_LOGIN, { waitUntil: 'domcontentloaded', timeout: 90000 });

  const loginFrame = await aguardarFrame(page, (f) => f.url().includes('montaTelaLogin.action'), 40000);
  if (!loginFrame) throw new Error('Frame de login (montaTelaLogin.action) não apareceu.');

  // O onload da tela (verificaSelecionado) move o foco para a senha; digitar antes disso
  // mistura usuário e senha. Por isso espera o carregamento e preenche os valores direto.
  await loginFrame.waitForSelector('#tipoUsuario', { timeout: 30000 });
  await loginFrame.waitForFunction(() => document.readyState === 'complete', { timeout: 30000 });
  await sleep(1500);
  const preenchido = await loginFrame.evaluate((usuario, senha) => {
    const tipo = document.getElementById('tipoUsuario');
    tipo.value = 'P';
    if (typeof verificaTipoUsuario === 'function') verificaTipoUsuario();
    document.getElementById('nmUsuario').value = usuario;
    document.getElementById('dsSenha').value = senha;
    return tipo.value === 'P' && document.getElementById('nmUsuario').value === usuario && document.getElementById('dsSenha').value === senha;
  }, USUARIO, SENHA);
  if (!preenchido) throw new Error('Não consegui preencher o formulário de login.');
  await loginFrame.evaluate(() => document.querySelector('#btn_entrar')?.click());

  const inicio = Date.now();
  while (Date.now() - inicio < 45000) {
    if (page.frames().some((f) => f.url().includes('pls_menuEsquerdo.jsp'))) {
      log('✅ Login concluído.');
      return;
    }
    const erroTela = await loginFrame
      .evaluate(() => {
        const cab = document.getElementById('cabErro');
        if (!cab || cab.style.visibility === 'hidden') return '';
        return (document.getElementById('cabErroTA')?.value || '').trim();
      })
      .catch(() => '');
    const recusa = erroTela || (/inválid|tentativas excedido|bloquead/i.test(ultimoAlerta) ? ultimoAlerta : '');
    if (recusa) {
      await salvarDebug(page, 'login_recusado');
      const e = new Error(`Portal recusou o login: "${recusa}"`);
      e.loginRecusado = true;
      throw e;
    }
    await sleep(500);
  }
  await salvarDebug(page, 'login_falhou');
  throw new Error(`Login não confirmado a tempo.${ultimoAlerta ? ` Alerta do portal: "${ultimoAlerta}"` : ''}`);
}

async function abrirDemonstrativoDeRetorno(page) {
  const menuFrame = page.frames().find((f) => f.url().includes('pls_menuEsquerdo.jsp'));
  if (!menuFrame) throw new Error('Frame do menu lateral não encontrado.');
  await menuFrame.waitForSelector('#subItem_3_1', { timeout: 30000 });
  await sleep(1500);
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    await menuFrame.evaluate(() => {
      document.getElementById('item_3')?.click();
      document.getElementById('subItem_3_1')?.click();
    });
    try {
      return await aguardarTela(page, 'pls_montarTelaDemonstrativoPagamentoNovaTela', '', 20000);
    } catch (err) {
      if (tentativa === 3) throw err;
      log(`   ↻ Demonstrativo de retorno não abriu, clicando de novo (${tentativa}/3)...`);
    }
  }
}

async function consultarMes(page, urlTela, mes) {
  const frame = framePrincipal(page);
  await frame.evaluate((ini, fim) => {
    document.getElementById('dtInicio').value = ini;
    document.getElementById('dtFinal').value = fim;
    document.getElementById('btnVisualizar').click();
  }, mes.dtInicio, mes.dtFim);
  return aguardarTela(page, urlTela, `dtInicio=${mes.dtInicio}&dtFim=${mes.dtFim}`);
}

// ---------- Demonstrativo de Análise ----------

async function processarAnalise(page, downloads) {
  log('📄 Demonstrativo de Análise');
  await framePrincipal(page).evaluate(() => document.getElementById('demons_analise')?.click());
  const telaAnalise = await aguardarTela(page, 'pls_montarTelaDemonstrativoAnalise');
  nrSeqPrestador = await telaAnalise.evaluate(() => document.getElementById('NR_SEQ_PRESTADOR')?.value || '').catch(() => '');

  const pasta = pastaDemonstrativo('Analise');
  const vistos = new Set();

  for (const mes of listarMesesDoPeriodo()) {
    if (encerrarGraciosamente) break;
    let frame;
    try {
      frame = await consultarMes(page, 'pls_montarTelaDemonstrativoAnalise', mes);
      if (!nrSeqPrestador) {
        nrSeqPrestador = await frame.evaluate(() => document.getElementById('NR_SEQ_PRESTADOR')?.value || '').catch(() => '');
      }
    } catch (err) {
      log(`   ❌ ${mes.rotulo}: consulta falhou — ${err.message}`);
      FALHAS.push(`Análise / ${mes.rotulo}: consulta`);
      await salvarDebug(page, `erro_analise_${mes.rotulo}`);
      continue;
    }

    const linhas = await frame.evaluate(() =>
      [...document.querySelectorAll('img[src*="enviado.png"]')].map((img, indice) => {
        const onclick = img.closest('a')?.getAttribute('onclick') || '';
        const m = /downloadProtocolo\(\s*'?(\d+)'?\s*,\s*'?(\d+)'?/.exec(onclick);
        const tds = [...(img.closest('tr')?.querySelectorAll('td') || [])].map((t) => t.textContent.trim());
        return { indice, protocolo: m ? m[2] : tds[2] || '', competencia: tds[4] || '', status: tds[9] || '' };
      })
    );
    log(`   ${mes.rotulo}: ${linhas.length} protocolo(s)`);

    for (const linha of linhas) {
      if (encerrarGraciosamente) break;
      if (linha.protocolo && vistos.has(linha.protocolo)) continue;
      const comp = (linha.competencia || mes.rotulo).replace('/', '-');
      const nome = `${comp}_prot${linha.protocolo}.xml`;
      if (arquivoJaBaixado(pasta, nome)) {
        log(`   ⏭️ Protocolo ${linha.protocolo}: já baixado.`);
        continue;
      }
      try {
        const espera = downloads.aguardar(90000);
        try {
          await frame.evaluate((i) => document.querySelectorAll('img[src*="enviado.png"]')[i].closest('a').click(), linha.indice);
        } catch (err) {
          downloads.cancelar();
          throw err;
        }
        const arquivo = await espera;
        for (const f of salvarDownload(arquivo, pasta, nome)) {
          log(`   ✅ Arquivo salvo: ${f}`);
          CONTAGEM.Analise++;
        }
        if (linha.protocolo) vistos.add(linha.protocolo);
      } catch (err) {
        log(`   ❌ Protocolo ${linha.protocolo}: ${err.message}`);
        FALHAS.push(`Análise / protocolo ${linha.protocolo}: ${err.message}`);
        await salvarDebug(page, `erro_analise_prot_${linha.protocolo}`);
      }
      await sleep(800);
    }
  }
}

// ---------- Demonstrativo de Pagamento ----------

async function processarPagamento(page, downloads) {
  log('💰 Demonstrativo de Pagamento');
  await framePrincipal(page).evaluate(() => document.getElementById('demons_pagamento')?.click());
  await aguardarTela(page, 'pls_montarTelaDemonstrativoPagamentoNovaTela');

  const pasta = pastaDemonstrativo('Pagamento');
  const vistos = new Set();

  for (const mes of listarMesesDoPeriodo()) {
    if (encerrarGraciosamente) break;
    let frame;
    try {
      frame = await consultarMes(page, 'pls_montarTelaDemonstrativoPagamentoNovaTela', mes);
    } catch (err) {
      log(`   ❌ ${mes.rotulo}: consulta falhou — ${err.message}`);
      FALHAS.push(`Pagamento / ${mes.rotulo}: consulta`);
      await salvarDebug(page, `erro_pagamento_${mes.rotulo}`);
      continue;
    }

    const lotes = await frame.evaluate(() =>
      [...document.querySelectorAll('img[src*="enviado.png"]')].map((img, indice) => {
        const tds = [...(img.closest('tr')?.querySelectorAll('td') || [])].map((t) => t.textContent.trim());
        return { indice, lote: tds[1] || '', competencia: tds[2] || '', dtPagamento: tds[5] || '', valor: tds[6] || '' };
      })
    );
    log(`   ${mes.rotulo}: ${lotes.length} lote(s)`);

    for (const lote of lotes) {
      if (encerrarGraciosamente) break;
      if (lote.lote && vistos.has(lote.lote)) continue;
      const controle = { abortado: false };
      try {
        const trabalho = processarLotePagamento(page, frame, lote, mes, pasta, downloads, controle);
        trabalho.catch(() => {});
        await comTimeout(trabalho, 180000, 'Timeout geral no lote.');
        if (lote.lote) vistos.add(lote.lote);
      } catch (err) {
        controle.abortado = true;
        downloads.cancelar();
        log(`   ❌ Lote ${lote.lote}: ${err.message}`);
        FALHAS.push(`Pagamento / lote ${lote.lote}: ${err.message}`);
        await salvarDebug(page, `erro_pagamento_lote_${lote.lote}`);
        await fecharModalSeAberto(page).catch(() => {});
      }
    }
  }
}

function verificarAbortado(controle) {
  if (controle?.abortado) throw new Error('Lote interrompido por timeout.');
}

async function processarLotePagamento(page, frame, lote, mes, pasta, downloads, controle) {
  await frame.evaluate((i) => document.querySelectorAll('img[src*="enviado.png"]')[i].closest('a').click(), lote.indice);
  const modal = await aguardarFrame(page, (f) => f.url().includes('DemonstrativoPagDownloadXml'), 20000);
  if (!modal) throw new Error('Modal de download não abriu.');
  await modal.waitForSelector('a[onclick*="downloadProtocolo"]', { timeout: 20000 }).catch(() => {});
  await sleep(500);

  const protocolos = await modal.evaluate(() => {
    const links = [...document.querySelectorAll('#tab-content1 a[onclick*="downloadProtocolo"]')];
    const lista = links.length ? links : [...document.querySelectorAll('a[onclick*="downloadProtocolo"]')];
    return lista
      .map((a, indice) => {
        const m = /downloadProtocolo\(\s*'?([^',]*)'?\s*,\s*'?(\d+)'?/.exec(a.getAttribute('onclick') || '');
        return m ? { indice, protocolo: m[2] } : null;
      })
      .filter(Boolean);
  });
  const m = /\d{2}\/(\d{2})\/(\d{4})/.exec(lote.competencia);
  const comp = m ? `${m[1]}-${m[2]}` : mes.rotulo.replace('/', '-');

  if (!protocolos.length) {
    verificarAbortado(controle);
    await baixarPelaAbaPagamento(modal, lote, comp, pasta, downloads, controle);
  }

  for (const prot of protocolos) {
    if (encerrarGraciosamente) break;
    verificarAbortado(controle);
    const nome = `${comp}_lote${lote.lote}_prot${prot.protocolo}.xml`;
    if (arquivoJaBaixado(pasta, nome)) {
      log(`   ⏭️ Lote ${lote.lote} / protocolo ${prot.protocolo}: já baixado.`);
      continue;
    }
    const espera = downloads.aguardar(90000);
    try {
      await modal.evaluate((i) => {
        const links = [...document.querySelectorAll('#tab-content1 a[onclick*="downloadProtocolo"]')];
        const lista = links.length ? links : [...document.querySelectorAll('a[onclick*="downloadProtocolo"]')];
        lista[i].click();
      }, prot.indice);
    } catch (err) {
      downloads.cancelar();
      throw err;
    }
    const arquivo = await espera;
    verificarAbortado(controle);
    for (const f of salvarDownload(arquivo, pasta, nome)) {
      log(`   ✅ Arquivo salvo: ${f}`);
      CONTAGEM.Pagamento++;
    }
    await sleep(600);
  }
  verificarAbortado(controle);
  await fecharModal(page);
}

// Aba "Pagamento" do modal: baixa o demonstrativo pela data de pagamento do lote (usada quando a aba
// "Individual" vem "Sem registros!"). Exige o código do prestador, lido na tela de Análise.
async function baixarPelaAbaPagamento(modal, lote, comp, pasta, downloads, controle) {
  if (!lote.dtPagamento || !nrSeqPrestador) {
    log(`   ⚠️ Lote ${lote.lote}: sem protocolo na aba Individual e sem data de pagamento/prestador para a aba Pagamento.`);
    FALHAS.push(`Pagamento / lote ${lote.lote}: sem data de pagamento ou código do prestador para a aba Pagamento`);
    return;
  }
  const nome = `${comp}_lote${lote.lote}_pagamento.xml`;
  if (arquivoJaBaixado(pasta, nome)) {
    log(`   ⏭️ Lote ${lote.lote}: já baixado.`);
    return;
  }
  const espera = downloads.aguardar(90000);
  try {
    try {
      await modal.evaluate((seq, data) => {
        document.getElementById('tab_2')?.click();
        document.getElementById('NR_SEQ_PRESTADOR').value = seq;
        document.getElementById('dtInicio').value = data;
        document.getElementById('dataPag').checked = true;
        document.querySelector('#tab-content2 input[type=button][value=Download]').click();
      }, nrSeqPrestador, lote.dtPagamento);
    } catch (err) {
      downloads.cancelar();
      throw err;
    }
    const arquivo = await espera;
    verificarAbortado(controle);
    for (const f of salvarDownload(arquivo, pasta, nome)) {
      log(`   ✅ Arquivo salvo: ${f}`);
      CONTAGEM.Pagamento++;
    }
  } catch (err) {
    if (/Não existem demonstrativos/i.test(err.message)) {
      log(`   ℹ️ Lote ${lote.lote} (pago em ${lote.dtPagamento}, ${lote.valor || 'sem valor'}): portal informa que não há demonstrativo liberado.`);
    } else {
      throw err;
    }
  }
}

async function fecharModal(page) {
  for (const f of page.frames()) {
    const fechou = await f.evaluate(() => {
      const div = document.getElementById('divPadrao');
      const btn = document.getElementById('fechar');
      if (div && div.style.display !== 'none' && btn) { btn.click(); return true; }
      return false;
    }).catch(() => false);
    if (fechou) break;
  }
  await sleep(600);
}

async function fecharModalSeAberto(page) {
  await fecharModal(page);
}

// ---------- Browser / execução ----------

async function criarBrowser(headless) {
  // Sem --window-size o headless informa tela 800x600 e o portal abre um alert de resolução no meio do login.
  const args = ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=pt-BR', '--window-size=1600,1000'];
  if (!headless) args.push('--start-minimized', '--window-position=-32000,-32000');

  const browser = await puppeteer.launch({
    headless: headless ? true : false,
    executablePath: resolverChrome(),
    acceptInsecureCerts: true,
    protocolTimeout: 120000,
    args,
    defaultViewport: { width: 1600, height: 1000 },
  });

  garantirPasta(PASTA_TEMP);
  const browserClient = await browser.target().createCDPSession();
  await browserClient.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: PASTA_TEMP, eventsEnabled: true });
  const downloads = criarGerenciadorDownloads(browserClient);

  // A aba inicial do Chrome headless fica em branco neste portal; numa aba nova o login funciona.
  const page = await browser.newPage();
  page.setDefaultTimeout(60000);
  page.on('dialog', async (d) => {
    const msg = d.message();
    if (!/resolução/i.test(msg)) {
      ultimoAlerta = msg;
      log(`   ℹ️ Alerta do portal: ${msg}`);
    }
    await d.accept().catch(() => {});
  });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });
  return { browser, page, downloads };
}

async function tentarSessao(headless) {
  const sessao = await criarBrowser(headless);
  try {
    await fazerLogin(sessao.page);
    return sessao;
  } catch (err) {
    log(`  (${headless ? 'headless' : 'minimizado'}) login falhou: ${err.message}`);
    await sessao.browser.close().catch(() => {});
    // Senha recusada não é problema de modo do navegador; tentar de novo só aproxima o bloqueio da conta.
    if (err.loginRecusado) throw err;
    return null;
  }
}

async function abrirSessaoLogada() {
  if (HEADLESS) {
    const s1 = await tentarSessao(true);
    if (s1) return s1;
    log('⚠️ Login headless não confirmado — tentando janela minimizada (fora da área visível) ...');
  }
  const s2 = await tentarSessao(false);
  if (s2) return s2;
  throw new Error('Login falhou.');
}

async function sair(page) {
  const menu = page.frames().find((f) => f.url().includes('pls_menuEsquerdo.jsp'));
  if (menu) await menu.evaluate(() => document.getElementById('item_11')?.click()).catch(() => {});
  await sleep(1500);
}

async function executarAutomacao() {
  let browser;
  try {
    const sessao = await abrirSessaoLogada();
    browser = sessao.browser;
    const { page, downloads } = sessao;

    await abrirDemonstrativoDeRetorno(page);

    try {
      await processarAnalise(page, downloads);
    } catch (err) {
      log(`❌ Erro em Demonstrativo de Análise: ${err.message}`);
      FALHAS.push('Demonstrativo de Análise');
      await salvarDebug(page, 'erro_analise');
    }

    if (!encerrarGraciosamente) {
      try {
        await processarPagamento(page, downloads);
      } catch (err) {
        log(`❌ Erro em Demonstrativo de Pagamento: ${err.message}`);
        FALHAS.push('Demonstrativo de Pagamento');
        await salvarDebug(page, 'erro_pagamento');
      }
    }
    await sair(page);
  } finally {
    if (browser) await comTimeout(browser.close(), 15000, 'close').catch(() => browser.process()?.kill());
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
  const mm = (m) => `${String(m.mm).padStart(2, '0')}/${m.yyyy}`;
  log('🚀 Iniciando automação Life Empresarial — Demonstrativo de Análise e Demonstrativo de Pagamento');
  log(`📅 Período: ${mm(MES_INICIAL)} a ${mm(MES_FINAL)} (mês a mês)`);
  log(`📁 Pasta Análise: ${pastaDemonstrativo('Analise')}`);
  log(`📁 Pasta Pagamento: ${pastaDemonstrativo('Pagamento')}`);
  log(`🖥️ Modo: ${HEADLESS ? 'headless (com fallback minimizado)' : 'janela minimizada'}`);

  await executarAutomacao();

  log('');
  log(`📊 Baixados: ${CONTAGEM.Analise} Demonstrativo(s) de Análise, ${CONTAGEM.Pagamento} Demonstrativo(s) de Pagamento`);
  if (FALHAS.length > 0) {
    log(`⚠️ ${FALHAS.length} falha(s) registrada(s):`);
    FALHAS.forEach((f) => log(`   - ${f}`));
    process.exitCode = 1;
  } else {
    log('✅ Automação concluída sem falhas registradas.');
  }
  process.exit();
})().catch((err) => {
  log(`❌ Erro não tratado: ${err.message}`);
  console.error(err);
  process.exit(1);
});
