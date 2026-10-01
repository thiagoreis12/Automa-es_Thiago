/**
 * Automação Conecta Saúde (Benner) — FAPES/BNDES + ASSEFAZ
 *
 * Portal: https://portalconectasaude.com.br/
 *
 * IMPORTANTE: esse portal exige verificação em duas etapas (código por e-mail) no
 * primeiro login. Rode `npm run login` UMA VEZ (interativo) antes de usar este
 * script — ele salva um perfil de navegador persistente em `perfil-navegador/`
 * (cookies + localStorage) que este script reaproveita depois, sem pedir código de
 * novo (o site "lembra" o dispositivo).
 *
 * Baixa dois tipos de documento, para cada operadora (FAPES e ASSEFAZ):
 *  1. Demonstrativo de Pagamento (XML) — por competência (mês/ano)
 *  2. Demonstrativo de Contas / Lotes (XML) — por janela de datas (padrão 60 dias),
 *     só para lotes com demonstrativo disponível (lotes já processados/pagos)
 *
 * Roda headless por padrão (a sessão já autenticada não deveria disparar 2FA de
 * novo); se por algum motivo cair na tela de login, o script para com um erro claro
 * pedindo pra rodar `npm run login` de novo.
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const {
  detectarClinica,
  PORTAL_CLINICA_KEY,  URL_BASE,
  OPERADORAS,
  COMPETENCIAS,
  DATA_INICIAL,
  DATA_FINAL,
  JANELA_DIAS_LOTES,
  PASTA_SAIDA,
  PASTA_DEBUG,
  PASTA_PERFIL,
  HEADLESS,
  pastaDemonstrativo,
} = require('./config.js');

const FALHAS = [];
let encerrarGraciosamente = false;
// Pausa após cada "Baixar XML" antes de trocar competência/lote: o portal ainda está
// conversando com a operadora e pode responder "Arquivo não localizado" se o filtro muda cedo.
const ESPERA_APOS_BAIXAR_MS = (() => {
  const v = Number(process.env.ESPERA_APOS_BAIXAR_MS);
  return process.env.ESPERA_APOS_BAIXAR_MS?.trim() && Number.isFinite(v) && v >= 0 ? v : 4000;
})();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const linha = `[${hora}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_conectasaude.txt'), linha + '\n');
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

function arquivoJaBaixado(pasta, prefixo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo));
}

function moverArquivoFinal(caminhoOrigem, pastaDownload, prefixo) {
  const ext = path.extname(caminhoOrigem) || '';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(pastaDownload, `${prefixo}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaDownload, `${prefixo}${Date.now()}_${base}${ext}`);
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

// ---------- Datas ----------

function formatarDataBr(d) {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function gerarJanelasDatas(dataInicial, dataFinal, diasJanela) {
  const janelas = [];
  let cursor = new Date(dataInicial);
  while (cursor <= dataFinal) {
    const inicio = new Date(cursor);
    let fim = new Date(cursor);
    fim.setDate(fim.getDate() + diasJanela - 1);
    if (fim > dataFinal) fim = new Date(dataFinal);
    janelas.push({ inicio, fim, label: `${formatarDataBr(inicio).replace(/\//g, '-')}_a_${formatarDataBr(fim).replace(/\//g, '-')}` });
    cursor = new Date(fim);
    cursor.setDate(cursor.getDate() + 1);
  }
  return janelas;
}

// ---------- Navegação / ações ----------

async function verificarLogado(page) {
  await page.goto(`${URL_BASE}/Dashboard/IndexPrestador`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1500);
  const temLogin = await page.evaluate(() => !!document.querySelector('#Email'));
  if (temLogin) {
    await salvarDebug(page, 'sessao_nao_autenticada');
    throw new Error(
      'A sessão salva não está mais autenticada (perfil expirado ou nunca foi feito login). Rode "npm run login" para logar de novo (vai pedir o código de verificação).'
    );
  }
  log('✅ Sessão autenticada confirmada (perfil persistido reconhecido pelo portal).');
}

async function selecionarOperadora(page, operadora, seletorSelect) {
  const ok = await page.evaluate(
    ({ seletorSelect, value }) => {
      const sel = document.querySelector(seletorSelect);
      if (!sel) return false;
      sel.value = value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      if (window.$ && window.$(sel).data && window.$(sel).data('select2')) {
        window.$(sel).trigger('change');
      }
      return true;
    },
    { seletorSelect, value: operadora.value }
  );
  if (!ok) throw new Error(`Select de operadora "${seletorSelect}" não encontrado.`);
  await sleep(1200);
}

// ---------- Demonstrativo de Pagamento (por competência) ----------

async function baixarDemonstrativosPagamento(page) {
  log('');
  log('########## Demonstrativo de Pagamento (por competência) ##########');
  await page.goto(`${URL_BASE}/Demonstrativos/Pagamento/Demonstrativos`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await page.waitForSelector('#OperadorasCredenciadas_HandleOperadoraSelected', { timeout: 20000 });
  await sleep(1000);

  for (const operadora of OPERADORAS) {
    if (encerrarGraciosamente) return;
    log(`\n=== Operadora: ${operadora.nome} ===`);

    await selecionarOperadora(page, operadora, '#OperadorasCredenciadas_HandleOperadoraSelected');

    const clicouTab = await page.evaluate(() => {
      const el = document.querySelector('a[href="#tab_competencia"]');
      if (!el) return false;
      el.click();
      return true;
    });
    if (!clicouTab) {
      await salvarDebug(page, `tab_competencia_nao_encontrada_${operadora.nome}`);
      log(`⚠️ Aba "Por Competência" não encontrada para ${operadora.nome} — pulando.`);
      FALHAS.push(`${operadora.nome} (aba competência)`);
      continue;
    }
    await sleep(800);

    const pastaOperadora = pastaDemonstrativo(operadora.nome, 'Pagamento');
    garantirPasta(pastaOperadora);

    for (const competencia of COMPETENCIAS) {
      if (encerrarGraciosamente) return;

      const prefixo = `${competencia.label.replace('/', '-')}_`;
      if (arquivoJaBaixado(pastaOperadora, prefixo)) {
        log(`⏭️ ${operadora.nome} / ${competencia.label}: já baixado.`);
        continue;
      }

      const preencheu = await page.evaluate((valor) => {
        const input = document.querySelector('#MesExibicao');
        if (!input) return false;
        input.value = valor;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('blur', { bubbles: true }));
        return true;
      }, `${String(competencia.mm).padStart(2, '0')}/${competencia.yyyy}`);

      if (!preencheu) {
        await salvarDebug(page, `campo_mes_nao_encontrado_${operadora.nome}`);
        throw new Error(`Campo de competência (#MesExibicao) não encontrado (${operadora.nome}).`);
      }
      await sleep(800);

      const arquivosAntes = listarArquivosNaPasta(PASTA_SAIDA);
      const clicouBaixar = await page.evaluate(() => {
        const el = document.querySelector('#btn-Baixar_XML');
        if (!el) return false;
        el.click();
        return true;
      });
      if (!clicouBaixar) {
        await salvarDebug(page, `botao_baixar_xml_nao_encontrado_${operadora.nome}`);
        throw new Error('Botão "Baixar XML" (#btn-Baixar_XML) não encontrado.');
      }

      const baixado = await aguardarNovoDownload(PASTA_SAIDA, arquivosAntes, 30000);
      if (!baixado) {
        log(`ℹ️ ${operadora.nome} / ${competencia.label}: sem arquivo (provavelmente não há demonstrativo nesse mês).`);
      } else {
        const destino = moverArquivoFinal(baixado.caminho, pastaOperadora, prefixo);
        log(`✅ Salvo: ${destino}`);
      }
      await sleep(ESPERA_APOS_BAIXAR_MS);
    }
  }
}

// ---------- Demonstrativo de Contas (Pesquisa de Lotes) ----------

async function abrirFiltroLotes(page) {
  const painelAberto = await page.evaluate(() => {
    const de = document.getElementById('DataRegistro.De');
    return !!de && de.offsetParent !== null;
  });
  if (painelAberto) return;

  const clicou = await page.evaluate(() => {
    const el = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Filtrar');
    if (!el) return false;
    (el.closest('a, button') || el).click();
    return true;
  });
  if (!clicou) {
    await salvarDebug(page, 'botao_filtrar_lotes_nao_encontrado');
    throw new Error('Botão "Filtrar" não encontrado na tela de Pesquisa de Lotes.');
  }
  await sleep(1200);
}

async function pesquisarLotes(page, operadora, janela) {
  await abrirFiltroLotes(page);
  await selecionarOperadora(page, operadora, '#HandleOperadora');

  const preencheu = await page.evaluate(
    ({ de, ate }) => {
      const inputDe = document.getElementById('DataRegistro.De');
      const inputAte = document.getElementById('DataRegistro.Ate');
      if (!inputDe || !inputAte) return false;
      inputDe.value = de;
      inputDe.dispatchEvent(new Event('input', { bubbles: true }));
      inputDe.dispatchEvent(new Event('change', { bubbles: true }));
      inputAte.value = ate;
      inputAte.dispatchEvent(new Event('input', { bubbles: true }));
      inputAte.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    { de: formatarDataBr(janela.inicio), ate: formatarDataBr(janela.fim) }
  );
  if (!preencheu) {
    await salvarDebug(page, 'campos_data_lote_nao_encontrados');
    throw new Error('Campos de data (DataRegistro.De/Ate) não encontrados.');
  }
  await sleep(500);

  const clicouPesquisar = await page.evaluate(() => {
    const el = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Pesquisar');
    if (!el) return false;
    (el.closest('a, button') || el).click();
    return true;
  });
  if (!clicouPesquisar) {
    await salvarDebug(page, 'botao_pesquisar_lotes_nao_encontrado');
    throw new Error('Botão "Pesquisar" não encontrado na tela de Pesquisa de Lotes.');
  }
  await sleep(2500);
}

async function contarLotes(page) {
  return page.evaluate(() => document.querySelectorAll('input[type="checkbox"][ng-checked]').length);
}

async function baixarXmlDoLote(page, indice) {
  // Desmarca qualquer checkbox marcado e marca so o da linha pedida (selecao exclusiva).
  const numeroLote = await page.evaluate((idx) => {
    const checks = [...document.querySelectorAll('input[type="checkbox"][ng-checked]')];
    checks.forEach((c, i) => {
      if (i !== idx && c.checked) c.click();
    });
    if (!checks[idx]) return null;
    if (!checks[idx].checked) checks[idx].click();
    const linha = checks[idx].closest('tr');
    const celulas = linha ? [...linha.querySelectorAll('td')] : [];
    // Colunas: [0]=icone expandir [1]=checkbox [2]=Operadora [3]=Data Inclusao
    // [4]=Data Envio [5]=Nº Lote
    return celulas[5] ? celulas[5].textContent.trim() : `linha${idx}`;
  }, indice);

  if (numeroLote === null) return { ok: false };
  await sleep(1000);

  const dropdownVisivel = await page.evaluate(() => {
    const el = document.querySelector('#gerar-demonstrativo');
    return !!el && el.offsetParent !== null;
  });

  if (!dropdownVisivel) {
    return { ok: false, semDemonstrativo: true, numeroLote };
  }

  await page.evaluate(() => document.querySelector('#gerar-demonstrativo')?.click());
  await sleep(800);

  const xmlVisivel = await page.evaluate(() => {
    const el = document.querySelector('#gerar-demonstrativo-xml');
    return !!el && el.offsetParent !== null;
  });
  if (!xmlVisivel) return { ok: false, numeroLote };

  const arquivosAntes = listarArquivosNaPasta(PASTA_SAIDA);
  await page.evaluate(() => document.querySelector('#gerar-demonstrativo-xml')?.click());
  const baixado = await aguardarNovoDownload(PASTA_SAIDA, arquivosAntes, 30000);

  return { ok: !!baixado, numeroLote, arquivo: baixado };
}

async function baixarDemonstrativosContas(page) {
  log('');
  log('########## Demonstrativo de Contas / Lotes (por período) ##########');
  await page.goto(`${URL_BASE}/Pagamentos/PesquisaLote/Index`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1500);

  const janelas = gerarJanelasDatas(DATA_INICIAL, DATA_FINAL, JANELA_DIAS_LOTES);
  log(`📅 ${janelas.length} janela(s) de até ${JANELA_DIAS_LOTES} dias a processar.`);

  for (const operadora of OPERADORAS) {
    if (encerrarGraciosamente) return;
    log(`\n=== Operadora: ${operadora.nome} ===`);
    const pastaOperadora = pastaDemonstrativo(operadora.nome, 'Contas');
    garantirPasta(pastaOperadora);

    for (const janela of janelas) {
      if (encerrarGraciosamente) return;

      log(`--- ${operadora.nome} / ${formatarDataBr(janela.inicio)} a ${formatarDataBr(janela.fim)} ---`);
      try {
        await pesquisarLotes(page, operadora, janela);
      } catch (err) {
        log(`❌ Erro ao pesquisar lotes (${operadora.nome} / ${janela.label}): ${err.message}`);
        FALHAS.push(`${operadora.nome} / ${janela.label} (pesquisa)`);
        continue;
      }

      const total = await contarLotes(page);
      log(`📊 ${total} lote(s) encontrado(s).`);

      for (let i = 0; i < total; i++) {
        if (encerrarGraciosamente) return;

        const resultado = await baixarXmlDoLote(page, i);
        const numeroLoteSeguro = sanitizeNome(resultado.numeroLote || `linha${i}`);
        const prefixo = `${numeroLoteSeguro}_`;

        if (arquivoJaBaixado(pastaOperadora, prefixo)) {
          log(`⏭️ Lote ${resultado.numeroLote}: já baixado.`);
          continue;
        }

        if (resultado.semDemonstrativo) {
          log(`ℹ️ Lote ${resultado.numeroLote}: sem demonstrativo disponível ainda (não processado) — pulando.`);
        } else if (!resultado.ok) {
          log(`⚠️ Lote ${resultado.numeroLote}: falha ao baixar XML.`);
          FALHAS.push(`${operadora.nome} / lote ${resultado.numeroLote} (download)`);
        } else {
          const destino = moverArquivoFinal(resultado.arquivo.caminho, pastaOperadora, prefixo);
          log(`✅ Salvo: ${destino}`);
        }
        await sleep(ESPERA_APOS_BAIXAR_MS);
      }
    }
  }
}

// ---------- Browser / execução ----------

async function criarBrowser() {
  const browser = await puppeteer.launch({
    headless: HEADLESS ? 'new' : false,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    userDataDir: PASTA_PERFIL,
    ignoreHTTPSErrors: true,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--lang=pt-BR',
      ...(HEADLESS ? [] : ['--start-minimized', '--window-position=-32000,-32000']),
    ],
    defaultViewport: { width: 1920, height: 1080 },
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  page.setDefaultTimeout(60000);
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  garantirPasta(PASTA_SAIDA);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: PASTA_SAIDA });

  return { browser, page };
}

async function executarAutomacao() {
  garantirPasta(PASTA_SAIDA);

  if (!fs.existsSync(PASTA_PERFIL) || fs.readdirSync(PASTA_PERFIL).length === 0) {
    throw new Error('Nenhum perfil de navegador salvo ainda. Rode "npm run login" primeiro (login com verificação por código, uma vez só).');
  }

  let browser;
  try {
    const sessao = await criarBrowser();
    browser = sessao.browser;
    const page = sessao.page;

    await verificarLogado(page);
    const clinicaInfo = await detectarClinica(page);
    log(`Pasta clínica: ${clinicaInfo.name} (fonte: ${clinicaInfo.source})`);
    await baixarDemonstrativosPagamento(page);
    if (!encerrarGraciosamente) await baixarDemonstrativosContas(page);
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
  log('🚀 Iniciando automação Conecta Saúde (FAPES/BNDES + ASSEFAZ)');
  log(`📁 Pasta de saída: ${PASTA_SAIDA}`);
  log(`📅 Competências (Pagamento): ${COMPETENCIAS[0]?.label} a ${COMPETENCIAS[COMPETENCIAS.length - 1]?.label}`);
  log(`📅 Período (Contas/Lotes): ${formatarDataBr(DATA_INICIAL)} a ${formatarDataBr(DATA_FINAL)}, janelas de ${JANELA_DIAS_LOTES} dias`);
  log(`🖥️ Modo: ${HEADLESS ? 'headless (invisível)' : 'janela minimizada'}`);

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
