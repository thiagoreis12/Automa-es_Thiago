/**
 * Automação IAMSPE — Portal Prestador > Faturamento > Movimento Recebido
 *
 * Portal: https://portal-prestador.iamspe.sp.gov.br/faturamento
 *
 * Fluxo:
 *  1. Login (#usuario, #senha, botão "Entrar")
 *  2. Clica no card "Faturamento" (se ainda não estiver dentro da seção)
 *  3. Abre "Movimento Recebido"
 *  4. Para cada período (janela de até 2 meses dentro do intervalo configurado):
 *     - Filtrar periodo -> Customizado
 *     - Navega o calendário até o mês inicial, seleciona dia inicial e dia final
 *     - Aplicar
 *     - Baixa todos os anexos (ícone "Baixar Anexo")
 *     - Limpa o período (X) e segue pro próximo
 *
 * Script independente — não altera as outras automações.
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const {
  URL_PORTAL,
  DATA_INICIAL,
  DATA_FINAL,
  CHUNK_MESES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  HEADLESS,
  COLUNA_ANEXO,
  pastaFaturamentoClinica,
  detectarClinica,
} = require('./config.js');
const { loadCompanies, getCompanyById } = require('./companies.js');

const FALHAS = [];
let encerrarGraciosamente = false;

function getCompanyArg() {
  const args = process.argv.slice(2);
  if (args.includes('--all')) return '--all';
  const c = args.find((a) => a.startsWith('--company='));
  return c ? c.split('=')[1] : undefined;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const linha = `[${hora}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_iamspe.txt'), linha + '\n');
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

// ---------- Datas / períodos ----------

function formatarData(d) {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function formatarLabelPeriodo(inicio, fim) {
  const f = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${f(inicio)}_a_${f(fim)}`;
}

function gerarPeriodos(dataInicial, dataFinal, chunkMeses) {
  const periodos = [];
  let cursor = new Date(dataInicial);

  while (cursor <= dataFinal) {
    const inicio = new Date(cursor);
    let fim = new Date(cursor.getFullYear(), cursor.getMonth() + chunkMeses, 0); // último dia do N-ésimo mês da janela
    if (fim > dataFinal) fim = new Date(dataFinal);

    periodos.push({ inicio, fim, label: formatarLabelPeriodo(inicio, fim) });
    cursor = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() + 1);
  }

  return periodos;
}

function painelParaData(inicioPeriodo, data) {
  const diff = (data.getFullYear() - inicioPeriodo.getFullYear()) * 12 + (data.getMonth() - inicioPeriodo.getMonth());
  return diff <= 0 ? 0 : 1;
}

// ---------- Downloads ----------

function listarArquivosNaPasta(pasta) {
  if (!fs.existsSync(pasta)) return new Set();
  return new Set(fs.readdirSync(pasta).filter((nome) => !nome.endsWith('.crdownload') && !nome.endsWith('.tmp')));
}

async function aguardarNovoDownload(pasta, arquivosAntes, timeoutMs = 90000) {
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

function prefixoArquivo(periodo, indice) {
  return `${periodo.label}_${String(indice + 1).padStart(2, '0')}_`;
}

function arquivoJaBaixado(pasta, periodo, indice) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  const prefixo = prefixoArquivo(periodo, indice);
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

function moverArquivoFinal(caminhoOrigem, pastaDownload, periodo, indice) {
  const ext = path.extname(caminhoOrigem) || '';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(pastaDownload, `${prefixoArquivo(periodo, indice)}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaDownload, `${prefixoArquivo(periodo, indice)}${Date.now()}_${base}${ext}`);
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

// ---------- Ações na página (Angular / ngx-bootstrap) ----------

async function clicarBotaoPorTextoExato(page, texto) {
  return page.evaluate((txt) => {
    const candidatos = [...document.querySelectorAll('button, a')];
    const alvo = candidatos.find((b) => (b.textContent || '').trim() === txt);
    if (!alvo) return false;
    alvo.click();
    return true;
  }, texto);
}

async function clicarSpanExato(page, texto) {
  return page.evaluate((txt) => {
    const candidatos = [...document.querySelectorAll('span')];
    const alvo = candidatos.find((s) => (s.textContent || '').trim() === txt);
    if (!alvo) return false;
    const clicavel = alvo.closest('button, a, [role="button"], [trigger]') || alvo;
    clicavel.click();
    return true;
  }, texto);
}

async function aguardarLoginConcluido(page, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const estado = await page.evaluate(() => {
      const corpo = document.body?.innerText || '';
      const mensagemErro = [...document.querySelectorAll('p, span, div')]
        .map((el) => (el.textContent || '').trim())
        .find((t) =>
          /usu[aá]rio ou senha inv[aá]lidos|credenciais inv[aá]lidas|falha no login|conta desativada|n[aã]o autorizado/i.test(
            t
          )
        );
      return {
        erro: !!mensagemErro,
        mensagemErro: mensagemErro || '',
        logado: /Faturamento/i.test(corpo) || /Movimento Recebido/i.test(corpo),
      };
    });
    if (estado.erro) throw new Error(`Login rejeitado pelo portal: "${estado.mensagemErro}"`);
    if (estado.logado) return;
    await sleep(500);
  }
  await salvarDebug(page, 'login_timeout');
  throw new Error('Login não confirmado a tempo (nem "Faturamento" nem "Movimento Recebido" apareceram na tela).');
}

async function fazerLogin(page, empresa) {
  log(`🔐 Fazendo login no Portal Prestador IAMSPE (${empresa.name}) ...`);
  await page.goto(URL_PORTAL, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('#usuario', { timeout: 20000 });

  await page.click('#usuario', { clickCount: 3 });
  await page.type('#usuario', empresa.usuario, { delay: 25 });
  await page.click('#senha', { clickCount: 3 });
  await page.type('#senha', empresa.senha, { delay: 25 });

  const clicouEntrar = await clicarBotaoPorTextoExato(page, 'Entrar');
  if (!clicouEntrar) {
    log('⚠️ Botão "Entrar" não encontrado por texto — tentando Enter no campo de senha.');
    await page.focus('#senha');
    await page.keyboard.press('Enter');
  }

  await aguardarLoginConcluido(page);
  log(`✅ Login concluído. URL: ${page.url()}`);
}

async function abrirMovimentoRecebido(page) {
  const jaNaTela = await page.evaluate(() =>
    [...document.querySelectorAll('span')].some((s) => (s.textContent || '').trim() === 'Movimento Recebido')
  );

  if (!jaNaTela) {
    log('📂 Abrindo card "Faturamento" ...');
    const clicouCard = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.content-card')];
      const alvo = cards.find((c) => (c.querySelector('h4')?.textContent || '').trim() === 'Faturamento');
      if (!alvo) return false;
      alvo.click();
      return true;
    });
    if (!clicouCard) {
      await salvarDebug(page, 'card_faturamento_nao_encontrado');
      throw new Error('Card "Faturamento" não encontrado na página inicial.');
    }
    await sleep(1500);
  }

  log('📂 Abrindo "Movimento Recebido" ...');
  const clicouMenu = await clicarSpanExato(page, 'Movimento Recebido');
  if (!clicouMenu) {
    await salvarDebug(page, 'menu_movimento_recebido_nao_encontrado');
    throw new Error('Item "Movimento Recebido" não encontrado.');
  }
  await sleep(1500);
}

async function clicarSetaCalendario(page, direcao) {
  const alvoTexto = direcao === 'prev' ? '‹' : '›';
  return page.evaluate((txt) => {
    const candidatos = [...document.querySelectorAll('span, button, a')];
    const el = candidatos.find((e) => (e.textContent || '').trim() === txt && e.offsetParent !== null);
    if (!el) return false;
    const clicavel = el.closest('button, a, [role="button"]') || el;
    clicavel.click();
    return true;
  }, alvoTexto);
}

async function navegarParaMes(page, dataAlvo) {
  const hoje = new Date();
  const diffMeses = (hoje.getFullYear() - dataAlvo.getFullYear()) * 12 + (hoje.getMonth() - dataAlvo.getMonth());
  const direcao = diffMeses >= 0 ? 'prev' : 'next';
  const cliques = Math.abs(diffMeses);

  for (let i = 0; i < cliques; i++) {
    if (encerrarGraciosamente) return false;
    const ok = await clicarSetaCalendario(page, direcao);
    if (!ok) {
      log(`⚠️ Seta "${direcao === 'prev' ? '‹' : '›'}" do calendário não encontrada após ${i} clique(s).`);
      return false;
    }
    await sleep(250);
  }
  return true;
}

async function selecionarDiaNoCalendario(page, painelIndex, dia) {
  return page.evaluate(
    ({ painelIndex, dia }) => {
      const tabelas = [...document.querySelectorAll('bs-days-calendar-view table, table.days')];
      const tabela = tabelas[painelIndex];
      if (!tabela) return false;

      const spans = [...tabela.querySelectorAll('span[bsdatepickerdaydecorator]')];
      const alvo = spans.find((s) => {
        const texto = (s.textContent || '').trim();
        const foraDoMes =
          s.classList.contains('is-other-month') || s.closest('td')?.classList.contains('is-other-month');
        return texto === String(dia) && !foraDoMes;
      });
      if (!alvo) return false;
      alvo.click();
      return true;
    },
    { painelIndex, dia }
  );
}

async function selecionarPeriodoCustomizado(page, periodo) {
  const botaoFiltro = await page.$('#btn-filtro');
  if (!botaoFiltro) throw new Error('Botão "Filtrar periodo" (#btn-filtro) não encontrado.');
  await page.click('#btn-filtro');
  await sleep(600);

  const clicouCustom = await clicarBotaoPorTextoExato(page, 'Customizado');
  if (!clicouCustom) {
    await salvarDebug(page, 'customizado_nao_encontrado');
    throw new Error('Botão "Customizado" não encontrado.');
  }
  await sleep(600);

  await page.waitForSelector('span[bsdatepickerdaydecorator]', { timeout: 10000 }).catch(() => {});

  log(`📅 Navegando calendário até ${formatarData(periodo.inicio)} ...`);
  const navegou = await navegarParaMes(page, periodo.inicio);
  if (!navegou) {
    await salvarDebug(page, 'navegacao_calendario_falhou');
    throw new Error(`Não consegui navegar até ${periodo.inicio.getMonth() + 1}/${periodo.inicio.getFullYear()} no calendário.`);
  }
  await sleep(300);

  const diaInicioOk = await selecionarDiaNoCalendario(page, 0, periodo.inicio.getDate());
  if (!diaInicioOk) {
    await salvarDebug(page, 'dia_inicio_nao_encontrado');
    throw new Error(`Dia inicial ${periodo.inicio.getDate()} não encontrado no calendário.`);
  }
  await sleep(300);

  const painelFim = painelParaData(periodo.inicio, periodo.fim);
  const diaFimOk = await selecionarDiaNoCalendario(page, painelFim, periodo.fim.getDate());
  if (!diaFimOk) {
    await salvarDebug(page, 'dia_fim_nao_encontrado');
    throw new Error(`Dia final ${periodo.fim.getDate()} não encontrado no calendário.`);
  }
  await sleep(300);

  const botaoAplicar = await page.$('#btn-aplicar-filtro');
  if (!botaoAplicar) {
    await salvarDebug(page, 'botao_aplicar_nao_encontrado');
    throw new Error('Botão "Aplicar" (#btn-aplicar-filtro) não encontrado.');
  }
  await page.click('#btn-aplicar-filtro');
  await sleep(2500);
}

async function limparFiltroData(page) {
  const clicou = await page.evaluate(() => {
    const icones = [...document.querySelectorAll('i.fa-xmark')];
    const visivel = icones.find((i) => i.offsetParent !== null);
    if (!visivel) return false;
    visivel.click();
    return true;
  });
  if (!clicou) log('⚠️ Ícone "X" (limpar período) não encontrado — seguindo mesmo assim.');
  await sleep(600);
  return clicou;
}

// Conta/clica só os ícones de download que estão na coluna `colunaAlvo` da
// tabela de resultado (a tabela tem colunas "Analítico" = planilha e
// "Capa Envio" = PDF, identificadas pelo texto do <th> do cabeçalho).
async function contarAnexosNaColuna(page, colunaAlvo) {
  return page.evaluate((colunaAlvo) => {
    const tabelas = [...document.querySelectorAll('table')];
    let total = 0;
    for (const tabela of tabelas) {
      const linhaCabecalho = tabela.querySelector('tr');
      if (!linhaCabecalho) continue;
      const cabecalhos = [...linhaCabecalho.querySelectorAll('th')].map((th) => (th.textContent || '').trim());
      const indiceColuna = cabecalhos.findIndex((h) => h.toLowerCase() === colunaAlvo.toLowerCase());
      if (indiceColuna === -1) continue;

      const linhas = [...tabela.querySelectorAll('tr')].slice(1);
      for (const tr of linhas) {
        const td = tr.children[indiceColuna];
        if (td?.querySelector('i.fa-download[title="Baixar Anexo"]')) total++;
      }
    }
    return total;
  }, colunaAlvo);
}

async function clicarAnexoNaColuna(page, colunaAlvo, indiceAlvo) {
  return page.evaluate(
    ({ colunaAlvo, indiceAlvo }) => {
      const tabelas = [...document.querySelectorAll('table')];
      let contador = 0;
      for (const tabela of tabelas) {
        const linhaCabecalho = tabela.querySelector('tr');
        if (!linhaCabecalho) continue;
        const cabecalhos = [...linhaCabecalho.querySelectorAll('th')].map((th) => (th.textContent || '').trim());
        const indiceColuna = cabecalhos.findIndex((h) => h.toLowerCase() === colunaAlvo.toLowerCase());
        if (indiceColuna === -1) continue;

        const linhas = [...tabela.querySelectorAll('tr')].slice(1);
        for (const tr of linhas) {
          const td = tr.children[indiceColuna];
          const icone = td?.querySelector('i.fa-download[title="Baixar Anexo"]');
          if (!icone) continue;
          if (contador === indiceAlvo) {
            icone.click();
            return true;
          }
          contador++;
        }
      }
      return false;
    },
    { colunaAlvo, indiceAlvo }
  );
}

async function baixarAnexosDoPeriodo(page, pastaDownload, periodo) {
  await sleep(1500); // aguarda a tabela de resultado renderizar

  const total = await contarAnexosNaColuna(page, COLUNA_ANEXO);
  log(`📊 ${total} anexo(s) na coluna "${COLUNA_ANEXO}" para ${periodo.label}.`);
  if (total === 0) return;

  for (let i = 0; i < total; i++) {
    if (encerrarGraciosamente) return;

    if (arquivoJaBaixado(pastaDownload, periodo, i)) {
      log(`⏭️ Anexo ${i + 1}/${total} de ${periodo.label} já baixado.`);
      continue;
    }

    const arquivosAntes = listarArquivosNaPasta(pastaDownload);
    const clicou = await clicarAnexoNaColuna(page, COLUNA_ANEXO, i);

    if (!clicou) {
      log(`⚠️ Não cliquei no anexo ${i + 1}/${total} (${periodo.label}).`);
      FALHAS.push(`${periodo.label} anexo ${i + 1} (clique)`);
      continue;
    }

    const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 90000);
    if (!baixado) {
      log(`⚠️ Download não confirmado — anexo ${i + 1}/${total} (${periodo.label}).`);
      FALHAS.push(`${periodo.label} anexo ${i + 1} (download)`);
      continue;
    }

    const destino = moverArquivoFinal(baixado.caminho, pastaDownload, periodo, i);
    log(`✅ Salvo: ${destino}`);
    await sleep(800);
  }
}

async function processarPeriodo(page, periodo, pastaDownload) {
  log('');
  log(`========== Período ${formatarData(periodo.inicio)} a ${formatarData(periodo.fim)} ==========`);

  await selecionarPeriodoCustomizado(page, periodo);
  await baixarAnexosDoPeriodo(page, pastaDownload, periodo);
  await limparFiltroData(page);
}

// ---------- Browser / execução ----------

async function criarBrowser(pastaDownload) {
  const executablePath = resolverChrome();
  const launchOptions = {
    headless: HEADLESS ? 'new' : false,
    executablePath,
    ignoreHTTPSErrors: true,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--disable-popup-blocking',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '--lang=pt-BR',
      '--window-size=1920,1080',
    ],
    defaultViewport: { width: 1920, height: 1080 },
  };

  const browser = await puppeteer.launch(launchOptions);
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

async function processarEmpresa(empresa) {
  const pastaEmpresa = pastaFaturamentoClinica(sanitizeNome(empresa.name));
  garantirPasta(pastaEmpresa);

  const periodos = gerarPeriodos(DATA_INICIAL, DATA_FINAL, CHUNK_MESES);
  log('');
  log(`########## ${empresa.name} — ${periodos.length} período(s) ##########`);

  let browser;
  try {
    const sessao = await criarBrowser(pastaEmpresa);
    browser = sessao.browser;
    const page = sessao.page;

    await fazerLogin(page, empresa);
    await abrirMovimentoRecebido(page);

    for (const periodo of periodos) {
      if (encerrarGraciosamente) break;
      try {
        await processarPeriodo(page, periodo, pastaEmpresa);
      } catch (err) {
        log(`❌ Erro no período ${periodo.label} (${empresa.name}): ${err.message}`);
        FALHAS.push(`${empresa.name} / ${periodo.label} (fatal)`);
        await salvarDebug(page, `erro_${empresa.id}_${periodo.label}`);
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function executarAutomacao() {
  garantirPasta(PASTA_SAIDA);

  const todasEmpresas = loadCompanies();
  const arg = getCompanyArg();

  let empresas;
  if (!arg || arg === '--all' || arg.toLowerCase() === 'all') {
    empresas = todasEmpresas;
  } else {
    const uma = getCompanyById(todasEmpresas, arg);
    if (!uma) {
      log(`❌ Empresa não encontrada: "${arg}". Disponíveis: ${todasEmpresas.map((e) => e.id).join(', ')}`);
      process.exit(1);
    }
    empresas = [uma];
  }

  log(`🏢 Empresa(s): ${empresas.map((e) => e.name).join(', ')}`);

  for (const empresa of empresas) {
    if (encerrarGraciosamente) break;
    try {
      await processarEmpresa(empresa);
    } catch (err) {
      log(`❌ Erro fatal em ${empresa.name}: ${err.message}`);
      FALHAS.push(`${empresa.name} (fatal)`);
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
  log('🚀 Iniciando automação IAMSPE — Movimento Recebido');
  log(`📁 Pasta de saída: ${PASTA_SAIDA}`);
  log(`📅 Intervalo total: ${formatarData(DATA_INICIAL)} a ${formatarData(DATA_FINAL)}`);
  log(`🖥️ Modo: ${HEADLESS ? 'headless (invisível)' : 'janela visível'}`);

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
