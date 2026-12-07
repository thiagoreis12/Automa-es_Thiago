/**
 * Automação Fácil Informática WebPlan (GuiasTISS) — Demonstrativo de Pagamento +
 * Demonstrativo de Análise de Contas.
 *
 * Esse script é IDÊNTICO nos robôs "irmãos" desta família (Assefaz, Real Grandeza,
 * Unafisco) — a única coisa que muda entre eles é o `config.js` (usuário, senha, URL
 * e tipo de acesso). Se for corrigir um bug ou ajustar um seletor aqui, replique a
 * mesma mudança nos outros dois robôs.
 *
 * Fluxo do Demonstrativo de Pagamento:
 *  1. Login (Tipo de acesso, #login-entry, #password-entry, #BtnEntrar)
 *  2. Fecha modal de sucesso ("Ignorar"/"Continuar")
 *  3. Relatórios -> Demonstrativo de Pagamento
 *  4. Para cada competência (mês/ano): abre o calendário, escolhe o mês e Pesquisa
 *  5. Para cada guia/demonstrativo da lista: "Ver XML" -> "Salvar" -> "Fechar"
 *
 * Fluxo do Demonstrativo de Análise de Contas:
 *  1. Abre o menu (ícone grid) -> Faturas -> item de relatório dentro do submenu
 *     (o texto exato varia por portal — "Relatórios e Faturas" ou "Relatório de
 *     Faturas" — o robô casa por regex genérica, não texto fixo)
 *  2. Preenche Competência Inicial / Competência Final (todo o período de uma vez —
 *     essa tela aceita um intervalo direto, diferente da Demonstrativo de Pagamento)
 *  3. Pesquisar. Se vier "Nenhuma fatura encontrada", fecha o alerta e segue (não é
 *     erro — pode ser que esse convênio simplesmente não tenha fatura nesse período,
 *     ou nunca tenha tido nenhuma).
 *  4. Para cada fatura da lista: clica no ícone "Ver XML" (abre modal), seleciona o
 *     protocolo (rádio, se houver), clica "Exportar Todos", espera carregar e clica
 *     "Salvar" (baixa um .zip) -> extrai o(s) XML de dentro -> "Fechar".
 *
 * ATENÇÃO — confirmado em teste ao vivo: o XML do Demonstrativo de Análise de Contas
 * exportado por esse portal NÃO contém o detalhamento por Guia, só um cabeçalho/
 * resumo (às vezes com uma mensagem de glosa de versão do padrão TISS). É uma
 * limitação do próprio portal, não um erro do robô. Por isso o robô cria um arquivo
 * de aviso (`AVISO_SEM_GUIAS.txt`) dentro da pasta de saída desse tipo de
 * demonstrativo, avisando isso claramente.
 *
 * IMPORTANTE — este robô é SOMENTE LEITURA: nunca clica em "Enviar Xml" nem em
 * nenhum botão de envio/exclusão — só em "Pesquisar", "Ver XML", "Exportar Todos",
 * "Salvar" e navegação.
 *
 * Roda headless por padrão; se o portal bloquear o modo invisível, cai
 * automaticamente para uma janela real do Chrome minimizada (fora da área visível).
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');
const {
  detectarClinica,
  PORTAL_CLINICA_KEY,  NOME_CONVENIO,
  USUARIO,
  SENHA,
  URL_LOGIN,
  TIPO_ACESSO,
  COMPETENCIAS,
  PASTA_DEBUG,
  HEADLESS,
  USAR_API, // undefined nos robôs irmãos que ainda não ligaram o modo API → fluxo por telas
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
    fs.appendFileSync(path.join(__dirname, `log_${NOME_CONVENIO.toLowerCase().replace(/\s+/g, '')}.txt`), linha + '\n');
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
// disparam de forma confiável com page.click(). Tenta o clique nativo; se o elemento
// tiver onclick por atributo, executa direto como reforço.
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

async function clicarIcone(page, classeIcone) {
  return page.evaluate((cls) => {
    const el = document.querySelector(`i.${cls}`);
    if (!el) return false;
    const clicavel = el.closest('a, li, button, div[data-bind], [onclick]') || el;
    clicavel.click();
    return true;
  }, classeIcone);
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

// O "Exportar Todos" do Demonstrativo de Análise de Contas baixa um .zip com 1+ XML
// dentro. Extrai o(s) XML pra pasta final (com o prefixo de identificação) e descarta
// o .zip.
function extrairXmlsDoZip(caminhoZip, pastaDestino, prefixo) {
  const zip = new AdmZip(caminhoZip);
  const entradas = zip.getEntries().filter((e) => !e.isDirectory && /\.xml$/i.test(e.entryName));
  const destinos = [];
  entradas.forEach((entrada, idx) => {
    const sufixo = entradas.length > 1 ? `_${idx + 1}` : '';
    let destino = path.join(pastaDestino, `${prefixo}${sanitizeNome(path.basename(entrada.entryName, '.xml'))}${sufixo}.xml`);
    if (fs.existsSync(destino)) destino = path.join(pastaDestino, `${prefixo}${Date.now()}${sufixo}.xml`);
    fs.writeFileSync(destino, entrada.getData());
    destinos.push(destino);
  });
  fs.unlinkSync(caminhoZip);
  return destinos;
}

// ---------- Login ----------

async function selecionarTipoAcesso(page) {
  if (TIPO_ACESSO.texto) {
    const selecionou = await page.evaluate((texto) => {
      const sel = document.querySelector('#tipoAcesso');
      const opcao = sel && [...sel.options].find((o) => o.textContent.trim() === texto);
      if (!opcao) return false;
      sel.value = opcao.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, TIPO_ACESSO.texto);
    if (!selecionou) throw new Error(`Tipo de acesso "${TIPO_ACESSO.texto}" não encontrado no <select> #tipoAcesso.`);
  } else {
    await page.select('#tipoAcesso', TIPO_ACESSO.value);
  }
  await sleep(300);
}

async function aguardarLoginConcluido(page, timeoutMs = 25000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    let estado;
    try {
      estado = await page.evaluate(() => {
        // So conta como erro se for um elemento FOLHA (sem filhos — texto proprio, nao
        // agregado de descendentes escondidos) e estiver REALMENTE visivel na tela.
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
  log(`🔐 Fazendo login no Portal ${NOME_CONVENIO} ...`);
  await page.goto(URL_LOGIN, { waitUntil: 'networkidle2', timeout: 60000 });

  await page.waitForSelector('#tipoAcesso', { timeout: 20000 });
  await selecionarTipoAcesso(page);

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

// ---------- Demonstrativo de Pagamento ----------

async function abrirDemonstrativoPagamento(page) {
  log('📂 Abrindo "Relatórios" ...');
  await page.waitForSelector('i.grupo-menu-relatorios-icon', { timeout: 15000 }).catch(() => {});
  const clicouRelatorios = await clicarIcone(page, 'grupo-menu-relatorios-icon');
  if (!clicouRelatorios) {
    await salvarDebug(page, 'menu_relatorios_nao_encontrado');
    throw new Error('Menu "Relatórios" não encontrado.');
  }
  await sleep(1000);

  log('📂 Abrindo "Demonstrativo de Pagamento" ...');
  const clicouDemonstrativo = await clicarIcone(page, 'demonstrativo-pagamento-icon');
  if (!clicouDemonstrativo) {
    await salvarDebug(page, 'menu_demonstrativo_pagamento_nao_encontrado');
    throw new Error('Item "Demonstrativo de Pagamento" não encontrado.');
  }
  await page.waitForSelector('.input-group.date.small', { timeout: 20000 }).catch(() => {});
  await sleep(1500);
}

/**
 * O campo de Competência é um <input type="text"> (id gerado dinamicamente a cada
 * carregamento — não dá pra usar um seletor fixo) dentro de um wrapper
 * `.input-group.date.small`, ligado à picker do Knockout via evento `blur`. Mais
 * simples e confiável que abrir o calendário visual: preenche o valor direto e
 * dispara blur pra o binding atualizar.
 */
async function selecionarCompetencia(page, competencia) {
  const valor = `${String(competencia.mm).padStart(2, '0')}/${competencia.yyyy}`;

  await page
    .waitForFunction(() => document.querySelector('.itemSelected') !== null, { timeout: 15000 })
    .catch(() => {});

  const preencheu = await page.evaluate((valor) => {
    const grupos = [...document.querySelectorAll('.input-group.date.small')];
    const grupoVisivel = grupos.find((g) => g.offsetParent !== null);
    if (!grupoVisivel) return false;
    const input = grupoVisivel.querySelector('input[type="text"]');
    if (!input) return false;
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

async function buscarDemonstrativoPagamento(page) {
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

async function contarLinhasResultado(page) {
  return page.evaluate(() => document.querySelectorAll('i.codigo-icon[title="Ver XML"]').length);
}

async function baixarTodosXmlPagamento(page, pastaDownload, competenciaLabel) {
  const total = await contarLinhasResultado(page);
  log(`📊 ${total} guia(s)/demonstrativo(s) encontrado(s) para a competência ${competenciaLabel}.`);
  if (total === 0) {
    await salvarDebug(page, `zero_resultados_${competenciaLabel.replace('/', '-')}`);
    return;
  }

  for (let i = 0; i < total; i++) {
    if (encerrarGraciosamente) return;
    const prefixo = `${competenciaLabel.replace('/', '-')}_${String(i + 1).padStart(2, '0')}_`;

    if (arquivoJaBaixado(pastaDownload, prefixo)) {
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
        const destino = moverArquivoFinal(baixado.caminho, pastaDownload, prefixo);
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

async function processarDemonstrativoPagamento(page, pastaDestino) {
  log('');
  log('########## Demonstrativo de Pagamento ##########');
  await abrirDemonstrativoPagamento(page);

  for (const competencia of COMPETENCIAS) {
    if (encerrarGraciosamente) return;
    log('');
    log(`========== Competência ${competencia.label} ==========`);
    try {
      await selecionarCompetencia(page, competencia);
      await buscarDemonstrativoPagamento(page);
      await baixarTodosXmlPagamento(page, pastaDestino, competencia.label);
    } catch (err) {
      log(`❌ Erro na competência ${competencia.label}: ${err.message}`);
      FALHAS.push(`Pagamento ${competencia.label} (fatal)`);
      await salvarDebug(page, `erro_pagamento_${competencia.label.replace('/', '-')}`);
    }
  }
}

// ---------- Demonstrativo de Análise de Contas (Relatório de Faturas) ----------

async function abrirRelatorioDeFaturas(page) {
  log('📂 Abrindo Menu -> Faturas -> Relatório de Faturas ...');
  let chegou = false;
  for (let tentativa = 1; tentativa <= 6 && !chegou; tentativa++) {
    await clicarIcone(page, 'th-largo-icon');
    await sleep(1200);
    await clicarIcone(page, 'grupo-menu-faturas-icon');
    await sleep(1200);
    // O texto do item dentro do submenu Faturas varia por portal ("Relatórios e
    // Faturas" na Assefaz/Real Grandeza, "Relatório de Faturas" na Unafisco) — casa
    // por regex genérica em vez de texto fixo.
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('.icon-item, [data-id]')].find((e) => /relat[oó]rio/i.test((e.textContent || '').trim()));
      if (el) el.click();
    });
    await sleep(2000);
    chegou = /Relatorios?\/ViewRelatorioServicos|RelatorioServicos/i.test(page.url());
  }
  if (!chegou) {
    await salvarDebug(page, 'nao_chegou_relatorio_faturas');
    throw new Error('Não conseguiu navegar até o Relatório de Faturas (Análise de Contas).');
  }
  await sleep(1000);
}

// Diferente da Demonstrativo de Pagamento (1 competência por vez), essa tela aceita
// um INTERVALO direto (Competência Inicial + Competência Final) — preenche o período
// inteiro de uma vez só.
async function preencherPeriodoRelatorio(page, competenciaInicial, competenciaFinal) {
  const ini = `${String(competenciaInicial.mm).padStart(2, '0')}/${competenciaInicial.yyyy}`;
  const fim = `${String(competenciaFinal.mm).padStart(2, '0')}/${competenciaFinal.yyyy}`;

  const preencheu = await page.evaluate(
    (ini, fim) => {
      const grupos = [...document.querySelectorAll('.input-group.date')].filter((g) => g.offsetParent !== null);
      if (grupos.length < 2) return false;
      function preencher(grupo, valor) {
        const input = grupo.querySelector('input[type="text"]');
        input.value = valor;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('blur', { bubbles: true }));
      }
      preencher(grupos[0], ini);
      preencher(grupos[1], fim);
      return true;
    },
    ini,
    fim
  );

  if (!preencheu) {
    await salvarDebug(page, 'periodo_relatorio_input_nao_encontrado');
    throw new Error('Campos de Competência Inicial/Final não encontrados no Relatório de Faturas.');
  }
  log(`📅 Período preenchido: ${ini} a ${fim}.`);
  await sleep(500);
}

// Retorna 'vazio' | 'com-resultado'
async function pesquisarRelatorio(page) {
  const clicou = await page.evaluate(() => {
    const botoes = [...document.querySelectorAll('button')];
    const alvo = botoes.find((b) => (b.getAttribute('data-bind') || '').includes('click:pesquisar'));
    if (!alvo) return false;
    alvo.click();
    return true;
  });
  if (!clicou) {
    await salvarDebug(page, 'botao_pesquisar_relatorio_nao_encontrado');
    throw new Error('Botão "Pesquisar" do Relatório de Faturas não encontrado.');
  }
  await sleep(4000);

  const alertaVazio = await page.evaluate(() => {
    const corpo = document.body.innerText || '';
    return /nenhuma fatura encontrada/i.test(corpo);
  });
  if (alertaVazio) {
    await page.evaluate(() => {
      const botoes = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
      const ok = botoes.find((b) => /^ok$/i.test((b.textContent || '').trim()));
      if (ok) ok.click();
    });
    await sleep(500);
    return 'vazio';
  }
  return 'com-resultado';
}

async function contarCardsResultado(page) {
  return page.evaluate(() => document.querySelectorAll('div.card.m-2 i.codigo-icon[title="Ver XML"]').length);
}

async function lerCodigoDoCard(page, indice) {
  return page.evaluate((idx) => {
    const cards = [...document.querySelectorAll('div.card.m-2')].filter((c) => c.querySelector('i.codigo-icon[title="Ver XML"]'));
    const card = cards[idx];
    if (!card) return null;
    const m = (card.innerText || '').match(/C[oó]digo:\s*(\d+)/i);
    return m ? m[1] : null;
  }, indice);
}

async function fecharModalAnaliseContas(page) {
  const clicouFechar = await page.evaluate(() => {
    const botoes = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
    const alvo = botoes.find((b) => /^fechar$/i.test((b.textContent || '').trim()));
    if (alvo) {
      alvo.click();
      return true;
    }
    return false;
  });
  if (!clicouFechar) {
    await page.evaluate(() => document.querySelector('.modal.in .close, .modal.show .close')?.click());
  }
  await sleep(800);
}

async function baixarUmaFaturaAnaliseContas(page, indice, pastaDestino, competenciaLabel, codigo) {
  const prefixo = `${competenciaLabel.replace('/', '-')}_fatura${codigo}_`;
  if (arquivoJaBaixado(pastaDestino, prefixo)) {
    log(`⏭️ Fatura ${codigo}: já baixada.`);
    return;
  }

  log(`➡️ Abrindo "Ver XML" da fatura ${codigo} ...`);
  const abriu = await page.evaluate((idx) => {
    const cards = [...document.querySelectorAll('div.card.m-2')].filter((c) => c.querySelector('i.codigo-icon[title="Ver XML"]'));
    const card = cards[idx];
    const icone = card && card.querySelector('i.codigo-icon[title="Ver XML"]');
    if (!icone) return false;
    icone.click();
    return true;
  }, indice);
  if (!abriu) {
    log(`⚠️ Não consegui abrir "Ver XML" da fatura ${codigo}.`);
    FALHAS.push(`Análise Contas fatura ${codigo} (abrir XML)`);
    return;
  }
  await sleep(1500);

  // Seleciona o (primeiro) protocolo, se a modal pedir isso.
  await page.evaluate(() => {
    const radio = document.querySelector('input.protocolosAnaliseConta');
    if (radio && !radio.checked) {
      radio.click();
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await sleep(300);

  const clicouExportar = await page.evaluate(() => {
    const botoes = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
    const alvo = botoes.find((b) => (b.getAttribute('data-bind') || '').includes('exportarXml'));
    if (!alvo) return false;
    alvo.click();
    return true;
  });
  if (!clicouExportar) {
    await salvarDebug(page, `exportar_todos_nao_encontrado_${codigo}`);
    log(`⚠️ Botão "Exportar Todos" não encontrado na fatura ${codigo}.`);
    FALHAS.push(`Análise Contas fatura ${codigo} (exportar todos)`);
    await fecharModalAnaliseContas(page);
    return;
  }
  await sleep(1500);

  let salvarPronto = false;
  for (let i = 0; i < 20; i++) {
    salvarPronto = await page.evaluate(() => {
      const btn = document.getElementById('btn-salxar-xml-servico');
      return !!btn && btn.offsetParent !== null && !btn.disabled;
    });
    if (salvarPronto) break;
    await sleep(1500);
  }

  if (!salvarPronto) {
    await salvarDebug(page, `botao_salvar_servico_nao_pronto_${codigo}`);
    log(`⚠️ Botão "Salvar" não ficou pronto pra fatura ${codigo}.`);
    FALHAS.push(`Análise Contas fatura ${codigo} (botão salvar)`);
    await fecharModalAnaliseContas(page);
    return;
  }

  const arquivosAntes = listarArquivosNaPasta(pastaDestino);
  await page.evaluate(() => document.getElementById('btn-salxar-xml-servico').click());
  const baixado = await aguardarNovoDownload(pastaDestino, arquivosAntes, 60000);
  if (!baixado) {
    log(`⚠️ Download não confirmado — fatura ${codigo}.`);
    FALHAS.push(`Análise Contas fatura ${codigo} (download)`);
  } else if (/\.zip$/i.test(baixado.nome)) {
    const extraidos = extrairXmlsDoZip(baixado.caminho, pastaDestino, prefixo);
    extraidos.forEach((destino) => log(`✅ Salvo: ${destino}`));
    if (extraidos.length === 0) log(`⚠️ Fatura ${codigo}: zip baixado não continha XML.`);
  } else {
    const destino = moverArquivoFinal(baixado.caminho, pastaDestino, prefixo);
    log(`✅ Salvo: ${destino}`);
  }

  await fecharModalAnaliseContas(page);
}

function garantirAvisoSemGuias(pastaDestino) {
  const arquivo = path.join(pastaDestino, 'AVISO_SEM_GUIAS.txt');
  if (fs.existsSync(arquivo)) return;
  const texto =
    'AVISO IMPORTANTE\n' +
    '=================\n\n' +
    'Os arquivos XML deste "Demonstrativo de Análise de Contas" NÃO contêm o\n' +
    'detalhamento por Guia — só um cabeçalho/resumo da transação (às vezes com uma\n' +
    'mensagem de glosa relacionada à versão do padrão TISS).\n\n' +
    'Isso foi confirmado testando diretamente no portal (não é um erro do robô nem\n' +
    'um arquivo baixado incompleto): a exportação "Exportar Todos" desse relatório,\n' +
    'nesse portal, simplesmente não inclui o nível de Guia.\n\n' +
    'Se precisar do detalhamento por Guia, use o Demonstrativo de Pagamento (pasta\n' +
    'irmã desta) ou consulte o portal diretamente.\n';
  fs.writeFileSync(arquivo, texto, 'utf8');
}

async function processarAnaliseContas(page, pastaDestino) {
  log('');
  log('########## Demonstrativo de Análise de Contas ##########');
  garantirPasta(pastaDestino);
  garantirAvisoSemGuias(pastaDestino);
  log('⚠️ Lembrete: esse demonstrativo NÃO tem detalhamento por Guia (ver AVISO_SEM_GUIAS.txt na pasta de saída).');

  await abrirRelatorioDeFaturas(page);
  await preencherPeriodoRelatorio(page, COMPETENCIAS[0], COMPETENCIAS[COMPETENCIAS.length - 1]);
  const resultado = await pesquisarRelatorio(page);

  if (resultado === 'vazio') {
    log('ℹ️ Nenhuma fatura encontrada no período — nada pra baixar nesse tipo de demonstrativo.');
    return;
  }

  const total = await contarCardsResultado(page);
  log(`📊 ${total} fatura(s) encontrada(s) no período.`);

  const rotuloPeriodo = `${String(COMPETENCIAS[0].mm).padStart(2, '0')}${COMPETENCIAS[0].yyyy}-a-${String(COMPETENCIAS[COMPETENCIAS.length - 1].mm).padStart(2, '0')}${COMPETENCIAS[COMPETENCIAS.length - 1].yyyy}`;

  for (let i = 0; i < total; i++) {
    if (encerrarGraciosamente) return;
    const codigo = (await lerCodigoDoCard(page, i)) || `idx${i + 1}`;
    try {
      await baixarUmaFaturaAnaliseContas(page, i, pastaDestino, rotuloPeriodo, codigo);
    } catch (err) {
      log(`❌ Erro na fatura ${codigo}: ${err.message}`);
      FALHAS.push(`Análise Contas fatura ${codigo} (fatal)`);
      await salvarDebug(page, `erro_analise_contas_${codigo}`);
      await fecharModalAnaliseContas(page).catch(() => {});
    }
    await sleep(500);
  }
}

// ---------- Modo API (USAR_API=true no config.js) ----------
//
// Em vez de clicar em telas/modais, chama direto os mesmos endpoints que as telas do
// portal usam (com a sessão do login). Só XML, nos dois demonstrativos — PDF/CSV não
// servem na plataforma. Continua SOMENTE LEITURA: só endpoints de consulta/download.
//
// Ao contrário do que diz o aviso antigo (AVISO_SEM_GUIAS.txt), o XML de Análise de
// Conta TEM o detalhamento por guia/procedimento/glosa — conferido em 2026-11-03.

function urlPortal(relativo) {
  // As rotas internas ficam em "<origem>/GuiasTISS/". O URL_LOGIN pode vir como
  // ".../GuiasTISS/", ".../GuiasTISS/Logon" ou só a raiz do portal — normaliza.
  const u = new URL(URL_LOGIN);
  const m = /^(.*?\/GuiasTISS)(\/|$)/i.exec(u.pathname);
  const base = `${u.origin}${m ? m[1] : '/GuiasTISS'}/`;
  return new URL(relativo, base).toString();
}

async function apiPost(page, relativo, dados, comoJson = false) {
  const resp = await page.evaluate(
    async (url, dados, comoJson) => {
      const opts = { method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } };
      if (comoJson) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(dados);
      } else {
        const p = new URLSearchParams();
        Object.entries(dados).forEach(([k, v]) => v !== null && v !== undefined && p.append(k, v));
        opts.headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        opts.body = p.toString();
      }
      const r = await fetch(url, opts);
      return { status: r.status, texto: await r.text() };
    },
    urlPortal(relativo),
    dados,
    comoJson
  );
  let json = null;
  try {
    json = JSON.parse(resp.texto);
  } catch (_) {
    // resposta não-JSON (ex.: página de erro 500)
  }
  if (resp.status !== 200 || json === null) {
    throw new Error(`${relativo} respondeu status ${resp.status}${json === null ? ' (não-JSON)' : ''}`);
  }
  return json;
}

async function apiGetTexto(page, relativo) {
  return page.evaluate(async (url) => {
    const r = await fetch(url, { credentials: 'include' });
    return { status: r.status, texto: await r.text() };
  }, urlPortal(relativo));
}

function gravarArquivo(pasta, nome, conteudo) {
  const destino = path.join(pasta, sanitizeNome(nome));
  fs.writeFileSync(destino, conteudo);
  return destino;
}

async function processarPagamentoApi(page, pastaDestino) {
  log('');
  log('########## Demonstrativo de Pagamento (API, XML) ##########');
  await page.goto(urlPortal('DemonstrativoPagamento'), { waitUntil: 'networkidle2', timeout: 60000 });
  const vm = await page.evaluate(() => {
    const el = document.querySelector('#viewModelJSON');
    return el ? JSON.parse(el.value) : null;
  });
  if (!vm || !vm.CodigoPrestador) {
    await salvarDebug(page, 'api_pagamento_sem_prestador');
    throw new Error('Não achei o código do prestador na tela do Demonstrativo de Pagamento.');
  }

  for (const competencia of COMPETENCIAS) {
    if (encerrarGraciosamente) return;
    const rotulo = competencia.label.replace('/', '-');
    const nome = `${rotulo}_demonstrativo_pagamento.xml`;
    if (arquivoJaBaixado(pastaDestino, `${rotulo}_`)) {
      log(`⏭️ Pagamento ${competencia.label}: já baixado.`);
      continue;
    }
    try {
      const mm = String(competencia.mm).padStart(2, '0');
      const pesquisar = () =>
        apiPost(page, 'DemonstrativoPagamento/Pesquisar', {
          codigoPrestador: vm.CodigoPrestador,
          dataPagamento: `01/${mm}/${competencia.yyyy}`,
          competencia: true, // texto aqui faz o portal responder 500
          moeda: 'BRL',
        });
      let r = await pesquisar();
      // Alguns portais (ex.: Assefaz) limitam consultas: "Há várias solicitações em
      // andamento atualmente. Aguarde '1' minuto(s)..." — espera o tempo pedido e repete.
      for (let tentativa = 1; tentativa <= 3 && r.HasError && /aguarde/i.test(r.Message || ''); tentativa++) {
        const minutos = Number((/(\d+)'?\s*minuto/i.exec(r.Message) || [])[1] || 1);
        log(`⏳ Pagamento ${competencia.label}: portal pediu para aguardar ${minutos} min (tentativa ${tentativa}/3)...`);
        await sleep(minutos * 60000 + 5000);
        if (encerrarGraciosamente) return;
        r = await pesquisar();
      }
      const qtd = (r.Demonstrativos && r.Demonstrativos.pagamentos && r.Demonstrativos.pagamentos.length) || 0;
      if (r.HasError || !qtd || !r.Guid) {
        if (/n[aã]o existem pagamentos/i.test(r.Message || '') || (!r.HasError && !qtd)) {
          log(`ℹ️ Pagamento ${competencia.label}: sem pagamentos no período.`);
        } else {
          log(`⚠️ Pagamento ${competencia.label}: portal retornou erro: ${r.Message}`);
          FALHAS.push(`Pagamento ${competencia.label} (${r.Message})`);
        }
        continue;
      }

      const x = await apiGetTexto(page, `DemonstrativoPagamento/DownloadXmlPagamento?id=${encodeURIComponent(r.Guid)}`);
      let xml = x.status === 200 && /mensagemTISS/i.test(x.texto.slice(0, 1000)) ? x.texto : null;
      if (!xml) {
        const alt = await apiPost(page, 'DemonstrativoPagamento/XmlPagamento', { id: r.Guid });
        xml = alt && alt.xml && /mensagemTISS/i.test(alt.xml) ? alt.xml : null;
      }
      if (!xml) {
        log(`⚠️ Pagamento ${competencia.label}: o portal não devolveu o XML.`);
        FALHAS.push(`Pagamento ${competencia.label} (XML vazio)`);
        continue;
      }
      const destino = gravarArquivo(pastaDestino, nome, xml);
      log(`✅ Pagamento ${competencia.label} (${qtd} pagamento(s)): ${destino}`);
    } catch (err) {
      log(`❌ Pagamento ${competencia.label}: ${err.message}`);
      FALHAS.push(`Pagamento ${competencia.label} (${err.message})`);
    }
  }
}

async function processarAnaliseContasApi(page, pastaDestino) {
  log('');
  log('########## Demonstrativo de Análise de Contas (API, XML) ##########');
  // O aviso antigo dizia que o XML não tinha guias — não vale para o XML da API.
  const avisoAntigo = path.join(pastaDestino, 'AVISO_SEM_GUIAS.txt');
  if (fs.existsSync(avisoAntigo)) fs.unlinkSync(avisoAntigo);

  await page.goto(urlPortal('Relatorios/ViewRelatorioServicos'), { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction(() => window.viewModel && window.viewModel.filtro, { timeout: 30000 }).catch(() => {});
  const filtro = await page.evaluate(() => (window.viewModel && viewModel.filtro ? viewModel.filtro.getModel() : null));
  if (!filtro) {
    await salvarDebug(page, 'api_analise_sem_filtro');
    throw new Error('Tela do Relatório de Faturas não carregou o filtro.');
  }

  let ini = COMPETENCIAS[0];
  const fim = COMPETENCIAS[COMPETENCIAS.length - 1];
  const fmt = (c) => `${String(c.mm).padStart(2, '0')}/${c.yyyy}`;
  const buscar = (de) =>
    apiPost(page, 'Relatorios/GetFaturasServicosByEntidade', { ...filtro, competenciaIni: fmt(de), competenciaFim: fmt(fim) });
  let r = await buscar(ini);
  // Alguns portais limitam o início da busca e respondem só um texto, ex.:
  // "Somente é permitada a pesquisa de faturas com competência a partir de 11/2025."
  if (typeof r === 'string') {
    const minimo = /a partir de (\d{2})\/(\d{4})/i.exec(r);
    if (!minimo) throw new Error(`Relatório de Faturas: ${r}`);
    ini = { mm: Number(minimo[1]), yyyy: Number(minimo[2]) };
    if (ini.yyyy * 12 + ini.mm > fim.yyyy * 12 + fim.mm) {
      log(`ℹ️ O portal só permite pesquisar faturas a partir de ${fmt(ini)} — nada no período configurado.`);
      return;
    }
    log(`ℹ️ O portal só permite pesquisar faturas a partir de ${fmt(ini)} — ajustando o início.`);
    r = await buscar(ini);
  }
  const faturas = (r && r.Faturas) || [];
  log(`📊 ${faturas.length} fatura(s) entre ${fmt(ini)} e ${fmt(fim)}.`);

  for (const fatura of faturas) {
    if (encerrarGraciosamente) return;
    const cod = fatura.Chave;
    const comp = String(fatura.DataCompetencia || 'sem-competencia').replace('/', '-');
    if (!isForceRedownload() && fs.readdirSync(pastaDestino).some((f) => f.includes(`fatura${cod}_`))) {
      log(`⏭️ Fatura ${cod}: já baixada.`);
      continue;
    }
    try {
      const rp = await apiPost(page, 'Relatorios/GetProcolosFatura', { codigoFatura: cod });
      const protocolos = (rp && rp.protocolos) || [];
      if (protocolos.length === 0) {
        log(`ℹ️ Fatura ${cod} (${fatura.DataCompetencia}): sem protocolo — nada a baixar.`);
        continue;
      }
      for (const prot of protocolos) {
        if (String(prot).trim() === '0') {
          log(`ℹ️ Fatura ${cod} (${fatura.DataCompetencia}): protocolo 0 (sem protocolo TISS) — o portal não gera XML com guias, pulando.`);
          continue;
        }
        const arq = await apiPost(
          page,
          'Relatorios/DownloadXmlServico',
          { CodigoFatura: cod, CodigoPrestador: fatura.CodigoEntidade, TipoPrestador: fatura.TipoEntidade, Protocolo: prot },
          true
        );
        if (!arq || !arq.file) throw new Error(`protocolo ${prot}: resposta sem arquivo`);
        const xmls = new AdmZip(Buffer.from(arq.file, 'base64'))
          .getEntries()
          .filter((e) => !e.isDirectory && /\.xml$/i.test(e.entryName));
        if (xmls.length === 0) throw new Error(`protocolo ${prot}: zip sem XML`);
        xmls.forEach((e, i) => {
          const conteudo = e.getData().toString('utf8');
          if (!/<ans:relacaoGuias>/i.test(conteudo)) {
            // XML só com mensagem de erro do portal (ex.: glosa 1412) — não serve para a plataforma.
            const motivo = (/<ans:descricaoGlosa>([^<]*)/i.exec(conteudo) || [])[1] || 'sem guias';
            log(`⚠️ Fatura ${cod} protocolo ${prot}: XML sem guias, não salvo (${motivo.trim()}).`);
            return;
          }
          const sufixo = xmls.length > 1 ? `_${i + 1}` : '';
          const destino = gravarArquivo(pastaDestino, `${comp}_fatura${cod}_protocolo${prot}_analise_conta${sufixo}.xml`, e.getData());
          log(`✅ Fatura ${cod} (${fatura.DataCompetencia}) protocolo ${prot}: ${destino}`);
        });
      }
    } catch (err) {
      log(`❌ Fatura ${cod}: ${err.message}`);
      FALHAS.push(`Análise Contas fatura ${cod} (${err.message})`);
    }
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

  const pastaAbsoluta = path.resolve(pastaDownload);
  garantirPasta(pastaAbsoluta);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: pastaAbsoluta,
  });

  return { browser, page };
}

// O CDP so aceita 1 downloadPath por vez pra pagina — precisa trocar explicitamente
// quando o robo muda de tipo de demonstrativo (Pagamento -> Analise de Contas), senao
// os arquivos continuam caindo na pasta antiga e o robo fica esperando um download
// que nunca aparece na pasta nova.
async function definirPastaDownload(page, pasta) {
  // O Chrome resolve downloadPath relativo contra o proprio cwd, nao o do Node — sem
  // resolve() o arquivo cai fora da pasta e o robo espera um download que nunca chega.
  const absoluta = path.resolve(pasta);
  garantirPasta(absoluta);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: absoluta });
}

async function tentarSessao(pastaDownloadTemp, headless) {
  const { browser, page } = await criarBrowser(pastaDownloadTemp, headless);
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

async function abrirSessaoLogada(pastaDownloadTemp) {
  if (HEADLESS) {
    log('🕶️ Tentando login headless (invisível) ...');
    const s1 = await tentarSessao(pastaDownloadTemp, true);
    if (s1.logado) return s1;

    log('⚠️ Login headless não confirmado — tentando janela minimizada (fora da área visível) ...');
    const s2 = await tentarSessao(pastaDownloadTemp, false);
    if (s2.logado) return s2;

    throw new Error('Login falhou tanto headless quanto em janela minimizada.');
  }

  const s = await tentarSessao(pastaDownloadTemp, false);
  if (!s.logado) throw new Error('Login falhou (janela minimizada).');
  return s;
}

async function executarAutomacao() {
  log(`🏢 Convênio: ${NOME_CONVENIO} (${URL_LOGIN})`);
  log(`📅 ${COMPETENCIAS.length} competência(s): ${COMPETENCIAS.map((c) => c.label).join(', ')}`);

  const pastaPagamento = pastaDemonstrativo('Pagamento');
  const pastaAnaliseContas = pastaDemonstrativo('AnaliseContas');
  garantirPasta(pastaPagamento);
  garantirPasta(pastaAnaliseContas);

  let browser;
  try {
    const sessao = await abrirSessaoLogada(pastaPagamento);
    browser = sessao.browser;
    const page = sessao.page;

    if (USAR_API) {
      log('🔌 Modo API: baixando só os XML pelas chamadas internas do portal.');
      try {
        await processarPagamentoApi(page, pastaPagamento);
      } catch (err) {
        log(`❌ Demonstrativo de Pagamento (API): ${err.message}`);
        FALHAS.push(`Pagamento API (fatal: ${err.message})`);
      }
      if (!encerrarGraciosamente) await processarAnaliseContasApi(page, pastaAnaliseContas);
      return;
    }

    await processarDemonstrativoPagamento(page, pastaPagamento);

    if (!encerrarGraciosamente) {
      await definirPastaDownload(page, pastaAnaliseContas);
      await processarAnaliseContas(page, pastaAnaliseContas);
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
  log(`🚀 Iniciando automação ${NOME_CONVENIO} — Demonstrativo de Pagamento + Análise de Contas`);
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
