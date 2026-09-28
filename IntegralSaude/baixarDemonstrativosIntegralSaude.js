/**
 * Automação Integral Saúde — Demonstrativo de Pagamento e Demonstrativo de
 * Análise de Conta Médica (área Credenciado)
 *
 * Portal: https://www.integralsaude.com.br/seucanal/credenciado/
 *
 * Fluxo:
 *  1. Fecha propagandas na home, abre o drop "Seu Canal" e clica em "Credenciado"
 *     (na prática basta navegar direto pra .../seucanal/credenciado/)
 *  2. Login (#IdCredenciado, #senha, #BtnEntrar)
 *  3. Fecha o banner/slider de calendário e propagandas se aparecerem
 *  4. Para cada mês (MM/AAAA) e cada tipo de demonstrativo (Pagamento e Análise de
 *     Conta Médica): navega DIRETO pela URL da página de impressão
 *     (`DemonstPgto.asp?panomes=AAAAMM&IdCredenciado=022411` ou
 *     `DemonstAnContaMed.asp?panomes=AAAAMM&IdCredenciado=022411`) — o <select>
 *     do site só mostra os últimos 2 meses, mas o servidor aceita qualquer mês
 *     direto pela URL (confirmado ao vivo, testado até 01/2023). Isso evita ter
 *     que clicar no dropdown/Imprimir e lidar com a nova aba + diálogo de
 *     impressão do Chrome.
 *  5. Em vez de clicar no link "Imprimir página" (que chama `window.print()` —
 *     diálogo nativo do Chrome, não controlável de forma confiável), gera o PDF
 *     da página já carregada diretamente com `page.pdf()` (mesma técnica usada
 *     no Caberj). Não existe opção de XML nesse portal (confirmado por inspeção).
 *  6. Detecção de "sem demonstrativo":
 *     - Pagamento: mês sem dado devolve só o título (~38 caracteres).
 *     - Análise de Conta: mês sem dado / fora do range devolve uma página de erro
 *       500 genérica ("Servidor em manutenção").
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real minimizada (fora da área visível).
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const { LOGIN, SENHA, URL_BASE, ID_CREDENCIADO, MESES, PASTA_SAIDA, PASTA_DEBUG, HEADLESS, pastaDemonstrativo, detectarClinica } = require('./config.js');

const FALHAS = [];
let encerrarGraciosamente = false;

const TIPOS_DEMONSTRATIVO = [
  {
    id: 'Pagamento',
    urlPrint: (panomes) =>
      `${URL_BASE}/seucanal/credenciado/painel/DemonstrativoPagamento/DemonstPgto.asp?panomes=${panomes}&IdCredenciado=${ID_CREDENCIADO}`,
    semDemonstrativo: (conteudo) => conteudo.length <= 60,
  },
  {
    id: 'AnaliseConta',
    urlPrint: (panomes) =>
      `${URL_BASE}/seucanal/credenciado/painel/DemonstrativoPagamentoAnalitico/DemonstAnContaMed.asp?panomes=${panomes}&IdCredenciado=${ID_CREDENCIADO}`,
    semDemonstrativo: (conteudo) => /servidor em manuten[cç][aã]o|erro\s*500/i.test(conteudo) || conteudo.length <= 200,
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const linha = `[${hora}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_integralsaude.txt'), linha + '\n');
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

function arquivoJaBaixado(pasta, prefixo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

// ---------- Login ----------

async function fecharPropagandas(page) {
  await page
    .evaluate(() => {
      document.querySelectorAll('img[src*="botaofechar"]').forEach((el) => el.click());
    })
    .catch(() => {});
}

async function aguardarLoginConcluido(page, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    let estado;
    try {
      estado = await page.evaluate(() => {
        const mensagemErro = [...document.querySelectorAll('p, span, div, li')]
          .filter((el) => el.children.length === 0 && el.offsetParent !== null)
          .map((el) => (el.textContent || '').trim())
          .find((t) => /senha inv[aá]lida|credenciado inv[aá]lido|usu[aá]rio ou senha|acesso negado|n[aã]o encontrado/i.test(t));
        const logado = /painel\/index\.asp/i.test(location.href) || !document.querySelector('#IdCredenciado');
        return { erro: !!mensagemErro, mensagemErro: mensagemErro || '', logado };
      });
    } catch (err) {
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
  throw new Error('Login não confirmado a tempo.');
}

async function fazerLogin(page) {
  log('🔐 Fazendo login no Portal Integral Saúde (Credenciado) ...');
  await page.goto(`${URL_BASE}/seucanal/credenciado/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await fecharPropagandas(page);

  await page.waitForSelector('#IdCredenciado', { timeout: 20000 });
  await page.click('#IdCredenciado', { clickCount: 3 });
  await page.type('#IdCredenciado', LOGIN, { delay: 25 });
  await page.click('#senha', { clickCount: 3 });
  await page.type('#senha', SENHA, { delay: 25 });

  await page.evaluate(() => document.querySelector('#BtnEntrar')?.click());
  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);

  // Fecha o slider de calendário e eventuais propagandas pós-login.
  await page
    .evaluate(() => document.querySelector('.close[onclick*="closeSliderBanners"]')?.click())
    .catch(() => {});
  await sleep(400);
  await fecharPropagandas(page);
  await sleep(400);
}

// ---------- Demonstrativos (via URL direta + PDF) ----------

async function baixarDemonstrativoMes(page, tipo, mes) {
  const pastaTipo = pastaDemonstrativo(tipo.id);
  const prefixo = `${mes.label}_`;
  if (arquivoJaBaixado(pastaTipo, prefixo)) {
    log(`⏭️ ${tipo.id} / ${mes.label}: já baixado.`);
    return;
  }

  const url = tipo.urlPrint(mes.panomes);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1200);

  const conteudo = await page.evaluate(() => (document.body.innerText || '').trim());

  if (tipo.semDemonstrativo(conteudo)) {
    log(`ℹ️ ${tipo.id} / ${mes.label}: sem demonstrativo nesse mês.`);
    return;
  }

  garantirPasta(pastaTipo);
  const destino = path.join(pastaTipo, `${prefixo}demonstrativo.pdf`);
  await page.pdf({
    path: destino,
    format: 'A4',
    landscape: true,
    printBackground: true,
    margin: { top: '10mm', right: '8mm', bottom: '10mm', left: '8mm' },
  });
  log(`✅ Salvo: ${destino}`);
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
  const page = (await browser.pages())[0] || (await browser.newPage());
  page.setDefaultTimeout(60000);
  await aplicarStealth(page);
  return { browser, page };
}

async function tentarSessao(headless) {
  const { browser, page } = await criarBrowser(headless);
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
  log(`📅 ${MESES.length} mês(es) a processar: ${MESES[0]?.label} a ${MESES[MESES.length - 1]?.label}`);

  let browser;
  try {
    const sessao = await abrirSessaoLogada();
    browser = sessao.browser;
    const page = sessao.page;

    for (const tipo of TIPOS_DEMONSTRATIVO) {
      if (encerrarGraciosamente) break;
      log('');
      log(`########## ${tipo.id} ##########`);

      for (const mes of MESES) {
        if (encerrarGraciosamente) break;
        try {
          await baixarDemonstrativoMes(page, tipo, mes);
        } catch (err) {
          log(`❌ Erro em ${tipo.id} / ${mes.label}: ${err.message}`);
          FALHAS.push(`${tipo.id} / ${mes.label}`);
          await salvarDebug(page, `erro_${tipo.id}_${mes.label}`);
        }
        await sleep(400);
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
  log('🚀 Iniciando automação Integral Saúde — Demonstrativo de Pagamento e Análise de Conta Médica');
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
