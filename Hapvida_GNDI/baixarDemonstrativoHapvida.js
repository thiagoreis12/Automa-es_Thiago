/**
 * Automação Hapvida / GNDI — Produção | Demonstrativo (Gerar XML)
 *
 * Portal: https://portalprestador.gndi.com.br/
 *
 * Fluxo (espelha o snippet manual do console):
 *  1. Login (CNPJ + senha)
 *  2. Menu hamburguer -> "Produção | Demonstrativo"
 *  3. Fecha overlay clicando no breadcrumb "Produção Médica"
 *  4. Para cada mês: seleciona competência, busca, percorre cada linha da tabela
 *  5. Em cada linha: Demonstrativo -> Gerar XML -> notificações -> Download
 *  6. Volta e refaz a busca (o "Voltar" reseta o filtro de data)
 *
 * Script independente — não altera as automações Amil/Klini/etc.
 */

const puppeteer = require('puppeteer');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const {
  USUARIO,
  SENHA,
  URL_PORTAL,
  MESES_ALVO,
  HEADLESS,
  detectarClinica,
  pastaDemonstrativo,
} = require('./config.js');
const { criarCapturaHeader, baixarXmlViaApi, instalarCapturaHeadersApi } = require('./downloadApi.js');

const MESES_INGLES = {
  '01': 'January',
  '02': 'February',
  '03': 'March',
  '04': 'April',
  '05': 'May',
  '06': 'June',
  '07': 'July',
  '08': 'August',
  '09': 'September',
  '10': 'October',
  '11': 'November',
  '12': 'December',
};

const FALHAS = [];
let encerrarGraciosamente = false;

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
    fs.appendFileSync(path.join(__dirname, 'log_hapvida.txt'), linha + '\n');
  } catch (_) {
    // ignora erro de log
  }
}

async function garantirPasta(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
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

function parseMesAno(mesTexto) {
  const [mm, yyyy] = mesTexto.split('/');
  if (!mm || !yyyy || !MESES_INGLES[mm]) {
    throw new Error(`Mês inválido (use MM/YYYY): ${mesTexto}`);
  }
  return { mm, yyyy, ingles: MESES_INGLES[mm], label: mesTexto };
}

function listarArquivosNaPasta(pasta) {
  if (!fs.existsSync(pasta)) return new Set();
  return new Set(
    fs.readdirSync(pasta).filter((nome) => !nome.endsWith('.crdownload') && !nome.endsWith('.tmp'))
  );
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

async function aplicarStealth(page) {
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  );
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });
}

async function evaluateHelper(page, fn, ...args) {
  return comTimeout(page.evaluate(fn, ...args), 20000, 'Timeout em page.evaluate() (possível diálogo/travamento).');
}

async function acharTodosClicaveisPorPathData(page, trechoDoD) {
  return evaluateHelper(
    page,
    (trecho) => {
      const paths = [...document.querySelectorAll('path')];
      const clicaveis = [];
      for (const p of paths) {
        const d = p.getAttribute('d') || '';
        if (d.startsWith(trecho)) {
          const clicavel =
            p.closest('button') ||
            p.closest('a') ||
            p.closest('[role="button"]') ||
            p.closest('svg')?.parentElement;
          if (clicavel) clicaveis.push(clicavel);
        }
      }
      return clicaveis.length;
    },
    trechoDoD
  );
}

async function clicarPorPathData(page, trechoDoD, indice = 0) {
  const clicou = await evaluateHelper(
    page,
    (trecho, idx) => {
      const paths = [...document.querySelectorAll('path')];
      const clicaveis = [];
      for (const p of paths) {
        const d = p.getAttribute('d') || '';
        if (d.startsWith(trecho)) {
          const clicavel =
            p.closest('button') ||
            p.closest('a') ||
            p.closest('[role="button"]') ||
            p.closest('svg')?.parentElement;
          if (clicavel) clicaveis.push(clicavel);
        }
      }
      if (!clicaveis[idx]) return false;
      clicaveis[idx].click();
      return true;
    },
    trechoDoD,
    indice
  );
  return clicou;
}

async function clicarBotaoPorTexto(page, texto) {
  return evaluateHelper(
    page,
    (txt) => {
      const candidatos = [...document.querySelectorAll('button, a')];
      const alvo = candidatos.find((b) => b.textContent.trim().includes(txt));
      if (!alvo) return false;
      alvo.click();
      return true;
    },
    texto
  );
}

async function fecharModaisIniciais(page) {
  try {
    const confirmar = await page.$('button[type="submit"]');
    if (confirmar) {
      const texto = await page.evaluate((el) => el.textContent.trim(), confirmar);
      if (texto === 'Confirmar') {
        await confirmar.click();
        log('📋 Modal inicial confirmado.');
        await sleep(800);
      }
    }
  } catch (_) {
    // modal opcional
  }
}

async function fazerLogin(page) {
  log('🔐 Fazendo login no portal Hapvida/GNDI ...');
  await page.goto(URL_PORTAL, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('#cnpj', { timeout: 20000 });
  await page.click('#cnpj', { clickCount: 3 });
  await page.type('#cnpj', USUARIO, { delay: 25 });
  await page.click('#password', { clickCount: 3 });
  await page.type('#password', SENHA, { delay: 25 });

  await Promise.all([
    page.click('button[type="submit"]'),
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
  ]);

  await sleep(1500);
  await fecharModaisIniciais(page);
  log('✅ Login concluído. URL: ' + page.url());
}

async function abrirProducaoDemonstrativo(page) {
  log('📂 Abrindo menu -> Produção | Demonstrativo ...');

  const abriuMenu = await clicarPorPathData(page, 'M224,128');
  if (!abriuMenu) throw new Error('Menu hamburguer não encontrado.');
  await sleep(1000);

  const clicouLink = await evaluateHelper(page, () => {
    const link = [...document.querySelectorAll('a')].find(
      (a) => a.getAttribute('href') === '/medical-production' || a.textContent.includes('Produção | Demonstrativo')
    );
    if (!link) return false;
    link.click();
    return true;
  });
  if (!clicouLink) throw new Error('Link "Produção | Demonstrativo" não encontrado.');

  await sleep(1500);

  log('🖱️ Fechando overlay (clique no breadcrumb Produção Médica) ...');
  const fechouOverlay = await evaluateHelper(page, () => {
    const breadcrumb = [...document.querySelectorAll('div, ol')].find((el) =>
      el.textContent.includes('Produção Médica')
    );
    if (!breadcrumb) return false;
    breadcrumb.click();
    return true;
  });
  if (!fechouOverlay) log('⚠️ Breadcrumb "Produção Médica" não encontrado — seguindo mesmo assim.');

  await page.waitForSelector('#productionMonth', { timeout: 20000 });
  log('✅ Tela de Produção | Demonstrativo pronta.');
}

async function esperarTelaDeBusca(page, tentativas = 15, intervalo = 1000) {
  for (let i = 0; i < tentativas; i++) {
    const input = await page.$('#productionMonth');
    if (input) return true;
    await sleep(intervalo);
  }
  log('⚠️ Tela de busca não reapareceu a tempo.');
  return false;
}

async function estaNaTelaBusca(page) {
  return !!(await page.$('#productionMonth'));
}

async function recuperarTelaBusca(page) {
  if (await estaNaTelaBusca(page)) return true;

  log('🔄 Recuperando tela de busca ...');

  for (let t = 0; t < 2; t++) {
    await clicarBotaoPorTexto(page, 'Voltar');
    await sleep(2000);
    if (await esperarTelaDeBusca(page, 5, 800)) return true;
  }

  try {
    const base = URL_PORTAL.replace(/\/$/, '');
    await page.goto(`${base}/medical-production`, { waitUntil: 'networkidle2', timeout: 30000 });
    await sleep(1500);
    await evaluateHelper(page, () => {
      const el = [...document.querySelectorAll('div, ol')].find((e) => e.textContent.includes('Produção Médica'));
      if (el) el.click();
    });
    await page.waitForSelector('#productionMonth', { timeout: 15000 });
    log('✅ Tela recuperada via URL direta.');
    return true;
  } catch (_) {
    await abrirProducaoDemonstrativo(page);
    return estaNaTelaBusca(page);
  }
}

async function selecionarMesNoDatePicker(page, mes) {
  if (!(await recuperarTelaBusca(page))) {
    log('⚠️ Campo #productionMonth não encontrado.');
    return false;
  }

  const input = await page.$('#productionMonth');
  const valorMes = `${mes.mm}/${mes.yyyy}`;

  // Estrategia 1: digitar mm/aaaa direto no campo (mais estavel que depender do popup).
  await input.click({ clickCount: 3 });
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await input.type(valorMes, { delay: 40 });
  await page.keyboard.press('Tab');
  await sleep(600);

  const valorAtual = await page.evaluate(() => document.querySelector('#productionMonth')?.value || '');
  if (valorAtual.includes(mes.mm) && valorAtual.includes(mes.yyyy)) {
    return true;
  }

  // Estrategia 2: calendario react-datepicker com navegacao de ano.
  await input.click();
  await page.waitForSelector('.react-datepicker', { timeout: 5000 }).catch(() => {});
  await sleep(800);

  const labelAlvo = `Choose ${mes.ingles} ${mes.yyyy}`;
  const anoAlvo = parseInt(mes.yyyy, 10);

  for (let nav = 0; nav < 12; nav++) {
    const anoVisivel = await evaluateHelper(page, () => {
      const txt =
        document.querySelector('.react-datepicker-year-header')?.textContent ||
        document.querySelector('.react-datepicker__current-month')?.textContent ||
        '';
      const match = txt.match(/\d{4}/);
      return match ? parseInt(match[0], 10) : null;
    });

    if (anoVisivel === anoAlvo) break;

    const selector =
      anoVisivel !== null && anoVisivel < anoAlvo
        ? '.react-datepicker__navigation--next'
        : '.react-datepicker__navigation--previous';
    const btn = await page.$(selector);
    if (!btn) break;
    await btn.click();
    await sleep(350);
  }

  const selecionou = await evaluateHelper(
    page,
    (label) => {
      const opcao = [...document.querySelectorAll('.react-datepicker__month-text, [role="option"]')].find(
        (el) => el.getAttribute('aria-label') === label
      );
      if (!opcao) return false;
      opcao.click();
      return true;
    },
    labelAlvo
  );

  if (!selecionou) {
    log(`⚠️ Não achei "${labelAlvo}" no calendário (valor digitado: "${valorAtual}").`);
    return false;
  }

  await sleep(500);
  return true;
}

async function clicarBuscar(page) {
  const clicou = await clicarPorPathData(page, 'M229.66,218.34');
  if (!clicou) {
    log('⚠️ Botão de busca não encontrado.');
    return false;
  }
  await sleep(3000);
  return true;
}

async function refazerBusca(page, mes) {
  const selecionou = await selecionarMesNoDatePicker(page, mes);
  if (!selecionou) return false;
  return clicarBuscar(page);
}

async function contarLinhasDemonstrativo(page) {
  return acharTodosClicaveisPorPathData(page, 'M216,64H56');
}

async function clicarDemonstrativoDaLinha(page, indice) {
  const clicou = await clicarPorPathData(page, 'M216,64H56', indice);
  if (!clicou) {
    log(`⚠️ Ícone Demonstrativo da linha ${indice} não encontrado.`);
    return false;
  }
  await sleep(2000);
  return true;
}

function prefixoMes(mes) {
  return `${mes.mm}_${mes.yyyy}_`;
}

function prefixoLinha(mes, indiceLinha) {
  return `${mes.mm}_${mes.yyyy}_${String(indiceLinha + 1).padStart(2, '0')}_`;
}

function moverArquivoFinal(caminhoOrigem, pastaDownload, mes, indiceLinha) {
  const ext = path.extname(caminhoOrigem) || '.xml';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(
    pastaDownload,
    `${mes.mm}_${mes.yyyy}_${String(indiceLinha + 1).padStart(2, '0')}_${base}${ext}`
  );
  if (fs.existsSync(destino)) {
    destino = path.join(
      pastaDownload,
      `${mes.mm}_${mes.yyyy}_${String(indiceLinha + 1).padStart(2, '0')}_${Date.now()}_${base}${ext}`
    );
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

function contarArquivosMes(pastaDownload, mes) {
  if (!fs.existsSync(pastaDownload)) return 0;
  const prefixo = prefixoMes(mes);
  return fs
    .readdirSync(pastaDownload)
    .filter((f) => f.toLowerCase().endsWith('.xml') && f.startsWith(prefixo)).length;
}

function linhaJaBaixada(pastaDownload, mes, indice) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pastaDownload)) return false;
  const prefixo = prefixoLinha(mes, indice);
  return fs.readdirSync(pastaDownload).some((f) => f.startsWith(prefixo) && f.endsWith('.xml'));
}

async function clicarGerarXML(page) {
  for (let t = 1; t <= 12; t++) {
    const clicou = await clicarBotaoPorTexto(page, 'Gerar XML');
    if (clicou) {
      await sleep(6000);
      return true;
    }
    await sleep(1000);
  }
  log('⚠️ Botão "Gerar XML" não encontrado.');
  return false;
}

async function abrirNotificacoesEBaixar(page, pastaDownload) {
  const arquivosAntes = listarArquivosNaPasta(pastaDownload);

  for (let tentativa = 1; tentativa <= 25; tentativa++) {
    let sino;
    try {
      sino = await comTimeout(
        page.$('[aria-label="Abrir menu de notificações"]'),
        15000,
        'Timeout localizando o sino de notificações.'
      );
    } catch (err) {
      log(`⚠️ ${err.message} (tentativa ${tentativa}/25)`);
      await sleep(2000);
      continue;
    }
    if (!sino) {
      await sleep(2000);
      continue;
    }

    try {
      await comTimeout(sino.click(), 15000, 'Timeout clicando no sino de notificações.');
      await sleep(1500);

      // O botão "(Download)" gera um blob: URL (React/shadcn) — a interceptação de
      // download do CDP (Browser.setDownloadBehavior) é instável com blobs (o download
      // é reportado "cancelado" quase sempre, confirmado ao vivo). Em vez de depender do
      // download do navegador, sobrescrevemos URL.createObjectURL para capturar o Blob
      // e ler o conteúdo direto via JS, sem passar pelo mecanismo de download do Chrome.
      await evaluateHelper(page, () => {
        if (window.__blobHookInstalado) return;
        window.__blobHookInstalado = true;
        window.__capturedBlob = null;
        const original = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (blob) => {
          if (blob instanceof Blob) {
            blob
              .text()
              .then((text) => {
                window.__capturedBlob = { text, type: blob.type, size: blob.size, ts: Date.now() };
              })
              .catch(() => {});
          }
          return original(blob);
        };
      });

      const clicouDownload = await evaluateHelper(page, () => {
        const candidatos = [...document.querySelectorAll('a, span, button, div')].filter((s) => {
          const t = (s.textContent || '').trim();
          return /download/i.test(t) && t.length < 40;
        });
        // Prefer o elemento mais "folha" (sem filhos que também batem), pra clicar no link real e não num container.
        const downloadEls = candidatos.filter(
          (el) => !candidatos.some((outro) => outro !== el && el.contains(outro))
        );
        if (downloadEls.length === 0) return false;
        const alvo = downloadEls[0];
        const clicavel = alvo.closest('a, button') || alvo;
        clicavel.click();
        return true;
      });

      if (clicouDownload) {
        const blobCapturado = await (async () => {
          const inicio = Date.now();
          while (Date.now() - inicio < 15000) {
            const b = await evaluateHelper(page, () => window.__capturedBlob).catch(() => null);
            if (b) {
              await evaluateHelper(page, () => {
                window.__capturedBlob = null;
              }).catch(() => {});
              return b;
            }
            await sleep(500);
          }
          return null;
        })();
        if (blobCapturado && blobCapturado.text) {
          garantirPasta(pastaDownload);
          const nomeTemp = `blob_${Date.now()}.xml`;
          const caminhoTemp = path.join(pastaDownload, nomeTemp);
          fs.writeFileSync(caminhoTemp, blobCapturado.text, 'utf8');
          log(`✅ Blob capturado e salvo diretamente (${blobCapturado.size} bytes).`);
          const sinoFechar = await comTimeout(
            page.$('[aria-label="Abrir menu de notificações"]'),
            15000,
            'Timeout localizando o sino (fechar pós-blob).'
          ).catch(() => null);
          if (sinoFechar) await comTimeout(sinoFechar.click(), 15000, 'Timeout fechando o sino (pós-blob).').catch(() => {});
          return { nome: nomeTemp, caminho: caminhoTemp };
        }
        log('⚠️ Clique no Download não gerou blob capturável — seguindo fluxo normal (CDP).');
      }

      if (!clicouDownload) {
        await comTimeout(sino.click(), 15000, 'Timeout fechando o sino.').catch(() => {});
        await sleep(3000);
        continue;
      }
    } catch (err) {
      log(`⚠️ ${err.message} (tentativa ${tentativa}/25)`);
      await sleep(2000);
      continue;
    }

    const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 90000);
    const sinoDeNovo = await comTimeout(
      page.$('[aria-label="Abrir menu de notificações"]'),
      15000,
      'Timeout localizando o sino (pós-download).'
    ).catch(() => null);
    if (sinoDeNovo) {
      await comTimeout(sinoDeNovo.click(), 15000, 'Timeout fechando o sino (pós-download).').catch(() => {});
      await sleep(500);
    }
    if (baixado) return baixado;
    await sleep(3000);
  }

  log('⚠️ Nenhum link "(Download)" nas notificações após várias tentativas.');
  try {
    const pastaDebug = path.join(__dirname, 'debug');
    if (!fs.existsSync(pastaDebug)) fs.mkdirSync(pastaDebug, { recursive: true });
    const marca = Date.now();
    await page.screenshot({ path: path.join(pastaDebug, `sem_download_${marca}.png`), fullPage: true }).catch(() => {});
    const html = await page.evaluate(() => {
      const sino = document.querySelector('[aria-label="Abrir menu de notificações"]');
      const painel = sino ? sino.closest('header, div, nav')?.parentElement?.outerHTML?.slice(0, 3000) : null;
      return { temSino: !!sino, notificacoesTexto: document.body.innerText.slice(0, 2000) };
    }).catch((e) => ({ erro: e.message }));
    fs.writeFileSync(path.join(pastaDebug, `sem_download_${marca}.json`), JSON.stringify(html, null, 2));
    log(`🩺 Debug salvo em debug/sem_download_${marca}.png/.json`);
  } catch (err) {
    log(`⚠️ Falha ao salvar debug: ${err.message}`);
  }
  return null;
}

async function clicarVoltar(page) {
  for (let t = 1; t <= 3; t++) {
    const clicou = await clicarBotaoPorTexto(page, 'Voltar');
    if (!clicou) {
      log(`⚠️ Botão "Voltar" não encontrado (tentativa ${t}/3).`);
      await sleep(1500);
      continue;
    }
    await sleep(2500);
    if (await esperarTelaDeBusca(page, 8, 800)) return true;
  }
  return recuperarTelaBusca(page);
}

async function processarLinha(page, mes, pastaDownload, indice, totalLinhas) {
  log(`➡️ Processando linha ${indice + 1}/${totalLinhas} (${mes.label}) ...`);

  if (indice > 0) {
    const refez = await refazerBusca(page, mes);
    if (!refez) {
      log(`⚠️ Não refiz a busca antes da linha ${indice + 1}.`);
      return false;
    }
  }

  const cap = criarCapturaHeader(page);
  const entrou = await clicarDemonstrativoDaLinha(page, indice);
  if (!entrou) {
    cap.dispose();
    return false;
  }
  await sleep(2000);

  let baixado = null;
  const dados = cap.get();
  cap.dispose();

  if (dados?.uuid && dados?.processNumber) {
    try {
      baixado = await baixarXmlViaApi(
        page,
        dados.uuid,
        dados.processNumber,
        pastaDownload,
        log,
        page.__hapvidaApiHeaders
      );
    } catch (apiErr) {
      log(`⚠️ Download via API falhou (${apiErr.message}) — tentando fluxo UI (Gerar XML + notificacoes)...`);
    }
  }

  if (!baixado) {
    const gerou = await clicarGerarXML(page);
    if (!gerou) {
      await clicarVoltar(page);
      return false;
    }
    baixado = await abrirNotificacoesEBaixar(page, pastaDownload);
  }

  if (!baixado) {
    log(`⚠️ Download não confirmado — linha ${indice + 1}, mês ${mes.label}.`);
    await clicarVoltar(page);
    return false;
  }

  const destino = moverArquivoFinal(baixado.caminho, pastaDownload, mes, indice);
  log(`✅ Arquivo salvo: ${destino}`);

  const voltou = await clicarVoltar(page);
  if (!voltou) {
    log('⚠️ Voltar falhou — tentando recuperar tela ...');
    if (!(await recuperarTelaBusca(page))) return false;
  }

  await sleep(1500);
  return true;
}

async function processarMes(page, mes, pastaDownload) {
  await garantirPasta(pastaDownload);

  if (!(await recuperarTelaBusca(page))) {
    log(`❌ Não consegui acessar a tela de busca para ${mes.label}.`);
    FALHAS.push(`${mes.label} (tela)`);
    return;
  }

  const buscouInicial = await refazerBusca(page, mes);
  if (!buscouInicial) {
    log(`❌ Não consegui buscar o mês ${mes.label}.`);
    FALHAS.push(`${mes.label} (busca)`);
    return;
  }

  const totalLinhas = await contarLinhasDemonstrativo(page);
  log(`📊 ${totalLinhas} processo(s) encontrado(s) para ${mes.label}.`);

  if (totalLinhas === 0) {
    log(`ℹ️ Nenhum processo para baixar em ${mes.label}.`);
    return;
  }

  const jaBaixados = contarArquivosMes(pastaDownload, mes);
  if (!isForceRedownload() && jaBaixados >= totalLinhas) {
    log(`⏭️ Mês ${mes.label} já tem ${jaBaixados} arquivo(s) — pulando.`);
    return;
  }

  for (let i = 0; i < totalLinhas; i++) {
    if (encerrarGraciosamente) return;

    if (linhaJaBaixada(pastaDownload, mes, i)) {
      log(`⏭️ Linha ${i + 1} de ${mes.label} já baixada — pulando.`);
      continue;
    }

    let sucesso = false;
    for (let tentativa = 1; tentativa <= 3 && !sucesso; tentativa++) {
      if (tentativa > 1) {
        log(`🔁 Retentativa ${tentativa}/3 — linha ${i + 1} (${mes.label}) ...`);
        await recuperarTelaBusca(page);
      }
      try {
        sucesso = await comTimeout(
          processarLinha(page, mes, pastaDownload, i, totalLinhas),
          120000,
          'Timeout geral processando a linha (trava não coberta pelos timeouts internos).'
        );
      } catch (err) {
        log(`⚠️ ${err.message}`);
        try {
          const pastaDebug = path.join(__dirname, 'debug');
          if (!fs.existsSync(pastaDebug)) fs.mkdirSync(pastaDebug, { recursive: true });
          const marca = Date.now();
          await page.screenshot({ path: path.join(pastaDebug, `timeout_${marca}.png`), fullPage: true }).catch(() => {});
          const estado = await Promise.race([
            page.evaluate(() => ({
              url: location.href,
              temSino: !!document.querySelector('[aria-label="Abrir menu de notificações"]'),
              overlayVisivel: !!document.querySelector('[class*="overlay" i], [class*="backdrop" i], [role="dialog"]'),
              texto: document.body.innerText.slice(0, 1500),
            })),
            sleep(5000).then(() => ({ erro: 'evaluate travado ao capturar estado' })),
          ]).catch((e) => ({ erro: e.message }));
          fs.writeFileSync(path.join(pastaDebug, `timeout_${marca}.json`), JSON.stringify(estado, null, 2));
          log(`🩺 Debug do timeout salvo em debug/timeout_${marca}.png/.json`);
        } catch (debugErr) {
          log(`⚠️ Falha ao salvar debug do timeout: ${debugErr.message}`);
        }
        sucesso = false;
      }
    }

    if (!sucesso) FALHAS.push(`${mes.label} linha ${i + 1}`);
  }
}

async function configurarPastaDownload(browser, pastaDownload) {
  await garantirPasta(pastaDownload);
  const browserClient = await browser.target().createCDPSession();
  await browserClient.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: pastaDownload,
    eventsEnabled: true,
  });
  return browserClient;
}

async function criarBrowser() {
  const executablePath = resolverChrome();
  const launchOptions = HEADLESS
    ? {
        headless: 'new',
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
      }
    : {
        headless: false,
        executablePath,
        defaultViewport: null,
        args: ['--start-minimized', '--window-position=-32000,-32000', '--disable-popup-blocking'],
      };

  const browser = await puppeteer.launch(launchOptions);
  const [page] = await browser.pages();
  await aplicarStealth(page);
  page.__hapvidaApiHeaders = instalarCapturaHeadersApi(page);

  // Diálogos nativos (alert/confirm) travam a aba esperando um clique humano —
  // sem isso, qualquer page.evaluate() posterior fica pendurado até o
  // protocolTimeout padrão do Puppeteer (3min), com um erro genérico e
  // enganoso ("Runtime.callFunctionOn timed out").
  page.on('dialog', async (dialog) => {
    log(`💬 Diálogo do navegador detectado (${dialog.type()}): "${dialog.message()}"`);
    await dialog.accept().catch(() => {});
  });

  const browserClient = await configurarPastaDownload(browser, pastaDemonstrativo('conta'));
  browserClient.on('Browser.downloadWillBegin', (e) => {
    log(`⬇️ Download iniciado: ${e.suggestedFilename || '(sem nome)'}`);
  });
  browserClient.on('Browser.downloadProgress', (e) => {
    if (e.state === 'completed') log(`✅ CDP confirma download completo: ${e.guid}`);
    if (e.state === 'canceled') log(`⚠️ CDP reporta download cancelado: ${e.guid}`);
  });
  browser.on('targetcreated', async (target) => {
    log(`🆕 Novo target criado: type=${target.type()} url=${target.url()}`);
  });

  return { browser, page };
}

async function executarAutomacao() {
  let browser;
  let pastaDownload = pastaDemonstrativo('conta');
  try {
    const sessao = await criarBrowser();
    browser = sessao.browser;
    const page = sessao.page;

    await fazerLogin(page);
    await detectarClinica(page);
    pastaDownload = pastaDemonstrativo('conta');
    await configurarPastaDownload(browser, pastaDownload);
    await abrirProducaoDemonstrativo(page);

    for (const mesTexto of MESES_ALVO) {
      if (encerrarGraciosamente) break;

      const mes = parseMesAno(mesTexto);
      log('');
      log(`========== Mês ${mes.label} ==========`);
      try {
        await processarMes(page, mes, pastaDownload);
      } catch (err) {
        log(`❌ Erro no mês ${mes.label}: ${err.message}`);
        FALHAS.push(`${mes.label} (fatal)`);
        await recuperarTelaBusca(page).catch(() => {});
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
  log('🚀 Iniciando automação Hapvida — Produção | Demonstrativo');
  log(`📁 Pasta de saída: ${pastaDemonstrativo('conta')}`);
  log(`📅 Meses: ${MESES_ALVO.join(', ')}`);
  log(`🖥️ Modo: ${HEADLESS ? 'headless (segundo plano)' : 'janela visível/minimizada'}`);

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
