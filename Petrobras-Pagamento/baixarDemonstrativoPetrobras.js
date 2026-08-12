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
 *     - Clica em "XML Demonstrativo de Pagamento" e baixa
 *     - Volta pelo HISTÓRICO DO NAVEGADOR (page.goBack) — não pelo link "Voltar" da
 *       página, que reseta pro formulário de busca. Assim a lista já buscada
 *       continua disponível pro próximo item, sem refazer a busca inteira.
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real do Chrome minimizada (fora da área visível).
 *
 * Script independente — não altera as outras automações.
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const {
  detectarClinica,
  getPastaSaida,
  USUARIO,
  SENHA,
  URL_LOGIN,
  PERIODOS_DISPONIVEIS,
  DATA_INICIAL,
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

function arquivoJaBaixado(pasta, periodoLabel, indice) {
  if (!fs.existsSync(pasta)) return false;
  const prefixo = prefixoArquivo(periodoLabel, indice);
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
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

async function abrirDemonstrativoTiss(page) {
  log('📂 Abrindo "Extrato" ...');
  const clicouExtrato = await page.evaluate(() => {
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

async function tentarVoltarParaLista(page) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    await page.goBack({ waitUntil: 'networkidle2', timeout: 20000 }).catch(() => {});
    await sleep(500);
    const total = await contarLinhasResultado(page);
    if (total > 0) return true;
  }
  return false;
}

async function baixarTodosDemonstrativos(page, pastaDownload, periodoLabel, dias) {
  let total = await contarLinhasResultado(page);
  log(`📊 ${total} demonstrativo(s) encontrado(s) para o período (${periodoLabel}).`);
  if (total === 0) return;

  for (let i = 0; i < total; i++) {
    if (encerrarGraciosamente) return;

    if (arquivoJaBaixado(pastaDownload, periodoLabel, i)) {
      log(`⏭️ Demonstrativo ${i + 1}/${total} já baixado.`);
      continue;
    }

    log(`➡️ Abrindo demonstrativo ${i + 1}/${total} ...`);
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
    await sleep(1800);

    const linkXml = await page.$('a.ico-baixarXml');
    if (!linkXml) {
      await salvarDebug(page, `xml_nao_encontrado_${i + 1}`);
      log(`⚠️ Link "XML Demonstrativo de Pagamento" não encontrado no demonstrativo ${i + 1}/${total}.`);
      FALHAS.push(`demonstrativo ${i + 1} (link XML)`);
    } else {
      const arquivosAntes = listarArquivosNaPasta(pastaDownload);
      await clicarComOnclick(page, 'a.ico-baixarXml');

      const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 60000);
      if (!baixado) {
        log(`⚠️ Download não confirmado — demonstrativo ${i + 1}/${total}.`);
        FALHAS.push(`demonstrativo ${i + 1} (download)`);
      } else {
        const destino = moverArquivoFinal(baixado.caminho, pastaDownload, periodoLabel, i);
        log(`✅ Salvo: ${destino}`);
      }
    }

    const recuperou = await tentarVoltarParaLista(page);
    if (!recuperou) {
      log('⚠️ Não recuperei a lista pelo histórico do navegador — refazendo a busca do período ...');
      await abrirDemonstrativoTiss(page);
      await selecionarPeriodoEBuscar(page, dias);
      total = await contarLinhasResultado(page);
    }

    await sleep(600);
  }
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
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: pastaDownload,
  });

  return { browser, page };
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
  garantirPasta(pastaSaida);

  const dias = calcularPeriodoDias();
  const periodoLabel = `ultimos_${dias}dias`;

  let browser;
  try {
    const sessao = await abrirSessaoLogada(pastaSaida);
    browser = sessao.browser;
    const page = sessao.page;
    pastaSaida = getPastaSaida();
    garantirPasta(pastaSaida);

    await abrirDemonstrativoTiss(page);
    await selecionarPeriodoEBuscar(page, dias);
    await baixarTodosDemonstrativos(page, pastaSaida, periodoLabel, dias);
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
  log('🚀 Iniciando automação Petrobras — Demonstrativo TISS');
  log(`📁 Pasta de saída: ${getPastaSaida()}`);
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
