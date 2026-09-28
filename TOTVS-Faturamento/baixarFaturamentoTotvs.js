/**
 * Automação TOTVS Faturamento — Portal HAT (hat.totvs.com.br), área "Enviar
 * Faturamento" / "Lotes de faturamento" (portal autorizador Caberj / Integral
 * Saúde).
 *
 * IMPORTANTE — este robô é SOMENTE LEITURA:
 *  - NUNCA clica em "Enviar XML" (botão que efetivamente envia o lote pra
 *    operadora).
 *  - NUNCA clica em "Excluir Lote".
 *  - Só clica no ícone "Baixar XML" de cada linha (download) e nos controles de
 *    navegação/filtro (abas, busca avançada, "Carregar mais resultados").
 *
 * Fluxo:
 *  1. Login (#Username = CNPJ, #Password, botão "Entrar"). É um fluxo OIDC que
 *     redireciona por /auth-callback antes de estabilizar.
 *  2. Na primeira vez que a home carrega pode aparecer um tour ("Iniciar
 *     jornada") — o robô fecha automaticamente (marca "Não exibir nenhum tour
 *     novamente" e clica em "Fim").
 *  3. Navega até a tela de lotes clicando no link do menu lateral
 *     (`a[href="/enviar-faturamento"]`) — navegar direto pela URL não funciona
 *     porque a SPA redireciona de volta pra tela padrão num reload completo.
 *  4. A aba padrão "Lotes enviados" é a que interessa (contém os lotes já
 *     protocolados, com XML disponível pra download). A aba "Lotes não
 *     enviados / Em processamento" só tem lotes antigos travados — não é usada
 *     aqui.
 *  5. IMPORTANTE — a API do TOTVS por trás do filtro de período
 *     (`/api/healthcare/hat/v1/batchesAuthorization?...dateFrom=...&dateTo=...`)
 *     se mostrou INSTÁVEL em teste ao vivo: a mesma consulta exata, repetida
 *     sem nada mudar, às vezes devolve os lotes certos, às vezes devolve vazio
 *     e às vezes ignora o filtro e devolve a lista inteira sem filtrar (bug/
 *     instabilidade confirmada do lado do TOTVS, não do robô). Por isso, pra
 *     cada mês do período, o robô digita "MM/AAAA" na caixa de busca rápida
 *     (topo direito da tela, mesmo campo que o usuário testou manualmente),
 *     clica na lupa, e **valida** se todas as linhas retornadas realmente têm
 *     Data Protocolo dentro do mês pedido. Se vier vazio ou vier com linhas de
 *     outro mês (filtro não aplicou de verdade), tenta de novo automaticamente
 *     (até 5 vezes) antes de desistir daquele mês.
 *  6. Pra cada linha válida, clica no ícone "Baixar XML" — o portal dispara um
 *     download real de arquivo (não abre aba nova), capturado via CDP
 *     `Page.setDownloadBehavior`.
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real minimizada (fora da área visível).
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const {
  detectarClinica,
  PORTAL_CLINICA_KEY,  LOGIN,
  SENHA,
  URL_BASE,
  MES_INICIAL,
  MES_FINAL,
  MESES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  PASTA_TEMP_DOWNLOAD,
  HEADLESS,
  pastaDemonstrativo,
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
    fs.appendFileSync(path.join(__dirname, 'log_totvs.txt'), linha + '\n');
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

// ---------- Downloads (mesmo padrão do robô BNDES-FAPES) ----------

function listarArquivosNaPasta(pasta) {
  if (!fs.existsSync(pasta)) return new Set();
  return new Set(fs.readdirSync(pasta).filter((nome) => !nome.endsWith('.crdownload') && !nome.endsWith('.tmp')));
}

async function aguardarNovoDownload(pasta, arquivosAntes, timeoutMs = 30000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    await sleep(800);
    const agora = listarArquivosNaPasta(pasta);
    for (const nome of agora) {
      if (arquivosAntes.has(nome)) continue;
      const caminho = path.join(pasta, nome);
      if (!fs.existsSync(caminho)) continue;
      try {
        const s1 = fs.statSync(caminho);
        await sleep(500);
        const s2 = fs.statSync(caminho);
        if (s1.size > 0 && s1.size === s2.size) return { nome, caminho };
      } catch (_) {
        // arquivo ainda sendo escrito
      }
    }
  }
  return null;
}

function moverArquivoFinal(caminhoOrigem, pastaDestino, prefixo) {
  const ext = path.extname(caminhoOrigem) || '.xml';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(pastaDestino, `${prefixo}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaDestino, `${prefixo}${Date.now()}_${base}${ext}`);
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

function arquivoJaBaixado(pasta, prefixo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

// ---------- Login ----------

async function fecharTourSeAparecer(page) {
  const temTour = await page.evaluate(() => !!document.querySelector('#tourFinish')).catch(() => false);
  if (!temTour) return false;
  await page
    .evaluate(() => {
      const label = [...document.querySelectorAll('label')].find((l) => /não exibir nenhum tour/i.test(l.textContent || ''));
      const container = label && label.closest('po-checkbox');
      const chk = container && container.querySelector('[role="checkbox"]');
      if (chk) chk.click();
    })
    .catch(() => {});
  await sleep(300);
  await page.evaluate(() => document.querySelector('#tourFinish')?.click()).catch(() => {});
  await sleep(500);
  return true;
}

async function aguardarLoginConcluido(page, timeoutMs = 30000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    let estado;
    try {
      estado = await page.evaluate(() => {
        const mensagemErro = [...document.querySelectorAll('p, span, div, li')]
          .filter((el) => el.children.length === 0 && el.offsetParent !== null)
          .map((el) => (el.textContent || '').trim())
          .find((t) => /usu[aá]rio ou senha inv[aá]lid|credenciais inv[aá]lidas|login ou senha incorret/i.test(t));
        const logado = !document.querySelector('#Username') && !/\/Account\/Login/i.test(location.href);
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
  log('🔐 Fazendo login no Portal TOTVS HAT ...');
  await page.goto(`${URL_BASE}/`, { waitUntil: 'networkidle2', timeout: 60000 });

  await page.waitForSelector('#Username', { timeout: 20000 });
  await page.click('#Username', { clickCount: 3 });
  await page.type('#Username', LOGIN, { delay: 25 });
  await page.click('#Password', { clickCount: 3 });
  await page.type('#Password', SENHA, { delay: 25 });

  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => /entrar/i.test(b.textContent || ''));
    if (btn) btn.click();
  });
  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);

  await sleep(2000);
  for (let i = 0; i < 8; i++) {
    if (await fecharTourSeAparecer(page)) break;
    await sleep(1000);
  }
}

// ---------- Navegação até "Lotes de faturamento" ----------

async function irParaLotesDeFaturamento(page) {
  let chegou = false;
  for (let tentativa = 0; tentativa < 4 && !chegou; tentativa++) {
    await page.evaluate(() => document.querySelector('a[href="/enviar-faturamento"]')?.click());
    await sleep(3000);
    await fecharTourSeAparecer(page);
    for (let i = 0; i < 10; i++) {
      chegou = await page.evaluate(() => document.body.innerText.includes('Lotes de faturamento')).catch(() => false);
      if (chegou) break;
      await sleep(1500);
    }
  }
  if (!chegou) {
    await salvarDebug(page, 'nao_chegou_lotes');
    throw new Error('Não conseguiu chegar na tela "Lotes de faturamento" (menu lateral).');
  }
  // espera a lista real (não o "Lotes não enviados / Em processamento" residual) subir
  await sleep(3000);
}

// ---------- Leitura da tabela (sem filtro — o filtro "Busca avançada" do
// portal se mostrou instável, ver nota no cabeçalho do arquivo) ----------

function linhasComDataDaTabela(page) {
  return page.evaluate(() => {
    const tabelas = [...document.querySelectorAll('table, po-table')];
    const visivel = tabelas.find((t) => t.offsetParent !== null);
    if (!visivel) return [];
    return [...visivel.querySelectorAll('tbody tr')]
      .filter((tr) => /\b\d{8}\b/.test(tr.innerText))
      .map((tr) => {
        const texto = tr.innerText;
        const sequencial = (texto.match(/\b\d{8}\b/) || [''])[0];
        const dataMatch = texto.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
        const temIconeDownload = !!tr.querySelector('.an-download');
        return {
          sequencial,
          dataProtocolo: dataMatch ? { dd: Number(dataMatch[1]), mm: Number(dataMatch[2]), yyyy: Number(dataMatch[3]) } : null,
          temIconeDownload,
        };
      })
      .filter((linha) => linha.dataProtocolo);
  });
}

// Espera a lista inicial carregar de verdade (linhas reais aparecerem e a
// contagem se estabilizar), já que o carregamento é assíncrono e pode demorar.
async function esperarListaCarregada(page, timeoutMs = 40000) {
  const inicio = Date.now();
  let anterior = -1;
  let estavelDesde = null;
  while (Date.now() - inicio < timeoutMs) {
    await sleep(1500);
    const linhas = await linhasComDataDaTabela(page);
    if (linhas.length === anterior && linhas.length > 0) {
      if (!estavelDesde) estavelDesde = Date.now();
      if (Date.now() - estavelDesde > 2000) return linhas;
    } else {
      anterior = linhas.length;
      estavelDesde = null;
    }
  }
  return linhasComDataDaTabela(page);
}

async function digitarFiltroRapido(page, mesFiltro) {
  const input = await page.$('input[placeholder="MM/AAAA"]');
  if (!input) throw new Error('Campo de busca rápida (MM/AAAA) não encontrado.');
  await input.click({ clickCount: 3 });
  await input.type(mesFiltro, { delay: 60 });
  await page.evaluate(() => {
    const icone = document.querySelector('.an-magnifying-glass');
    const alvo = icone && (icone.closest('button, a, [role="button"], span') || icone);
    if (alvo) alvo.click();
  });
}

// Filtra pela caixa de busca rápida (MM/AAAA) e RE-TENTA se o resultado vier
// vazio ou com linhas de outro mês — a API do TOTVS por trás desse filtro é
// instável (mesma consulta, sem nada mudar, ora acerta ora erra — ver nota no
// cabeçalho do arquivo). Só desiste depois de `tentativasMax` tentativas.
async function filtrarMesComRetry(page, mes, tentativasMax = 5) {
  for (let tentativa = 1; tentativa <= tentativasMax; tentativa++) {
    if (encerrarGraciosamente) return [];
    await digitarFiltroRapido(page, mes.filtro);
    const linhas = await esperarListaCarregada(page, 20000);
    const todasDoMes = linhas.length > 0 && linhas.every((l) => l.dataProtocolo.mm === mes.mm && l.dataProtocolo.yyyy === mes.yyyy);

    if (todasDoMes) {
      log(`  ✓ Filtro ${mes.filtro} confirmado na tentativa ${tentativa}: ${linhas.length} lote(s).`);
      return linhas;
    }
    if (linhas.length > 0) {
      log(`  ⚠️ Tentativa ${tentativa}/${tentativasMax} (${mes.filtro}): filtro não aplicou direito (voltaram lotes de outro mês) — tentando de novo...`);
    } else {
      log(`  ⚠️ Tentativa ${tentativa}/${tentativasMax} (${mes.filtro}): veio vazio — tentando de novo pra confirmar (API instável)...`);
    }
    await sleep(2500);
  }
  log(`  ℹ️ ${mes.filtro}: sem lotes confirmados após ${tentativasMax} tentativas (provavelmente não há lote nesse mês).`);
  return [];
}

async function clicarCarregarMaisSeHouver(page) {
  const clicou = await page.evaluate(() => {
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /carregar mais resultados/i.test(e.textContent || ''));
    const btn = el && el.closest('button, [role="button"]');
    if (btn && !btn.disabled) {
      btn.click();
      return true;
    }
    return false;
  });
  if (clicou) await sleep(2500);
  return clicou;
}

async function baixarXmlDaLinha(page, sequencial) {
  garantirPasta(PASTA_TEMP_DOWNLOAD);
  const arquivosAntes = listarArquivosNaPasta(PASTA_TEMP_DOWNLOAD);
  const clicou = await page.evaluate((seq) => {
    const linhas = [...document.querySelectorAll('tbody tr')];
    const linha = linhas.find((tr) => tr.innerText.includes(seq));
    const icone = linha && linha.querySelector('.an-download');
    const alvo = icone && (icone.closest('button, a, [role="button"]') || icone);
    if (alvo) {
      alvo.click();
      return true;
    }
    return false;
  }, sequencial);
  if (!clicou) return null;

  const baixado = await aguardarNovoDownload(PASTA_TEMP_DOWNLOAD, arquivosAntes, 30000);
  return baixado;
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
    defaultViewport: { width: 1600, height: 1000 },
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  page.setDefaultTimeout(60000);
  await aplicarStealth(page);

  garantirPasta(PASTA_TEMP_DOWNLOAD);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: PASTA_TEMP_DOWNLOAD });

  return { browser, page };
}

async function tentarSessao(headless) {
  const { browser, page } = await criarBrowser(headless);
  try {
    await fazerLogin(page);
    await irParaLotesDeFaturamento(page);
    return { browser, page, logado: true };
  } catch (err) {
    log(`  (${headless ? 'headless' : 'minimizado'}) login/navegação falhou: ${err.message}`);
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

async function baixarLinha(page, linha, mes, pastaDestino) {
  const { sequencial, temIconeDownload } = linha;
  const prefixoArquivo = `${mes.label}_lote${sequencial}_`;
  if (arquivoJaBaixado(pastaDestino, prefixoArquivo)) {
    log(`  ⏭️ lote ${sequencial}: já baixado.`);
    return;
  }
  if (!temIconeDownload) {
    log(`  ℹ️ lote ${sequencial}: sem ícone de download (provavelmente sem XML disponível — ex.: Recurso de Glosa).`);
    return;
  }

  try {
    const baixado = await baixarXmlDaLinha(page, sequencial);
    if (!baixado) {
      log(`  ⚠️ lote ${sequencial}: clique no download não gerou arquivo.`);
      FALHAS.push(`lote ${sequencial} (${mes.filtro})`);
      return;
    }
    const destino = moverArquivoFinal(baixado.caminho, pastaDestino, prefixoArquivo);
    log(`  ✅ Salvo: ${destino}`);
  } catch (err) {
    log(`  ❌ Erro baixando lote ${sequencial}: ${err.message}`);
    FALHAS.push(`lote ${sequencial} (${mes.filtro})`);
  }
  await sleep(500);
}

async function processarMes(page, mes, pastaDestino) {
  log(`📅 Mês ${mes.filtro} ...`);
  let linhas = await filtrarMesComRetry(page, mes);
  if (linhas.length === 0) return;

  const processados = new Set();
  let paginas = 1;
  const LIMITE_PAGINAS_POR_MES = 5;

  while (true) {
    for (const linha of linhas) {
      if (encerrarGraciosamente) return;
      if (!linha.sequencial || processados.has(linha.sequencial)) continue;
      processados.add(linha.sequencial);
      if (linha.dataProtocolo.mm !== mes.mm || linha.dataProtocolo.yyyy !== mes.yyyy) continue; // segurança extra
      await baixarLinha(page, linha, mes, pastaDestino);
    }

    if (paginas >= LIMITE_PAGINAS_POR_MES) break;
    const carregouMais = await clicarCarregarMaisSeHouver(page);
    if (!carregouMais) break;
    paginas++;
    linhas = await esperarListaCarregada(page, 20000);
    // depois de "carregar mais" o filtro pode ter se perdido — só continua se
    // as novas linhas ainda baterem com o mês pedido.
    linhas = linhas.filter((l) => l.dataProtocolo.mm === mes.mm && l.dataProtocolo.yyyy === mes.yyyy);
    if (linhas.length === 0) break;
  }
}

async function processarTodosOsMeses(page, pastaDestino) {
  log(`📅 Período pedido: ${String(MES_INICIAL.mm).padStart(2, '0')}/${MES_INICIAL.yyyy} a ${String(MES_FINAL.mm).padStart(2, '0')}/${MES_FINAL.yyyy} (${MESES.length} mês(es))`);
  for (const mes of MESES) {
    if (encerrarGraciosamente) break;
    try {
      await processarMes(page, mes, pastaDestino);
    } catch (err) {
      log(`❌ Erro no mês ${mes.filtro}: ${err.message}`);
      FALHAS.push(`mês ${mes.filtro}`);
      await salvarDebug(page, `erro_${mes.label}`);
    }
  }
}

async function executarAutomacao() {
  const pastaDestino = pastaDemonstrativo();
  garantirPasta(pastaDestino);

  let browser;
  try {
    const sessao = await abrirSessaoLogada();
    browser = sessao.browser;
    const page = sessao.page;

    await processarTodosOsMeses(page, pastaDestino);
  } finally {
    if (browser) await browser.close().catch(() => {});
    try {
      if (fs.existsSync(PASTA_TEMP_DOWNLOAD) && fs.readdirSync(PASTA_TEMP_DOWNLOAD).length === 0) {
        fs.rmdirSync(PASTA_TEMP_DOWNLOAD);
      }
    } catch (_) {
      // ignora
    }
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
  log('🚀 Iniciando automação TOTVS Faturamento — Lotes de faturamento (XML)');
  log(`📁 Pasta de saída: ${pastaDemonstrativo()}`);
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
