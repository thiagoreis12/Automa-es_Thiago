/**
 * Automação Camperj — Portal Credenciado (TopSaúde)
 *
 * Portal: https://camperj.topsaude.com.br/PortalCredenciado/
 *
 * Fluxo:
 *  1. Login (#usuario, #senha, #login-submit) + fecha o modal de "Comunicados"
 *     se aparecer (button[data-bb-handler=ok]).
 *  2. Abre o menu "Demonstrativos" (#header_logo_topdown) e clica no link certo
 *     pelo atributo data-href — IMPORTANTE: essas páginas são carregadas via AJAX
 *     (a[data-href] -> $.ajax GET -> $('#divContent').html(data)) e dependem de
 *     estado da SPA (localStorage 'Operadora' etc). Navegar direto pela URL com
 *     page.goto() NÃO funciona — a tabela/API fica vazia (confirmado ao vivo).
 *  3. Demonstrativo de Conta Médica: tabela de meses (a.mes-ano-ref, paginada por
 *     DataTables) — expande pra mostrar tudo (page.len(-1)), clica em cada mês
 *     dentro do período pedido, espera o botão "Gerar arquivo" (#gerarTxt) ganhar
 *     um href real (setado de forma assíncrona pelo servidor) e clica pra baixar o
 *     TXT. Depois clica em "Voltar" (#voltar), que já refaz a busca da tabela.
 *  4. Demonstrativo de Pagamento Médico: dropdown de mês/ano (select#mesAnoRef) +
 *     lista de datas de pagamento (a.dt-pagamento) por mês. Pra cada mês dentro do
 *     período, seleciona a opção, clica em cada data, espera o botão "Gerar XML"
 *     (#gerarXml) ficar visível e clica pra baixar o XML. "Voltar" aqui não refaz
 *     a busca sozinho — chama ExecutarPesquisa() de novo manualmente.
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real do Chrome minimizada (fora da área visível).
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const { USUARIO, SENHA, URL_BASE, mesDentroDoPeriodo, PASTA_SAIDA, PASTA_DEBUG, HEADLESS, pastaDemonstrativo, detectarClinica } = require('./config.js');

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
    fs.appendFileSync(path.join(__dirname, 'log_camperj.txt'), linha + '\n');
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

function arquivoJaBaixado(pastaTipo, prefixo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pastaTipo)) return false;
  return fs.readdirSync(pastaTipo).some((f) => f.startsWith(prefixo));
}

function moverArquivoFinal(caminhoOrigem, pastaTipo, prefixo) {
  garantirPasta(pastaTipo);
  const ext = path.extname(caminhoOrigem) || '';
  const base = sanitizeNome(path.basename(caminhoOrigem, ext));
  let destino = path.join(pastaTipo, `${prefixo}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaTipo, `${prefixo}${Date.now()}_${base}${ext}`);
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
        const mensagemErro = [...document.querySelectorAll('p, span, div, li')]
          .filter((el) => el.children.length === 0 && el.offsetParent !== null)
          .map((el) => (el.textContent || '').trim())
          .find((t) => /usu[aá]rio ou senha|senha inv[aá]lida|credenciais inv[aá]lidas|acesso negado/i.test(t));
        const logado = /AreaLogada/i.test(location.href) || !document.querySelector('#usuario');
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

async function fecharComunicadoSePresente(page) {
  try {
    const fechou = await page.evaluate(() => {
      const el = [...document.querySelectorAll('button')].find(
        (b) => b.getAttribute('data-bb-handler') === 'ok' || b.textContent.trim() === 'OK'
      );
      if (!el || el.offsetParent === null) return false;
      el.click();
      return true;
    });
    if (fechou) {
      log('📢 Comunicado fechado.');
      await sleep(500);
    }
  } catch (_) {
    // segue sem problema
  }
}

async function fazerLogin(page) {
  log('🔐 Fazendo login no Portal Credenciado Camperj ...');
  await page.goto(URL_BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#usuario', { timeout: 20000 });

  await page.click('#usuario', { clickCount: 3 });
  await page.type('#usuario', USUARIO, { delay: 25 });
  await page.click('#senha', { clickCount: 3 });
  await page.type('#senha', SENHA, { delay: 25 });

  await page.evaluate(() => document.querySelector('#login-submit')?.click());
  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);

  await sleep(800);
  await fecharComunicadoSePresente(page);
}

// ---------- Navegação pelo menu (SPA — precisa clicar de verdade, goto direto não funciona) ----------

async function abrirSecaoDemonstrativo(page, trechoDataHref, nomeSecao) {
  log(`📂 Abrindo "${nomeSecao}" ...`);
  await page.evaluate(() => document.querySelector('#header_logo_topdown')?.click());
  await sleep(800);

  const clicou = await page.evaluate((trecho) => {
    const link = [...document.querySelectorAll('a[data-href]')].find((a) =>
      (a.getAttribute('data-href') || '').includes(trecho)
    );
    if (!link) return false;
    link.click();
    return true;
  }, trechoDataHref);

  if (!clicou) {
    await salvarDebug(page, `menu_${sanitizeNome(nomeSecao)}_nao_encontrado`);
    throw new Error(`Link do menu "${nomeSecao}" não encontrado.`);
  }
  await sleep(2000);
  await fecharComunicadoSePresente(page);
}

async function expandirTabelaResultado(page) {
  await page
    .evaluate(() => {
      if (window.jQuery && $.fn.dataTable.isDataTable('#tableResultado')) {
        $('#tableResultado').DataTable().page.len(-1).draw();
      }
    })
    .catch(() => {});
  await sleep(400);
}

async function aguardarLinksOuMensagem(page, seletorLink, timeoutMs = 15000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const pronto = await page.evaluate((sel) => {
      if (document.querySelectorAll(sel).length > 0) return true;
      const msg = document.querySelector('.msg');
      return !!(msg && msg.offsetParent !== null && msg.textContent.trim().length > 0);
    }, seletorLink);
    if (pronto) return true;
    await sleep(500);
  }
  return false;
}

async function aguardarElementoVisivel(page, selector, timeoutMs = 15000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const visivel = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return !!(el && el.offsetParent !== null);
    }, selector);
    if (visivel) return true;
    await sleep(400);
  }
  return false;
}

function parseMesAno(texto) {
  const m = /^(\d{2})\/(\d{4})$/.exec((texto || '').trim());
  if (!m) return null;
  return { mm: Number(m[1]), yyyy: Number(m[2]) };
}

// ---------- Demonstrativo de Conta Médica (TXT) ----------

async function processarContaMedica(page, pastaDownload) {
  await abrirSecaoDemonstrativo(page, 'DemonstrativoContaMedica', 'Demonstrativo de Conta Médica');
  await page.waitForSelector('#tableResultado', { timeout: 20000 });
  await aguardarLinksOuMensagem(page, 'a.mes-ano-ref');

  const pastaTipo = pastaDemonstrativo('ContaMedica');
  // Com FORCE_REDOWNLOAD o arquivoJaBaixado é sempre false; sem isso o mesmo mês seria reaberto sem fim.
  const tentados = new Set();

  for (let protecaoLoop = 0; protecaoLoop < 200; protecaoLoop++) {
    if (encerrarGraciosamente) return;

    await expandirTabelaResultado(page);
    const meses = await page.evaluate(() => [...document.querySelectorAll('a.mes-ano-ref')].map((a) => a.textContent.trim()));

    const alvo = meses.find((label) => {
      if (tentados.has(label)) return false;
      const mesAno = parseMesAno(label);
      if (!mesAno || !mesDentroDoPeriodo(mesAno.mm, mesAno.yyyy)) return false;
      return !arquivoJaBaixado(pastaTipo, `${label.replace('/', '-')}_`);
    });
    if (!alvo) break;
    tentados.add(alvo);

    log(`➡️ Conta Médica ${alvo}: abrindo mês ...`);
    const clicouMes = await page.evaluate((label) => {
      const el = [...document.querySelectorAll('a.mes-ano-ref')].find((a) => a.textContent.trim() === label);
      if (!el) return false;
      el.click();
      return true;
    }, alvo);

    if (!clicouMes) {
      log(`⚠️ Não consegui clicar no mês ${alvo}.`);
      FALHAS.push(`ContaMedica ${alvo} (clique mês)`);
      break;
    }
    await sleep(1500);

    const href = await (async () => {
      const inicio = Date.now();
      while (Date.now() - inicio < 20000) {
        const h = await page.evaluate(() => {
          const el = document.querySelector('#gerarTxt');
          const v = el ? el.getAttribute('href') || '' : '';
          return v && v !== '#' ? v : '';
        });
        if (h) return h;
        await sleep(500);
      }
      return '';
    })();

    if (!href) {
      log(`⚠️ ${alvo}: link do TXT não ficou disponível a tempo.`);
      FALHAS.push(`ContaMedica ${alvo} (gerarTxt sem href)`);
      await salvarDebug(page, `contamedica_sem_href_${sanitizeNome(alvo)}`);
    } else {
      const arquivosAntes = listarArquivosNaPasta(pastaDownload);
      await page.evaluate(() => document.querySelector('#gerarTxt')?.click());
      const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 60000);
      if (!baixado) {
        log(`⚠️ ${alvo}: download do TXT não confirmado.`);
        FALHAS.push(`ContaMedica ${alvo} (download)`);
      } else {
        const destino = moverArquivoFinal(baixado.caminho, pastaTipo, `${alvo.replace('/', '-')}_`);
        log(`✅ Salvo: ${destino}`);
      }
    }

    await page.evaluate(() => document.querySelector('#voltar')?.click());
    await sleep(1200);
    await page.waitForSelector('#tableResultado', { timeout: 20000 }).catch(() => {});
    await aguardarLinksOuMensagem(page, 'a.mes-ano-ref');
  }
}

// ---------- Demonstrativo de Pagamento Médico (XML) ----------

async function processarPagamentoMedico(page, pastaDownload) {
  await abrirSecaoDemonstrativo(page, 'DemonstrativoPagamentoMedico', 'Demonstrativo de Pagamento Médico');
  await page.waitForSelector('#mesAnoRef', { timeout: 20000 });

  const pastaTipo = pastaDemonstrativo('Pagamento');

  const opcoes = await page.evaluate(() =>
    [...document.querySelectorAll('#mesAnoRef option')]
      .map((o) => ({ value: o.value, texto: o.textContent.trim() }))
      .filter((o) => o.value)
  );

  const alvos = opcoes.filter((o) => {
    const mesAno = parseMesAno(o.texto);
    return mesAno && mesDentroDoPeriodo(mesAno.mm, mesAno.yyyy);
  });
  log(`📅 ${alvos.length} mês(es) de Pagamento Médico dentro do período pedido.`);

  for (const opcao of alvos) {
    if (encerrarGraciosamente) return;
    await processarMesPagamento(page, opcao, pastaTipo, pastaDownload);
  }
}

async function processarMesPagamento(page, opcao, pastaTipo, pastaDownload) {
  log(`➡️ Pagamento Médico ${opcao.texto}: selecionando mês ...`);
  await page.select('#mesAnoRef', opcao.value);
  await sleep(1500);
  await aguardarLinksOuMensagem(page, 'a.dt-pagamento');
  await expandirTabelaResultado(page);

  const tentadas = new Set();
  for (let protecaoLoop = 0; protecaoLoop < 50; protecaoLoop++) {
    if (encerrarGraciosamente) return;

    const datas = await page.evaluate(() => [...document.querySelectorAll('a.dt-pagamento')].map((a) => a.textContent.trim()));
    const prefixoBase = (d) => `${opcao.texto.replace('/', '-')}_${d.replace(/\//g, '-')}_`;
    const dataAlvo = datas.find((d) => !tentadas.has(d) && !arquivoJaBaixado(pastaTipo, prefixoBase(d)));
    if (!dataAlvo) break;
    tentadas.add(dataAlvo);

    log(`   📄 Data de pagamento ${dataAlvo} ...`);
    const clicouData = await page.evaluate((d) => {
      const el = [...document.querySelectorAll('a.dt-pagamento')].find((a) => a.textContent.trim() === d);
      if (!el) return false;
      el.click();
      return true;
    }, dataAlvo);

    if (!clicouData) {
      log(`   ⚠️ Não consegui clicar na data ${dataAlvo}.`);
      FALHAS.push(`Pagamento ${opcao.texto} ${dataAlvo} (clique data)`);
      break;
    }
    await sleep(1500);

    const xmlVisivel = await aguardarElementoVisivel(page, '#gerarXml');
    if (!xmlVisivel) {
      log(`   ⚠️ Botão "Gerar XML" não apareceu para ${dataAlvo}.`);
      FALHAS.push(`Pagamento ${opcao.texto} ${dataAlvo} (gerarXml)`);
      await salvarDebug(page, `pagamento_sem_gerarxml_${sanitizeNome(opcao.texto)}_${sanitizeNome(dataAlvo)}`);
    } else {
      const arquivosAntes = listarArquivosNaPasta(pastaDownload);
      await page.evaluate(() => document.querySelector('#gerarXml')?.click());
      const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 60000);
      if (!baixado) {
        log(`   ⚠️ Download do XML não confirmado (${dataAlvo}).`);
        FALHAS.push(`Pagamento ${opcao.texto} ${dataAlvo} (download)`);
      } else {
        const destino = moverArquivoFinal(baixado.caminho, pastaTipo, prefixoBase(dataAlvo));
        log(`   ✅ Salvo: ${destino}`);
      }
    }

    await page.evaluate(() => document.querySelector('#voltar')?.click());
    await sleep(800);
    await page.evaluate(() => {
      if (typeof ExecutarPesquisa === 'function') ExecutarPesquisa();
    });
    await sleep(1500);
    await aguardarLinksOuMensagem(page, 'a.dt-pagamento');
    await expandirTabelaResultado(page);
  }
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
  const [page] = await browser.pages();
  page.setDefaultTimeout(60000);
  await aplicarStealth(page);

  garantirPasta(PASTA_SAIDA);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: PASTA_SAIDA });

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

  let browser;
  try {
    const sessao = await abrirSessaoLogada();
    browser = sessao.browser;
    const page = sessao.page;

    log('');
    log('########## Demonstrativo de Conta Médica ##########');
    try {
      await processarContaMedica(page, PASTA_SAIDA);
    } catch (err) {
      log(`❌ Erro em Demonstrativo de Conta Médica: ${err.message}`);
      FALHAS.push(`Conta Médica (geral): ${err.message}`);
      await salvarDebug(page, 'erro_conta_medica');
    }

    if (!encerrarGraciosamente) {
      log('');
      log('########## Demonstrativo de Pagamento Médico ##########');
      try {
        await processarPagamentoMedico(page, PASTA_SAIDA);
      } catch (err) {
        log(`❌ Erro em Demonstrativo de Pagamento Médico: ${err.message}`);
        FALHAS.push(`Pagamento Médico (geral): ${err.message}`);
        await salvarDebug(page, 'erro_pagamento_medico');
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
  log('🚀 Iniciando automação Camperj — Demonstrativo de Conta Médica e Demonstrativo de Pagamento Médico');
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
