/**
 * Automação Unimed SJC — Demonstrativo de Pagamento (CSV, Detalhado, Resumido)
 *
 * Portal: https://portaldoprestador.unimedsjc.coop.br/portal/home (TOTVS Fluig, login CAS)
 *
 * Fluxo:
 *  1. Login CAS (#username, #password, #submitLogin em j_security_check). Falha
 *     mostra "Usuário ou senha inválidos" na página.
 *  2. Popup de treinamento e avisos: fecham no mesmo botão "×" genérico
 *     (span[aria-hidden="true"] com texto "×") — sempre checando visibilidade.
 *  3. Navega para /demonstrativo-pagamento. Seleciona o ano no <select
 *     data-filter-year>. A grade lista TODOS os documentos do ano (sem filtro de
 *     mês no portal) — filtra localmente pelo período configurado.
 *  4. Cada documento é um <div class="panel-heading" data-payment-selected="ID">
 *     com Competência/Documento/Data de Crédito/Valor. Clicar nele expande e
 *     revela 3 botões de download (mesmo data-payment-id do item):
 *       - data-create-report="database"   -> CSV
 *       - data-create-report="analytical" -> Detalhado
 *       - data-create-report="synthetic"  -> Resumido
 *     Baixa os 3, um de cada vez (download via CDP Browser.setDownloadBehavior).
 *  5. Idempotência: pula documento+tipo já baixado (arquivo com o prefixo já existe).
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
  URL_HOME,
  URL_DEMONSTRATIVO,
  MES_FINAL,
  MES_INICIAL,
  mesDentroDoPeriodo,
  anosDoPeriodo,
  PASTA_SAIDA,
  PASTA_TEMP,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
  detectarClinica,
} = require('./config.js');

const FALHAS = [];
let encerrarGraciosamente = false;

const TIPOS_RELATORIO = [
  { chave: 'database', rotulo: 'CSV' },
  { chave: 'analytical', rotulo: 'Detalhado' },
  { chave: 'synthetic', rotulo: 'Resumido' },
];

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
    fs.appendFileSync(path.join(__dirname, 'log_unimedsjc.txt'), linha + '\n');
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

async function fecharPopupsGenericos(page) {
  // Botões de fechar (treinamento, avisos) são todos o mesmo padrão: um
  // span[aria-hidden="true"] com texto "×" — só clica nos VISÍVEIS.
  await comTimeout(
    page.evaluate(() => {
      const spans = [...document.querySelectorAll('span[aria-hidden="true"]')].filter(
        (s) => s.textContent.trim() === '×' && s.offsetParent !== null
      );
      let fechados = 0;
      for (const span of spans) {
        const clicavel = span.closest('button, a, [role="button"]') || span;
        try {
          clicavel.click();
          fechados++;
        } catch (_) {
          /* ignora */
        }
      }
      return fechados;
    }),
    10000,
    'Timeout fechando popups genéricos.'
  ).catch(() => 0);
  await sleep(500);
}

async function aguardarLoginConcluido(page, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    let estado;
    try {
      estado = await page.evaluate(() => {
        const erroTexto = /usu[aá]rio ou senha inv[aá]lidos/i.test(document.body?.innerText || '')
          ? document.body.innerText.slice(0, 200)
          : '';
        const logado = !document.querySelector('#username') && !/j_security_check/i.test(location.href);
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
  log('🔐 Fazendo login no Portal Unimed SJC...');
  await page.goto(URL_HOME, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#username', { timeout: 20000 });

  await page.click('#username', { clickCount: 3 });
  await page.type('#username', USUARIO, { delay: 25 });
  await page.click('#password', { clickCount: 3 });
  await page.type('#password', SENHA, { delay: 25 });

  await Promise.all([
    page.click('#submitLogin'),
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}),
  ]);
  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);

  await sleep(1000);
  await fecharPopupsGenericos(page);
}

// ---------- Ano / lista de documentos ----------

async function selecionarAno(page, ano) {
  const ok = await comTimeout(
    page.evaluate((anoStr) => {
      const sel = document.querySelector('select[data-filter-year]');
      if (!sel) return false;
      sel.value = anoStr;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, String(ano)),
    15000,
    'Timeout selecionando o ano.'
  );
  if (!ok) throw new Error(`Seletor de ano não encontrado (esperado esse ano: ${ano}).`);
  await sleep(2500);
}

async function listarDocumentos(page) {
  return comTimeout(
    page.evaluate(() => {
      return [...document.querySelectorAll('.panel-heading[data-payment-selected]')].map((el) => {
        const competencia = el.querySelector('.item-comp strong')?.textContent.trim() || '';
        const documento = el.querySelector('.item-doc strong')?.textContent.trim() || el.getAttribute('data-payment-selected');
        const dataCredito = el.querySelector('.item-cred strong')?.textContent.trim() || '';
        return {
          paymentId: el.getAttribute('data-payment-selected'),
          competencia,
          documento,
          dataCredito,
        };
      });
    }),
    15000,
    'Timeout lendo a lista de documentos.'
  );
}

function parseCompetencia(texto) {
  const m = /^(\d{2})\/(\d{4})/.exec((texto || '').trim());
  if (!m) return null;
  return { mm: Number(m[1]), yyyy: Number(m[2]) };
}

// ---------- Download dos 3 relatórios de um documento ----------

async function baixarRelatorio(page, gerenciadorDownloads, paymentId, tipo, destinoFinal) {
  const seletor = `button[data-payment-id="${paymentId}"][data-create-report="${tipo.chave}"]`;
  const existeBotao = await comTimeout(
    page.evaluate((sel) => !!document.querySelector(sel), seletor),
    10000,
    'Timeout checando botão de relatório.'
  );
  if (!existeBotao) throw new Error(`Botão "${tipo.rotulo}" não encontrado para o documento ${paymentId}.`);

  const esperaDownload = gerenciadorDownloads.aguardar(30000);
  await comTimeout(
    page.evaluate((sel) => document.querySelector(sel)?.click(), seletor),
    10000,
    `Timeout clicando no botão "${tipo.rotulo}".`
  );
  const caminhoTemp = await esperaDownload;

  const ext = path.extname(caminhoTemp) || '.csv';
  garantirPasta(path.dirname(destinoFinal));
  fs.renameSync(caminhoTemp, `${destinoFinal}${ext}`);
  log(`   ✅ ${tipo.rotulo} salvo: ${path.basename(destinoFinal)}${ext}`);
}

async function processarDocumento(page, gerenciadorDownloads, pastaTipo, doc) {
  const comp = parseCompetencia(doc.competencia);
  if (!comp) {
    log(`   ⚠️ Competência não reconhecida ("${doc.competencia}") — pulando documento ${doc.documento}.`);
    return;
  }
  if (!mesDentroDoPeriodo(comp.mm, comp.yyyy)) return;

  const mesPad = String(comp.mm).padStart(2, '0');
  const prefixoBase = `${comp.yyyy}-${mesPad}_doc${sanitizeNome(doc.documento)}`;

  const faltantes = TIPOS_RELATORIO.filter(
    (tipo) => !arquivoJaBaixado(path.join(pastaTipo, tipo.rotulo), `${prefixoBase}_${tipo.rotulo}`)
  );
  if (faltantes.length === 0) {
    log(`   ⏭️ ${mesPad}/${comp.yyyy} doc ${doc.documento}: já baixado (3/3).`);
    return;
  }

  // Expande o painel do documento (revela os botões de download).
  await comTimeout(
    page.evaluate((id) => {
      document.querySelector(`.panel-heading[data-payment-selected="${id}"]`)?.click();
    }, doc.paymentId),
    10000,
    'Timeout expandindo o painel do documento.'
  );
  await sleep(1200);

  for (const tipo of faltantes) {
    if (encerrarGraciosamente) break;
    const destinoFinal = path.join(pastaTipo, tipo.rotulo, `${prefixoBase}_${tipo.rotulo}`);
    try {
      await comTimeout(
        baixarRelatorio(page, gerenciadorDownloads, doc.paymentId, tipo, destinoFinal),
        45000,
        `Timeout geral baixando "${tipo.rotulo}" (trava não coberta pelos timeouts internos).`
      );
    } catch (err) {
      log(`   ❌ Erro baixando ${tipo.rotulo} — doc ${doc.documento} (${mesPad}/${comp.yyyy}): ${err.message}`);
      FALHAS.push(`${tipo.rotulo} / doc ${doc.documento} / ${mesPad}/${comp.yyyy}`);
    }
    await sleep(500);
  }
}

async function processarAno(page, gerenciadorDownloads, ano) {
  log(`📅 Ano ${ano}...`);
  await selecionarAno(page, ano);

  const documentos = await listarDocumentos(page);
  log(`   ${documentos.length} documento(s) encontrado(s) no ano.`);

  const pastaTipo = pastaDemonstrativo();
  for (const doc of documentos) {
    if (encerrarGraciosamente) break;
    try {
      await comTimeout(
        processarDocumento(page, gerenciadorDownloads, pastaTipo, doc),
        150000,
        'Timeout geral processando o documento (trava não coberta pelos timeouts internos).'
      );
    } catch (err) {
      log(`   ❌ Erro no documento ${doc.documento}: ${err.message}`);
      FALHAS.push(`Documento ${doc.documento} (${doc.competencia})`);
      await salvarDebug(page, `erro_documento_${sanitizeNome(doc.documento)}`);
    }
  }
}

// ---------- Navegação (SPA — precisa clicar no link, não navegar direto por URL) ----------

async function abrirDemonstrativoDePagamento(page) {
  if (!/\/home$|\/p\/usjc\/home/i.test(page.url())) {
    await page.goto(URL_HOME, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(1000);
    await fecharPopupsGenericos(page);
  }

  const clicou = await comTimeout(
    page.evaluate(() => {
      const link = [...document.querySelectorAll('a[href="/demonstrativo-pagamento"], a[href*="demonstrativo-pagamento"]')][0];
      if (!link) return false;
      link.click();
      return true;
    }),
    10000,
    'Timeout clicando no link Demonstrativo de Pagamento.'
  );
  if (!clicou) throw new Error('Link "DEMONSTRATIVO DE PAGAMENTO" não encontrado na home.');

  const apareceu = await esperarSeletorAno(page, 20000);
  if (!apareceu) throw new Error('Tela de Demonstrativo de Pagamento não carregou (seletor de ano não apareceu).');
}

async function esperarSeletorAno(page, timeoutMs) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const existe = await page.evaluate(() => !!document.querySelector('select[data-filter-year]')).catch(() => false);
    if (existe) return true;
    await sleep(400);
  }
  return false;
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

    // SPA (TOTVS Fluig): navegar direto pra URL da rota dá 404 — precisa clicar
    // no link real a partir da home pra o roteador client-side funcionar.
    await abrirDemonstrativoDePagamento(page);
    await sleep(1500);
    await fecharPopupsGenericos(page);

    const anos = anosDoPeriodo();
    for (const ano of anos) {
      if (encerrarGraciosamente) break;
      try {
        await processarAno(page, gerenciadorDownloads, ano);
      } catch (err) {
        log(`❌ Erro no ano ${ano}: ${err.message}`);
        FALHAS.push(`Ano ${ano}`);
        await salvarDebug(page, `erro_ano_${ano}`);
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
  log('🚀 Iniciando automação Unimed SJC — Demonstrativo de Pagamento (CSV, Detalhado, Resumido)');
  log(`📅 Período: ${String(MES_INICIAL.mm).padStart(2, '0')}/${MES_INICIAL.yyyy} a ${String(MES_FINAL.mm).padStart(2, '0')}/${MES_FINAL.yyyy}`);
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
