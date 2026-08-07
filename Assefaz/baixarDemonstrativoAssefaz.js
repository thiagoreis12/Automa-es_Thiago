/**
 * Automação Assefaz — Portal GuiasTISS > Relatórios > Demonstrativo de Pagamento
 *
 * Portal: https://novowebplanassefaz.facilinformatica.com.br/GuiasTISS/
 *
 * Fluxo:
 *  1. Login (Tipo de acesso = Prestador PJ, #login-entry, #password-entry, #BtnEntrar)
 *  2. Fecha modal de sucesso ("Continuar")
 *  3. Relatórios -> Demonstrativo de Pagamento
 *  4. Para cada competência (mês/ano): abre o calendário, escolhe o mês e Pesquisa
 *  5. Para cada guia/demonstrativo da lista:
 *     - Clica em "Ver XML"
 *     - Clica em "Salvar" (baixa o XML)
 *     - Clica em "Fechar"
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real do Chrome minimizada (fora da área visível).
 *
 * Script independente — não altera as outras automações.
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { USUARIO, SENHA, URL_LOGIN, COMPETENCIAS, PASTA_SAIDA, PASTA_DEBUG, HEADLESS } = require('./config.js');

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
    fs.appendFileSync(path.join(__dirname, 'log_assefaz.txt'), linha + '\n');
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

// Alguns elementos deste tipo de portal (onclick="..." / javascript:void(0)) não
// disparam de forma confiável com page.click() (confirmado em outro robô da família —
// Petrobras). Tenta o clique nativo; se o elemento tiver onclick por atributo, executa
// direto como reforço.
async function clicarRobusto(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const handler = el.getAttribute('onclick');
    el.click();
    if (handler) {
      try {
        new Function(handler).call(el);
      } catch (_) {
        // ignora — o click() acima pode já ter bastado
      }
    }
    return true;
  }, selector);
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

function prefixoArquivo(competenciaLabel, indice) {
  return `${competenciaLabel.replace('/', '-')}_${String(indice + 1).padStart(2, '0')}_`;
}

function arquivoJaBaixado(pasta, competenciaLabel, indice) {
  if (!fs.existsSync(pasta)) return false;
  const prefixo = prefixoArquivo(competenciaLabel, indice);
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

function moverArquivoFinal(caminhoOrigem, pastaDownload, competenciaLabel, indice) {
  const ext = path.extname(caminhoOrigem) || '';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(pastaDownload, `${prefixoArquivo(competenciaLabel, indice)}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaDownload, `${prefixoArquivo(competenciaLabel, indice)}${Date.now()}_${base}${ext}`);
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

// ---------- Login ----------

async function aguardarLoginConcluido(page, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    let estado;
    try {
      estado = await page.evaluate(() => {
        // So conta como erro se for um elemento FOLHA (sem filhos — texto proprio, nao
        // agregado de descendentes escondidos) e estiver REALMENTE visivel na tela. O
        // formulario tem varios textos de validacao pre-renderizados e ocultos
        // (templates de mensagem) que dao falso positivo se checar textContent de uma
        // div grande (agrega texto de filhos escondidos tambem).
        const mensagemErro = [...document.querySelectorAll('p, span, div, li')]
          .filter((el) => el.children.length === 0 && el.offsetParent !== null)
          .map((el) => (el.textContent || '').trim())
          .find((t) =>
            /usu[aá]rio ou senha inv[aá]lida|usu[aá]rio cancelado|prestador n[aã]o credenciado|senha bloqueada|falha (no|de) login|acesso negado/i.test(
              t
            )
          );
        const modalSucesso = !!document.querySelector('#ignore');
        return { erro: !!mensagemErro, mensagemErro: mensagemErro || '', modalSucesso };
      });
    } catch (err) {
      if (/context was destroyed|navigation|detached/i.test(err.message)) {
        await sleep(500);
        continue;
      }
      throw err;
    }
    if (estado.erro) throw new Error(`Login rejeitado pelo portal: "${estado.mensagemErro}"`);
    if (estado.modalSucesso) return;
    await sleep(500);
  }
  await salvarDebug(page, 'login_timeout');
  throw new Error('Login não confirmado a tempo (modal de sucesso não apareceu).');
}

async function fazerLogin(page) {
  log('🔐 Fazendo login no Portal Assefaz ...');
  await page.goto(URL_LOGIN, { waitUntil: 'networkidle2', timeout: 60000 });

  await page.waitForSelector('#tipoAcesso', { timeout: 20000 });
  await page.select('#tipoAcesso', '22'); // Prestador PJ
  await sleep(300);

  await page.click('#login-entry', { clickCount: 3 });
  await page.type('#login-entry', USUARIO, { delay: 25 });
  await page.click('#password-entry', { clickCount: 3 });
  await page.type('#password-entry', SENHA, { delay: 25 });

  await clicarRobusto(page, '#BtnEntrar');
  await aguardarLoginConcluido(page);

  log('✅ Login aceito — fechando modal de sucesso ...');
  await clicarRobusto(page, '#ignore');
  await sleep(1500);
  log(`✅ Login concluído. URL: ${page.url()}`);
}

// ---------- Navegação ----------

async function clicarPorClasseIcone(page, classeIcone) {
  return page.evaluate((cls) => {
    const el = document.querySelector(`i.${cls}`);
    if (!el) return false;
    const clicavel = el.closest('a, li, button, div[data-bind], [onclick]') || el;
    clicavel.click();
    return true;
  }, classeIcone);
}

async function abrirDemonstrativoPagamento(page) {
  log('📂 Abrindo "Relatórios" ...');
  await page.waitForSelector('i.grupo-menu-relatorios-icon', { timeout: 15000 }).catch(() => {});
  const clicouRelatorios = await clicarPorClasseIcone(page, 'grupo-menu-relatorios-icon');
  if (!clicouRelatorios) {
    await salvarDebug(page, 'menu_relatorios_nao_encontrado');
    throw new Error('Menu "Relatórios" não encontrado.');
  }
  await sleep(1000);

  log('📂 Abrindo "Demonstrativo de Pagamento" ...');
  const clicouDemonstrativo = await clicarPorClasseIcone(page, 'demonstrativo-pagamento-icon');
  if (!clicouDemonstrativo) {
    await salvarDebug(page, 'menu_demonstrativo_pagamento_nao_encontrado');
    throw new Error('Item "Demonstrativo de Pagamento" não encontrado.');
  }
  await page.waitForSelector('.input-group.date.small', { timeout: 20000 }).catch(() => {});
  await sleep(1500);
}

// ---------- Competência (calendário) ----------

/**
 * O campo de Competência é um <input type="text"> (id gerado dinamicamente a cada
 * carregamento — não dá pra usar um seletor fixo) dentro de um wrapper
 * `.input-group.date.small`, ligado à picker do Knockout via evento `blur`. Mais
 * simples e confiável que abrir o calendário visual: preenche o valor direto e
 * dispara blur pra o binding atualizar (confirmado ao vivo).
 */
async function selecionarCompetencia(page, competencia) {
  const valor = `${String(competencia.mm).padStart(2, '0')}/${competencia.yyyy}`;

  // Espera o campo Prestador estar preenchido (widget selectize carrega de forma
  // assincrona) antes de pesquisar — senao a busca pode voltar vazia.
  await page
    .waitForFunction(() => document.querySelector('.itemSelected') !== null, { timeout: 15000 })
    .catch(() => {});

  const preencheu = await page.evaluate((valor) => {
    const grupos = [...document.querySelectorAll('.input-group.date.small')];
    const grupoVisivel = grupos.find((g) => g.offsetParent !== null);
    if (!grupoVisivel) return false;
    const input = grupoVisivel.querySelector('input[type="text"]');
    if (!input) return false;
    // Nao usa input.focus()/blur() reais — isso abre o popup do datetimepicker (que
    // depois fica sobrepondo o botao Pesquisar). So dispara os eventos sinteticos que
    // o binding do Knockout escuta (input/change/blur), sem tocar o foco de verdade.
    input.value = valor;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }, valor);

  if (!preencheu) {
    await salvarDebug(page, `competencia_input_nao_encontrado_${competencia.label.replace('/', '-')}`);
    throw new Error(`Campo de competência não encontrado (${competencia.label}).`);
  }
  log(`📅 Competência ${competencia.label} preenchida.`);
  await sleep(500);
}

async function buscar(page) {
  const clicou = await page.evaluate(() => {
    const el = document.querySelector('#pesquisar-btn');
    if (!el) return false;
    el.click();
    return true;
  });
  if (!clicou) {
    await salvarDebug(page, 'botao_pesquisar_nao_encontrado');
    throw new Error('Botão "Pesquisar" (#pesquisar-btn) não encontrado.');
  }
  await sleep(4000);
}

// ---------- Lista de resultados / download ----------

async function contarLinhasResultado(page) {
  return page.evaluate(() => document.querySelectorAll('i.codigo-icon[title="Ver XML"]').length);
}

async function baixarTodosXml(page, pastaDownload, competenciaLabel) {
  const total = await contarLinhasResultado(page);
  log(`📊 ${total} guia(s)/demonstrativo(s) encontrado(s) para a competência ${competenciaLabel}.`);
  if (total === 0) {
    await salvarDebug(page, `zero_resultados_${competenciaLabel.replace('/', '-')}`);
    return;
  }

  for (let i = 0; i < total; i++) {
    if (encerrarGraciosamente) return;

    if (arquivoJaBaixado(pastaDownload, competenciaLabel, i)) {
      log(`⏭️ Item ${i + 1}/${total} já baixado.`);
      continue;
    }

    log(`➡️ Abrindo "Ver XML" ${i + 1}/${total} ...`);
    const abriu = await page.evaluate((idx) => {
      const icones = [...document.querySelectorAll('i.codigo-icon[title="Ver XML"]')];
      if (!icones[idx]) return false;
      icones[idx].click();
      return true;
    }, i);

    if (!abriu) {
      log(`⚠️ Não consegui abrir "Ver XML" do item ${i + 1}/${total}.`);
      FALHAS.push(`item ${i + 1} (abrir XML)`);
      continue;
    }
    await sleep(1500);

    const clicouSalvar = await page.evaluate(() => {
      const botoes = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
      const alvo = botoes.find((b) => (b.getAttribute('data-bind') || '').includes('salvarXML'));
      if (!alvo) return false;
      alvo.click();
      return true;
    });

    if (!clicouSalvar) {
      await salvarDebug(page, `botao_salvar_nao_encontrado_${i + 1}`);
      log(`⚠️ Botão "Salvar" não encontrado no item ${i + 1}/${total}.`);
      FALHAS.push(`item ${i + 1} (botão salvar)`);
    } else {
      const arquivosAntes = listarArquivosNaPasta(pastaDownload);
      const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 60000);
      if (!baixado) {
        log(`⚠️ Download não confirmado — item ${i + 1}/${total}.`);
        FALHAS.push(`item ${i + 1} (download)`);
      } else {
        const destino = moverArquivoFinal(baixado.caminho, pastaDownload, competenciaLabel, i);
        log(`✅ Salvo: ${destino}`);
      }
    }

    const clicouFechar = await page.evaluate(() => {
      const botoes = [...document.querySelectorAll('button[data-dismiss="modal"]')].filter(
        (b) => b.offsetParent !== null
      );
      const alvo = botoes.find((b) => /fechar/i.test(b.textContent || ''));
      if (!alvo) return false;
      alvo.click();
      return true;
    });
    if (!clicouFechar) {
      log(`⚠️ Botão "Fechar" não encontrado no item ${i + 1}/${total} — seguindo mesmo assim.`);
    }
    await sleep(800);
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

async function processarCompetencia(page, competencia, pastaDownload) {
  log('');
  log(`========== Competência ${competencia.label} ==========`);
  await selecionarCompetencia(page, competencia);
  await buscar(page);
  await baixarTodosXml(page, pastaDownload, competencia.label);
}

async function executarAutomacao() {
  garantirPasta(PASTA_SAIDA);
  log(`📅 ${COMPETENCIAS.length} competência(s) a processar: ${COMPETENCIAS.map((c) => c.label).join(', ')}`);

  let browser;
  try {
    const sessao = await abrirSessaoLogada(PASTA_SAIDA);
    browser = sessao.browser;
    const page = sessao.page;

    await abrirDemonstrativoPagamento(page);

    for (const competencia of COMPETENCIAS) {
      if (encerrarGraciosamente) break;
      try {
        await processarCompetencia(page, competencia, PASTA_SAIDA);
      } catch (err) {
        log(`❌ Erro na competência ${competencia.label}: ${err.message}`);
        FALHAS.push(`${competencia.label} (fatal)`);
        await salvarDebug(page, `erro_${competencia.label.replace('/', '-')}`);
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
  log('🚀 Iniciando automação Assefaz — Demonstrativo de Pagamento');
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
