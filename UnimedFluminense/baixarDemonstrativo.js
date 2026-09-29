/**
 * Automação Unimed Leste Fluminense — Portal Connecta > Relatórios > Demonstrativos
 *
 * Portal: https://remote.unimedlestefluminense.coop.br/connecta/
 *
 * IMPORTANTE sobre o que esse robô resolve: o usuário reportou que a tela "parecia
 * bugada" depois de clicar em "Gerar" — investigado ao vivo e não é bug nenhum: o
 * clique em "Gerar" dispara o download do XML DIRETO pelo navegador (sem nenhum
 * link/botão "baixar" visível pra clicar depois) — é assim que o portal funciona.
 *
 * Os selects dessa tela são widgets Materialize (não um <select> nativo clicável) —
 * o `<select>` real fica escondido e um `<input class="dropdown-trigger">` mostra o
 * texto escolhido. Definir `select.value` direto via JS não atualiza o widget nem
 * dispara a lógica da página (confirmado ao vivo) — o robô sempre clica no
 * input.dropdown-trigger pra abrir a lista e depois no <li> certo, igual um usuário.
 *
 * Fluxo do Demonstrativo de Pagamento:
 *  1. Login (#txbUsuario, #txbSenha, #btnEntrar)
 *  2. Relatórios -> Demonstrativos (navega direto pra
 *     Content/TISS/Prestador/GuiaDemonstrativoRetorno.aspx)
 *  3. Pra cada competência: Tipo Demonstrativo = "Demonstrativo de Pagamento",
 *     Competência = AAAAMM, Exportar = XML, clica "Gerar" -> download automático.
 *     Se não tiver dado, aparece um alerta "Não foi possível gerar o demonstrativo
 *     com base nos filtros informados." — trata como "sem demonstrativo esse mês".
 *  4. Depois de gerar com sucesso, a tela inteira reseta os campos (postback do
 *     ASP.NET) — por isso o robô reseleciona tudo do zero em toda competência.
 *
 * Fluxo do Demonstrativo de Análise da Conta Médica (mais um passo):
 *  1. Tipo Demonstrativo = "Demonstrativo de Análise da Conta Médica", Tipo
 *     Pesquisa = "Competência", Exportar = XML, Competência = AAAAMM
 *  2. Clica em "Pesquisar" (botão SEPARADO do "Gerar") — isso lista os protocolos
 *     daquela competência numa tabela (Data Pagamento / Protocolo), cada um com
 *     checkbox. Se a tabela vier vazia, não tem demonstrativo nesse mês.
 *  3. Marca a checkbox "selecionar todos" do cabeçalho da tabela
 *  4. Clica em "Gerar" (agora sim, o mesmo botão do Pagamento) -> download
 *     automático do XML com todos os protocolos daquela competência.
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real do Chrome minimizada (fora da área visível).
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const { USUARIO, SENHA, URL_LOGIN, COMPETENCIAS, PASTA_DEBUG, HEADLESS, pastaDemonstrativo, detectarClinica } = require('./config.js');

const URL_DEMONSTRATIVOS = `${URL_LOGIN.replace(/\/$/, '')}/Content/TISS/Prestador/GuiaDemonstrativoRetorno.aspx`;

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
    fs.appendFileSync(path.join(__dirname, 'log_unimedfluminense.txt'), linha + '\n');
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

function arquivoJaBaixado(pasta, prefixo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

function moverArquivoFinal(caminhoOrigem, pastaDownload, prefixo) {
  const ext = path.extname(caminhoOrigem) || '.xml';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(pastaDownload, `${prefixo}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaDownload, `${prefixo}${Date.now()}_${base}${ext}`);
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

// ---------- Dropdown Materialize ----------

// Os selects dessa tela sao widgets Materialize: o <select> real fica escondido, e
// um input.dropdown-trigger mostra o texto. So dar .value=X no select nao atualiza o
// widget nem dispara a logica da pagina — precisa clicar no trigger e depois no <li>
// certo, igual um usuario faria.
async function escolherMaterializeSelect(page, seletorSelect, textoOpcao) {
  const info = await evaluateSeguro(
    page,
    (sel) => {
      const select = document.querySelector(sel);
      if (!select) return null;
      const wrapper = select.closest('.select-wrapper') || select.parentElement;
      const trigger = wrapper && wrapper.querySelector('input.dropdown-trigger');
      if (!trigger) return null;
      trigger.setAttribute('data-robo-target', '1');
      return { targetId: trigger.getAttribute('data-target') };
    },
    seletorSelect
  );
  if (!info) return false;

  await page.click('input[data-robo-target="1"]');
  await sleep(400);
  const clicou = await evaluateSeguro(
    page,
    (targetId, texto) => {
      const lista = document.getElementById(targetId);
      if (!lista) return false;
      const item = [...lista.querySelectorAll('li span')].find((s) => s.textContent.trim() === texto);
      if (!item) return false;
      item.closest('li').click();
      return true;
    },
    info.targetId,
    textoOpcao
  );
  await evaluateSeguro(page, () => document.querySelector('[data-robo-target]')?.removeAttribute('data-robo-target'));
  await sleep(400);
  return clicou;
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
          .find((t) => /usu[aá]rio ou senha inv[aá]lid|login ou senha incorret|credenciais inv[aá]lidas|acesso negado/i.test(t));
        const logado = !document.querySelector('#txbUsuario');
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
  log('🔐 Fazendo login no Portal Unimed Leste Fluminense (Connecta) ...');
  await page.goto(URL_LOGIN, { waitUntil: 'networkidle2', timeout: 60000 });

  await page.waitForSelector('#txbUsuario', { timeout: 20000 });
  await page.click('#txbUsuario', { clickCount: 3 });
  await page.type('#txbUsuario', USUARIO, { delay: 25 });
  await page.click('#txbSenha', { clickCount: 3 });
  await page.type('#txbSenha', SENHA, { delay: 25 });

  await page.evaluate(() => document.querySelector('#btnEntrar')?.click());
  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);
}

// O clique em "Gerar" (e às vezes "Pesquisar") dispara uma navegação/postback real
// da página (é assim que o download automático acontece) — qualquer page.evaluate()
// chamado logo em seguida pode pegar o frame no meio da troca de contexto e jogar
// "Execution context was destroyed". Envolve o evaluate com retry tolerante a isso.
async function evaluateSeguro(page, fn, ...args) {
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    try {
      return await page.evaluate(fn, ...args);
    } catch (err) {
      if (/context was destroyed|navigation|detached/i.test(err.message)) {
        await sleep(500);
        continue;
      }
      throw err;
    }
  }
  return await page.evaluate(fn, ...args);
}

async function irParaDemonstrativos(page) {
  await page.goto(URL_DEMONSTRATIVOS, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('#cphConteudo_cmbTipoDemonstrativo', { timeout: 20000 });
  await sleep(1000);
}

// ---------- Alerta "sem dado" ----------

// Confirmado ao vivo: quando o mes realmente NAO tem demonstrativo, o servidor
// demora bem mais que o normal pra devolver o alerta "Nao foi possivel gerar..."
// (meses com dado real respondem em segundos; meses vazios podem levar 30s+) —
// por isso o timeout aqui e bem generoso.
async function fecharAlertaSeAparecer(page, timeoutMs = 90000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const temAlerta = await evaluateSeguro(page, () => {
      const titulo = [...document.querySelectorAll('*')].find(
        (e) => e.children.length === 0 && e.offsetParent !== null && /^alerta$/i.test((e.textContent || '').trim())
      );
      return !!titulo;
    });
    if (temAlerta) {
      const mensagem = await evaluateSeguro(page, () => {
        const corpo = document.body.innerText || '';
        const m = corpo.match(/N[aã]o foi poss[ií]vel gerar[^\n]*/i);
        return m ? m[0] : 'Alerta desconhecido';
      });
      await evaluateSeguro(page, () => {
        const botoes = [...document.querySelectorAll('a, button')].filter((b) => b.offsetParent !== null);
        const ok = botoes.find((b) => /^ok$/i.test((b.textContent || '').trim()));
        if (ok) ok.click();
      });
      await sleep(500);
      return mensagem;
    }
    await sleep(300);
  }
  return null;
}

// ---------- Demonstrativo de Pagamento ----------

async function baixarDemonstrativoPagamento(page, mes, pastaDestino) {
  const prefixo = `${mes.label.replace('/', '-')}_`;
  if (arquivoJaBaixado(pastaDestino, prefixo)) {
    log(`⏭️ Pagamento / ${mes.label}: já baixado.`);
    return;
  }

  // Sempre recarrega a tela do zero antes de cada mês — se o mês anterior travou
  // (nem alerta nem download dentro do timeout), a página pode ficar num estado
  // inconsistente e quebrar a seleção dos dropdowns do mês seguinte (confirmado ao
  // vivo). Recarregar garante estado limpo sempre, independente do que rolou antes.
  await irParaDemonstrativos(page);

  const okTipo = await escolherMaterializeSelect(page, '#cphConteudo_cmbTipoDemonstrativo', 'Demonstrativo de Pagamento');
  if (!okTipo) throw new Error('Não consegui selecionar "Demonstrativo de Pagamento".');
  await sleep(800);

  const okComp = await escolherMaterializeSelect(page, '#cphConteudo_cmbCompetencia', mes.valor);
  if (!okComp) throw new Error(`Não consegui selecionar a competência ${mes.valor}.`);
  await sleep(500);

  const okXml = await escolherMaterializeSelect(page, '#cphConteudo_cmbTipoRelatorio', 'XML');
  if (!okXml) throw new Error('Não consegui selecionar "XML" em Exportar.');
  await sleep(500);

  const arquivosAntes = listarArquivosNaPasta(pastaDestino);
  await evaluateSeguro(page, () => document.querySelector('#cphConteudo_btnFiltrar')?.click());
  await sleep(1500);

  const mensagemAlerta = await fecharAlertaSeAparecer(page);
  if (mensagemAlerta) {
    log(`ℹ️ Pagamento / ${mes.label}: sem demonstrativo (${mensagemAlerta}).`);
    return;
  }

  const baixado = await aguardarNovoDownload(pastaDestino, arquivosAntes, 30000);
  if (!baixado) {
    log(`⚠️ Pagamento / ${mes.label}: clique em "Gerar" não gerou arquivo nem alerta.`);
    FALHAS.push(`Pagamento ${mes.label} (download)`);
    await salvarDebug(page, `pagamento_sem_resultado_${mes.label.replace('/', '-')}`);
    return;
  }
  const destino = moverArquivoFinal(baixado.caminho, pastaDestino, prefixo);
  log(`✅ Salvo: ${destino}`);
  await sleep(1500); // deixa a pagina terminar o reset pos-sucesso antes do proximo mes
}

// ---------- Demonstrativo de Análise da Conta Médica ----------

async function contarProtocolos(page) {
  return evaluateSeguro(page, () => document.querySelectorAll('[id^="dtListaselect_check_item_"]').length);
}

async function baixarDemonstrativoAnaliseContas(page, mes, pastaDestino) {
  const prefixo = `${mes.label.replace('/', '-')}_`;
  if (arquivoJaBaixado(pastaDestino, prefixo)) {
    log(`⏭️ Análise de Conta / ${mes.label}: já baixado.`);
    return;
  }

  // Mesmo motivo do Demonstrativo de Pagamento: garante estado limpo a cada mês.
  await irParaDemonstrativos(page);

  const okTipo = await escolherMaterializeSelect(page, '#cphConteudo_cmbTipoDemonstrativo', 'Demonstrativo de Análise da Conta Médica');
  if (!okTipo) throw new Error('Não consegui selecionar "Demonstrativo de Análise da Conta Médica".');
  await sleep(800);

  const okPesquisa = await escolherMaterializeSelect(page, '#cphConteudo_cmbTipoPesquisa', 'Competência');
  if (!okPesquisa) throw new Error('Não consegui selecionar "Competência" em Tipo Pesquisa.');
  await sleep(800);

  const okXml = await escolherMaterializeSelect(page, '#cphConteudo_cmbTipoRelatorio', 'XML');
  if (!okXml) throw new Error('Não consegui selecionar "XML" em Exportar.');
  await sleep(500);

  const okComp = await escolherMaterializeSelect(page, '#cphConteudo_cmbCompetenciaPesqProt', mes.valor);
  if (!okComp) throw new Error(`Não consegui selecionar a competência ${mes.valor} (Análise de Conta).`);
  await sleep(500);

  await evaluateSeguro(page, () => document.querySelector('#cphConteudo_btnPesquisaProtocolo')?.click());
  await sleep(2500);

  const totalProtocolos = await contarProtocolos(page);
  if (totalProtocolos === 0) {
    log(`ℹ️ Análise de Conta / ${mes.label}: nenhum protocolo encontrado nesse período.`);
    return;
  }
  log(`📊 Análise de Conta / ${mes.label}: ${totalProtocolos} protocolo(s) encontrado(s).`);

  // Marca "selecionar todos" e CONFIRMA que as linhas realmente marcaram — confirmado
  // ao vivo que às vezes o clique no header não propaga pras linhas a tempo (o grid
  // ainda está terminando de renderizar); nesse caso o "Gerar" reclama "Marque o
  // check do protocolo" mesmo com o header marcado. Retenta clicando direto em cada
  // checkbox de linha se o header sozinho não bastar.
  let todasMarcadas = false;
  for (let tentativa = 1; tentativa <= 4 && !todasMarcadas; tentativa++) {
    await evaluateSeguro(page, () => document.querySelector('#dtLista_header_check')?.click());
    await sleep(700);
    todasMarcadas = await evaluateSeguro(page, () => {
      const itens = [...document.querySelectorAll('[id^="dtListaselect_check_item_"]')];
      if (itens.length === 0) return false;
      const faltando = itens.filter((cb) => !cb.checked);
      faltando.forEach((cb) => cb.click());
      return faltando.length === 0 || itens.every((cb) => cb.checked);
    });
  }
  if (!todasMarcadas) {
    await salvarDebug(page, `checkboxes_nao_marcaram_${mes.label.replace('/', '-')}`);
    throw new Error('Não consegui marcar os checkboxes dos protocolos depois de várias tentativas.');
  }
  await sleep(500);

  const arquivosAntes = listarArquivosNaPasta(pastaDestino);
  await evaluateSeguro(page, () => document.querySelector('#cphConteudo_btnFiltrar')?.click());
  await sleep(1500);

  const mensagemAlerta = await fecharAlertaSeAparecer(page);
  if (mensagemAlerta) {
    log(`ℹ️ Análise de Conta / ${mes.label}: ${mensagemAlerta}`);
    return;
  }

  const baixado = await aguardarNovoDownload(pastaDestino, arquivosAntes, 30000);
  if (!baixado) {
    log(`⚠️ Análise de Conta / ${mes.label}: clique em "Gerar" não gerou arquivo nem alerta.`);
    FALHAS.push(`Análise de Conta ${mes.label} (download)`);
    await salvarDebug(page, `analise_sem_resultado_${mes.label.replace('/', '-')}`);
    return;
  }
  const destino = moverArquivoFinal(baixado.caminho, pastaDestino, prefixo);
  log(`✅ Salvo: ${destino}`);
  await sleep(1500);
}

// ---------- Browser / execução ----------

async function criarBrowser(headless) {
  const executablePath = resolverChrome();
  const args = ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=pt-BR', '--window-size=1920,1080'];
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

async function definirPastaDownload(page, pasta) {
  garantirPasta(pasta);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: pasta });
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
  log(`📅 ${COMPETENCIAS.length} competência(s): ${COMPETENCIAS.map((c) => c.label).join(', ')}`);

  const pastaPagamento = pastaDemonstrativo('Pagamento');
  const pastaAnaliseContas = pastaDemonstrativo('AnaliseContas');
  garantirPasta(pastaPagamento);
  garantirPasta(pastaAnaliseContas);

  let browser;
  try {
    const sessao = await abrirSessaoLogada();
    browser = sessao.browser;
    const page = sessao.page;

    await definirPastaDownload(page, pastaPagamento);

    log('');
    log('########## Demonstrativo de Pagamento ##########');
    await irParaDemonstrativos(page);
    for (const mes of COMPETENCIAS) {
      if (encerrarGraciosamente) break;
      try {
        await baixarDemonstrativoPagamento(page, mes, pastaPagamento);
      } catch (err) {
        log(`❌ Erro em Pagamento / ${mes.label}: ${err.message}`);
        FALHAS.push(`Pagamento ${mes.label} (fatal)`);
        await salvarDebug(page, `erro_pagamento_${mes.label.replace('/', '-')}`);
        await irParaDemonstrativos(page).catch(() => {});
      }
    }

    if (!encerrarGraciosamente) {
      await definirPastaDownload(page, pastaAnaliseContas);
      log('');
      log('########## Demonstrativo de Análise da Conta Médica ##########');
      await irParaDemonstrativos(page);
      for (const mes of COMPETENCIAS) {
        if (encerrarGraciosamente) break;
        try {
          await baixarDemonstrativoAnaliseContas(page, mes, pastaAnaliseContas);
        } catch (err) {
          log(`❌ Erro em Análise de Conta / ${mes.label}: ${err.message}`);
          FALHAS.push(`Análise de Conta ${mes.label} (fatal)`);
          await salvarDebug(page, `erro_analise_${mes.label.replace('/', '-')}`);
          await irParaDemonstrativos(page).catch(() => {});
        }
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
  log('🚀 Iniciando automação Unimed Leste Fluminense — Demonstrativo de Pagamento + Análise da Conta Médica');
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
