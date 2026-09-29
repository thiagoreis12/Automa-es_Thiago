/**
 * Automação Unimed Ourinhos — UnimedNet (Credenciados)
 *
 * Portal: https://www.unimedourinhos.com.br/unimednet
 * (Santa Casa de Ourinhos — login pelo menu Credenciados do site)
 *
 * Baixa, por competência (MM/YYYY):
 *  - pagamento  → Produção Resumida
 *  - analise    → Produção Detalhada (XMLs por linha)
 *
 * Script independente — não altera as outras automações.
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
  TIPOS_DEMONSTRATIVO,
  detectarClinica,
  pastaDemonstrativo,
  HEADLESS,
  SESSION_FILE,
  MENU_URL_PAGAMENTO,
  MENU_URL_ANALISE,
} = require('./config.js');

const FALHAS = [];
let encerrarGraciosamente = false;
const LOGIN_ONLY = process.argv.includes('--login-only');
const LISTAR_MENUS = process.argv.includes('--listar-menus');

const PADROES_MENU = {
  pagamento: [
    /demonstrativo.*pagamento/i,
    /demonstrativos.*retorno/i,
    /recibo.*xml/i,
    /pagamento.*demonstrativo/i,
  ],
  analise: [
    /demonstrativo.*an[aá]lise/i,
    /an[aá]lise.*conta/i,
    /demonstrativo.*conta/i,
    /analise.*conta/i,
  ],
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const linha = `[${hora}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_unimed.txt'), linha + '\n');
  } catch (_) {
    // ignora erro de log
  }
}

function garantirPasta(p) {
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
  if (!mm || !yyyy) throw new Error(`Mês inválido (use MM/YYYY): ${mesTexto}`);
  const ultimoDia = new Date(parseInt(yyyy, 10), parseInt(mm, 10), 0).getDate();
  return {
    mm,
    yyyy,
    label: mesTexto,
    dtInicial: `01/${mm}/${yyyy}`,
    dtFinal: `${String(ultimoDia).padStart(2, '0')}/${mm}/${yyyy}`,
    chave: `${mm}_${yyyy}`,
  };
}

function listarArquivosNaPasta(pasta) {
  if (!fs.existsSync(pasta)) return new Set();
  return new Set(
    fs.readdirSync(pasta).filter((nome) => !nome.endsWith('.crdownload') && !nome.endsWith('.tmp'))
  );
}

async function aguardarNovoDownload(pasta, arquivosAntes, timeoutMs = 120000) {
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

async function salvarSessao(page) {
  const cookies = await page.cookies();
  fs.writeFileSync(SESSION_FILE, JSON.stringify(cookies, null, 2));
  log(`💾 Sessão salva em ${SESSION_FILE}`);
}

async function carregarSessao(page) {
  if (!fs.existsSync(SESSION_FILE)) return false;
  try {
    const cookies = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    if (!Array.isArray(cookies) || cookies.length === 0) return false;
    await page.setCookie(...cookies);
    log(`🔑 Sessão carregada (${cookies.length} cookie(s)).`);
    return true;
  } catch (err) {
    log(`⚠️ Não foi possível carregar sessão: ${err.message}`);
    return false;
  }
}

function portalUnimedNet() {
  return /unimedourinhos\.com\.br\/unimednet/i.test(URL_PORTAL);
}

function urlLogin() {
  const base = URL_PORTAL.replace(/\/$/, '');
  if (portalUnimedNet()) return `${base}/login`;
  return `${base}/Login.do`;
}

function urlHome() {
  const base = URL_PORTAL.replace(/\/$/, '');
  if (portalUnimedNet()) return `${base}/home`;
  return `${base}/login.do`;
}

async function aceitarCookies(page) {
  await page.evaluate(() => {
    const aceito = [...document.querySelectorAll('a,button')].find((x) => (x.textContent || '').trim() === 'Aceito');
    if (aceito) aceito.click();
  });
}

async function paginaLogada(page) {
  if (portalUnimedNet()) {
    const info = await page.evaluate(() => ({
      url: location.href,
      temLoginForm: !!document.querySelector('#user') && !!document.querySelector('#password'),
      logado: /unimednet\/home/i.test(location.href) || /UNIMEDNET/i.test(document.body?.innerText || ''),
    }));
    if (info.temLoginForm && /\/login/i.test(info.url)) return false;
    return info.logado || (/unimednet/i.test(info.url) && !/\/login/i.test(info.url));
  }

  const info = await page.evaluate(() => ({
    url: location.href,
    temMenu: !!document.querySelector('#jsonModulosMenu')?.value,
    temLogin: !!document.querySelector('#login'),
    invalido: /usu[aá]rio ou senha inv[aá]lidos/i.test(document.body?.innerText || ''),
  }));

  if (info.invalido) return false;
  if (info.temMenu) return true;
  if (info.temLogin) return false;
  if (/login\.do/i.test(info.url) && !/login\.do\?/i.test(info.url)) return true;
  if (/Sistema\.do/i.test(info.url)) return true;
  return !info.temLogin && !/Login\.do/i.test(info.url);
}

async function fazerLogin(page) {
  if (portalUnimedNet()) {
    log('🔐 Fazendo login no UnimedNet (Credenciados) ...');
    await page.goto(urlLogin(), { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForSelector('#user', { timeout: 20000 });
    await page.click('#user', { clickCount: 3 });
    await page.type('#user', USUARIO, { delay: 25 });
    await page.click('#password', { clickCount: 3 });
    await page.type('#password', SENHA, { delay: 25 });
    await Promise.all([
      page.click('button[type=submit]'),
      page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {}),
    ]);
    await sleep(1000);
    await aceitarCookies(page);
    await sleep(500);
  } else {
    log('🔐 Fazendo login no SGU-Card / Cmagnet ...');
    await page.goto(urlLogin(), { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForSelector('#login', { timeout: 20000 });
    await page.waitForSelector('#passwordTemp', { timeout: 20000 });
    await page.click('#login', { clickCount: 3 });
    await page.type('#login', USUARIO, { delay: 25 });
    await page
      .waitForFunction(
        () => {
          const btn = document.querySelector('#Button_DoLogin');
          return btn && !btn.disabled;
        },
        { timeout: 20000 }
      )
      .catch(() => {});
    await page.click('#passwordTemp', { clickCount: 3 });
    await page.type('#passwordTemp', SENHA, { delay: 25 });
    await Promise.all([
      page.evaluate(() => {
        const temp = document.querySelector('#passwordTemp');
        const hidden = document.querySelector('#password');
        const form = document.querySelector('#Login') || document.querySelector('form[name="Login"]');
        if (hidden && temp) {
          hidden.disabled = false;
          hidden.value = temp.value;
        }
        if (typeof window.$ === 'function' && form) {
          window.$('#password').val(window.$('#passwordTemp').val());
          window.$('#Login').submit();
          return;
        }
        if (form) form.submit();
        else document.querySelector('#Button_DoLogin')?.click();
      }),
      page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {}),
    ]);
    await sleep(2000);
  }

  if (!(await paginaLogada(page))) {
    const msg = await page.evaluate(() => document.body?.innerText?.slice(0, 300) || '');
    throw new Error(`Login falhou. Verifique usuário/senha. Trecho: ${msg.replace(/\s+/g, ' ').trim()}`);
  }

  log(`✅ Login concluído. URL: ${page.url()}`);
  await salvarSessao(page);
}

async function garantirSessao(page) {
  const tinhaSessao = await carregarSessao(page);
  if (tinhaSessao) {
    await page.goto(urlHome(), { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
    await sleep(2000);
    if (await paginaLogada(page)) {
      log('✅ Sessão reutilizada.');
      return;
    }
    log('⚠️ Sessão expirada — login novamente.');
  }
  await fazerLogin(page);
}

async function lerMenus(page) {
  return page.evaluate(() => {
    const modulos = [];
    const submenus = [];
    try {
      const rawMod = document.querySelector('#jsonModulosMenu')?.value;
      if (rawMod) modulos.push(...JSON.parse(rawMod));
    } catch (_) {}
    try {
      const rawSub = document.querySelector('#jsonModulosSubmenu')?.value;
      if (rawSub) submenus.push(...JSON.parse(rawSub));
    } catch (_) {}
    return { modulos, submenus };
  });
}

function escolherSubmenu(submenus, tipo, overrideUrl) {
  if (overrideUrl) {
    const porUrl = submenus.find((s) => (s.url_src || '').includes(overrideUrl));
    if (porUrl) return porUrl;
    const porNome = submenus.find((s) => (s.nm_menu || '').includes(overrideUrl));
    if (porNome) return porNome;
  }

  const padroes = PADROES_MENU[tipo] || [];
  for (const rx of padroes) {
    const item = submenus.find((s) => rx.test(s.nm_menu || ''));
    if (item) return item;
  }
  return null;
}

async function aguardarPopup(browser, origemPage, timeoutMs = 20000) {
  return new Promise((resolve) => {
    let resolvido = false;
    const timer = setTimeout(() => {
      if (!resolvido) resolve(null);
    }, timeoutMs);

    const handler = async (target) => {
      try {
        const popup = await target.page();
        if (!popup || popup === origemPage) return;
        await popup.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
        if (!resolvido) {
          resolvido = true;
          clearTimeout(timer);
          browser.off('targetcreated', handler);
          resolve(popup);
        }
      } catch (_) {
        // tenta próximo target
      }
    };

    browser.on('targetcreated', handler);
  });
}

function normalizarUrlMenu(urlSrc) {
  if (!urlSrc) return null;
  if (/^javascript:/i.test(urlSrc)) return null;
  const base = URL_PORTAL.replace(/\/$/, '');
  if (urlSrc.startsWith('http')) return urlSrc;
  if (urlSrc.startsWith('/')) return new URL(urlSrc, base).href;
  return `${base}/${urlSrc.replace(/^\.\//, '')}`;
}

async function abrirSubmenu(page, browser, submenu) {
  const url = normalizarUrlMenu(submenu.url_src);
  if (!url) {
    log(`⚠️ Submenu "${submenu.nm_menu}" usa javascript — tentando clique.`);
    const popupPromise = aguardarPopup(browser, page, 15000);
    const clicou = await page.evaluate((nome) => {
      const links = [...document.querySelectorAll('#submenu a, a')];
      const alvo = links.find((a) => (a.textContent || '').trim().includes(nome));
      if (!alvo) return false;
      alvo.click();
      return true;
    }, submenu.nm_menu);
    if (!clicou) throw new Error(`Não encontrei link do submenu "${submenu.nm_menu}".`);
    const popup = await popupPromise;
    if (popup) {
      await aplicarStealth(popup);
      return popup;
    }
    await sleep(2500);
    return page;
  }

  const popupPromise = aguardarPopup(browser, page, 8000);
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  const popup = await popupPromise;
  const alvo = popup || page;
  await aplicarStealth(alvo);
  return alvo;
}

async function preencherPeriodoMes(targetPage, mes) {
  const preenchido = await targetPage.evaluate(({ dtInicial, dtFinal, mm, yyyy }) => {
    const inputs = [...document.querySelectorAll('input, select, textarea')];
    const setValor = (el, val) => {
      el.focus();
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const porNome = (partes) =>
      inputs.find((el) => {
        const chave = `${el.name || ''} ${el.id || ''}`.toLowerCase();
        return partes.some((p) => chave.includes(p));
      });

    const ini = porNome(['dt_inicial', 'datainicial', 'data_inicial', 'dtini', 'periodo_inicial', 'inicio']);
    const fim = porNome(['dt_final', 'datafinal', 'data_final', 'dtfim', 'periodo_final', 'fim']);
    if (ini && fim) {
      setValor(ini, dtInicial);
      setValor(fim, dtFinal);
      return 'intervalo';
    }

    const competencia = porNome(['compet', 'referencia', 'mes_ano', 'mesano']);
    if (competencia) {
      setValor(competencia, `${mm}/${yyyy}`);
      return 'competencia';
    }

    const mesSel = porNome(['mes', 'nr_mes', 'nrmes']);
    const anoSel = porNome(['ano', 'nr_ano', 'nrano']);
    if (mesSel && anoSel) {
      setValor(mesSel, mm);
      setValor(anoSel, yyyy);
      return 'mes_ano';
    }

    return null;
  }, mes);

  if (!preenchido) {
    log(`⚠️ Campos de período não identificados para ${mes.label} — tentando filtros genéricos.`);
    return false;
  }

  log(`📅 Período ${mes.label} preenchido (${preenchido}).`);
  return true;
}

async function clicarFiltrar(targetPage) {
  return targetPage.evaluate(() => {
    const botoes = [...document.querySelectorAll('input[type="submit"], input[type="button"], button, a')];
    const rx = /filtrar|listar|pesquisar|consultar|gerar|buscar/i;
    const alvo = botoes.find((b) => rx.test((b.value || b.textContent || '').trim()));
    if (!alvo) return false;
    alvo.click();
    return true;
  });
}

async function coletarLinksXml(targetPage) {
  return targetPage.evaluate(() => {
    const links = [];
    const elementos = [...document.querySelectorAll('a, input[type="button"], input[type="submit"], button, img')];

    for (const el of elementos) {
      const texto = (el.value || el.textContent || el.getAttribute('alt') || el.getAttribute('title') || '').trim();
      const href = el.getAttribute('href') || '';
      const onclick = el.getAttribute('onclick') || '';
      const candidato =
        /recibo\s*xml|download\s*xml|\bxml\b|exportar/i.test(texto) ||
        /\.xml/i.test(href) ||
        /xml|exportar|download/i.test(onclick);

      if (!candidato) continue;

      links.push({
        texto: texto.slice(0, 80),
        href,
        onclick: onclick.slice(0, 120),
        tag: el.tagName,
      });
    }

    const linhas = [...document.querySelectorAll('table tr')];
    for (const tr of linhas) {
      const txt = tr.textContent || '';
      if (!/\d/.test(txt)) continue;
      const acoes = [...tr.querySelectorAll('a, input, button, img')].filter((el) =>
        /xml|recibo|exportar|download/i.test(
          `${el.textContent || ''} ${el.value || ''} ${el.getAttribute('onclick') || ''} ${el.getAttribute('alt') || ''}`
        )
      );
      for (const el of acoes) {
        links.push({
          texto: (el.textContent || el.value || 'linha').trim().slice(0, 80),
          href: el.getAttribute('href') || '',
          onclick: (el.getAttribute('onclick') || '').slice(0, 120),
          tag: el.tagName,
        });
      }
    }

    const unicos = [];
    const vistos = new Set();
    for (const item of links) {
      const chave = `${item.texto}|${item.href}|${item.onclick}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      unicos.push(item);
    }
    return unicos;
  });
}

async function clicarLinkXml(targetPage, indice) {
  return targetPage.evaluate((idx) => {
    const elementos = [...document.querySelectorAll('a, input[type="button"], input[type="submit"], button, img')];
    const filtrados = elementos.filter((el) => {
      const texto = (el.value || el.textContent || el.getAttribute('alt') || el.getAttribute('title') || '').trim();
      const href = el.getAttribute('href') || '';
      const onclick = el.getAttribute('onclick') || '';
      return (
        /recibo\s*xml|download\s*xml|\bxml\b|exportar/i.test(texto) ||
        /\.xml/i.test(href) ||
        /xml|exportar|download/i.test(onclick)
      );
    });

    if (filtrados[idx]) {
      filtrados[idx].click();
      return true;
    }

    const linhas = [...document.querySelectorAll('table tr')];
    const acoesLinha = [];
    for (const tr of linhas) {
      const acoes = [...tr.querySelectorAll('a, input, button, img')].filter((el) =>
        /xml|recibo|exportar|download/i.test(
          `${el.textContent || ''} ${el.value || ''} ${el.getAttribute('onclick') || ''} ${el.getAttribute('alt') || ''}`
        )
      );
      acoesLinha.push(...acoes);
    }
    if (acoesLinha[idx]) {
      acoesLinha[idx].click();
      return true;
    }
    return false;
  }, indice);
}

function prefixoArquivo(mes, tipo, indice) {
  const sigla = tipo === 'pagamento' ? 'PAG' : 'ANA';
  return `${mes.mm}_${mes.yyyy}_${sigla}_${String(indice + 1).padStart(2, '0')}_`;
}

function arquivoJaBaixado(pasta, mes, tipo, indice) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(pasta)) return false;
  const prefixo = prefixoArquivo(mes, tipo, indice);
  return fs.readdirSync(pasta).some((f) => f.startsWith(prefixo) && f.toLowerCase().endsWith('.xml'));
}

function contarArquivosMesTipo(pasta, mes, tipo) {
  if (!fs.existsSync(pasta)) return 0;
  const sigla = tipo === 'pagamento' ? 'PAG' : 'ANA';
  const prefixo = `${mes.mm}_${mes.yyyy}_${sigla}_`;
  return fs.readdirSync(pasta).filter((f) => f.startsWith(prefixo) && f.toLowerCase().endsWith('.xml')).length;
}

function moverArquivoFinal(caminhoOrigem, pastaDownload, mes, tipo, indice) {
  const ext = path.extname(caminhoOrigem) || '.xml';
  const base = path.basename(caminhoOrigem, ext);
  let destino = path.join(pastaDownload, `${prefixoArquivo(mes, tipo, indice)}${base}${ext}`);
  if (fs.existsSync(destino)) {
    destino = path.join(pastaDownload, `${prefixoArquivo(mes, tipo, indice)}${Date.now()}_${base}${ext}`);
  }
  fs.renameSync(caminhoOrigem, destino);
  return destino;
}

async function configurarDownload(page, pastaDownload) {
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: pastaDownload,
  });
}

async function processarMesNaTela(targetPage, browser, mes, tipo, pastaDownload) {
  await preencherPeriodoMes(targetPage, mes);
  const filtrou = await clicarFiltrar(targetPage);
  if (filtrou) {
    await sleep(3500);
  } else {
    log(`⚠️ Botão Filtrar/Listar não encontrado em ${mes.label} (${tipo}).`);
  }

  const links = await coletarLinksXml(targetPage);
  log(`📊 ${links.length} link(s) XML encontrado(s) para ${mes.label} (${tipo}).`);

  if (links.length === 0) {
    log(`ℹ️ Nenhum XML disponível em ${mes.label} (${tipo}).`);
    return;
  }

  let indiceArquivo = contarArquivosMesTipo(pastaDownload, mes, tipo);

  for (let i = 0; i < links.length; i++) {
    if (encerrarGraciosamente) return;

    if (arquivoJaBaixado(pastaDownload, mes, tipo, indiceArquivo)) {
      log(`⏭️ ${mes.label} ${tipo} item ${indiceArquivo + 1} já baixado.`);
      indiceArquivo++;
      continue;
    }

    const arquivosAntes = listarArquivosNaPasta(pastaDownload);
    const popupPromise = aguardarPopup(browser, targetPage, 10000);
    const clicou = await clicarLinkXml(targetPage, i);
    if (!clicou) {
      log(`⚠️ Não cliquei no link XML ${i + 1} (${mes.label}, ${tipo}).`);
      FALHAS.push(`${mes.label} ${tipo} link ${i + 1}`);
      continue;
    }

    const popup = await popupPromise;
    if (popup) await popup.close().catch(() => {});

    const baixado = await aguardarNovoDownload(pastaDownload, arquivosAntes, 120000);
    if (!baixado) {
      log(`⚠️ Download não confirmado — ${mes.label} ${tipo} link ${i + 1}.`);
      FALHAS.push(`${mes.label} ${tipo} download ${i + 1}`);
      continue;
    }

    const destino = moverArquivoFinal(baixado.caminho, pastaDownload, mes, tipo, indiceArquivo);
    log(`✅ Salvo: ${destino}`);
    indiceArquivo++;

    await sleep(1200);
    if (i < links.length - 1) {
      await preencherPeriodoMes(targetPage, mes);
      await clicarFiltrar(targetPage);
      await sleep(2500);
    }
  }
}

async function processarTipo(page, browser, tipo, submenu, pastaDownload) {
  log(`📂 Abrindo "${submenu.nm_menu}" (${tipo}) ...`);
  const tela = await abrirSubmenu(page, browser, submenu);
  await configurarDownload(tela, pastaDownload);

  for (const mesTexto of MESES_ALVO) {
    if (encerrarGraciosamente) break;
    const mes = parseMesAno(mesTexto);
    log('');
    log(`========== ${tipo.toUpperCase()} — ${mes.label} ==========`);
    try {
      await processarMesNaTela(tela, browser, mes, tipo, pastaDownload);
    } catch (err) {
      log(`❌ Erro em ${mes.label} (${tipo}): ${err.message}`);
      FALHAS.push(`${mes.label} ${tipo} (fatal)`);
    }
  }

  if (tela !== page) await tela.close().catch(() => {});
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
        args: ['--start-maximized', '--disable-popup-blocking'],
      };

  const browser = await puppeteer.launch(launchOptions);
  const [page] = await browser.pages();
  // Default do Puppeteer e 30s p/ waitForSelector/evaluate/etc — curto demais
  // pra paginas com muitos milhares de linhas (analise detalhada + PDF).
  page.setDefaultTimeout(90000);
  await aplicarStealth(page);
  const pastaInicial = pastaDemonstrativo('analise');
  await garantirPasta(pastaInicial);
  await configurarDownload(page, pastaInicial);
  return { browser, page };
}

async function listarMenusUnimedNet(page) {
  await page.goto(urlHome(), { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await aceitarCookies(page);
  await sleep(1000);
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('a')]
      .map((a) => ({ text: (a.textContent || '').trim(), href: a.href }))
      .filter((x) => x.text && x.href.includes('/unimednet/') && !x.href.endsWith('#'))
  );
  const unicos = [];
  const vistos = new Set();
  for (const l of links) {
    const chave = `${l.text}|${l.href}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    unicos.push(l);
  }
  return unicos;
}

function rotaProducao(tipo) {
  if (tipo === 'pagamento') return 'producao-resumida';
  if (tipo === 'analise') return 'producao-detalhada';
  return 'producao-detalhada';
}

async function buscarProducaoMes(page, tipo, mes) {
  const base = URL_PORTAL.replace(/\/$/, '');
  const rota = rotaProducao(tipo);
  await page.goto(`${base}/${rota}`, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('#month', { timeout: 20000 });
  await page.select('#month', mes.mm);
  await page.select('#year', mes.yyyy);
  await Promise.all([
    page.click('button[type=submit]'),
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {}),
  ]);
  await sleep(1500);
}

/** Gera o PDF da pagina JA renderizada em `page` (usa o motor de impressao do Chromium). */
async function salvarPaginaComoPdf(page, destino) {
  await page.pdf({
    path: destino,
    format: 'A4',
    landscape: true,
    printBackground: true,
    margin: { top: '10mm', right: '8mm', bottom: '10mm', left: '8mm' },
  });
}

async function processarMesUnimedNet(page, tipo, mes, pastaDownload) {
  await buscarProducaoMes(page, tipo, mes);

  if (tipo === 'pagamento') {
    const destino = path.join(pastaDownload, `${mes.chave}_PAG_resumo.pdf`);
    await salvarPaginaComoPdf(page, destino);
    log(`✅ Produção resumida salva (PDF): ${destino}`);
    return;
  }

  let paginaAtual = 1;
  const arquivosGerados = [];
  while (true) {
    const linhas = await page.evaluate(() =>
      [...document.querySelectorAll('table tr')].filter((tr) => {
        const td = tr.querySelector('td:first-child');
        return td && (td.textContent || '').trim() === 'XML';
      }).length
    );
    // 1 PDF por pagina de resultado (mesclar paginas exigiria remontar o HTML
    // de varios documentos completos num so — arriscado; assim cada PDF fica
    // fiel ao que o Chromium realmente renderizou).
    const sufixoPagina = paginaAtual === 1 ? '' : `_pagina${paginaAtual}`;
    const destinoPagina = path.join(pastaDownload, `${mes.chave}_ANA_detalhada${sufixoPagina}.pdf`);
    await salvarPaginaComoPdf(page, destinoPagina);
    arquivosGerados.push(destinoPagina);
    log(`📄 Página ${paginaAtual}: ${linhas} linha(s) de produção capturada(s) — PDF salvo.`);

    const nextUrl = await page.evaluate((n) => {
      const candidatos = [...document.querySelectorAll('a[href*="/pagina/"]')];
      const alvo = candidatos.find((a) => a.href.includes(`/pagina/${n}?`));
      return alvo?.href || null;
    }, paginaAtual + 1);

    if (!nextUrl || encerrarGraciosamente) break;
    paginaAtual += 1;
    await page.goto(nextUrl, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  }

  log(`✅ Produção detalhada salva (${arquivosGerados.length} PDF, 1 por página)`);
}

async function executarUnimedNet(page) {
  await page.goto(urlHome(), { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await aceitarCookies(page);

  if (LISTAR_MENUS) {
    const menus = await listarMenusUnimedNet(page);
    log('Menus UnimedNet disponíveis:');
    menus.forEach((m) => log(`  - ${m.text} => ${m.href}`));
    return;
  }

  for (const tipo of TIPOS_DEMONSTRATIVO) {
    const pastaTipo = pastaDemonstrativo(tipo);
    await garantirPasta(pastaTipo);
    await configurarDownload(page, pastaTipo);
    log(`📂 Processando tipo: ${tipo} (${rotaProducao(tipo)}) → ${pastaTipo}`);
    for (const mesTexto of MESES_ALVO) {
      if (encerrarGraciosamente) break;
      const mes = parseMesAno(mesTexto);
      log('');
      log(`========== ${tipo.toUpperCase()} — ${mes.label} ==========`);
      try {
        await processarMesUnimedNet(page, tipo, mes, pastaTipo);
      } catch (err) {
        log(`❌ Erro em ${mes.label} (${tipo}): ${err.message}`);
        FALHAS.push(`${mes.label} ${tipo} (fatal)`);
      }
    }
  }
}

async function executarAutomacao() {
  let browser;
  try {
    const sessao = await criarBrowser();
    browser = sessao.browser;
    const page = sessao.page;

    await garantirSessao(page);
    await detectarClinica(page);

    if (LOGIN_ONLY) {
      log('Modo --login-only: sessão salva. Feche quando quiser.');
      if (!HEADLESS) {
        await sleep(600000);
      }
      return;
    }

    if (portalUnimedNet()) {
      await executarUnimedNet(page);
      return;
    }

    await page.goto(urlHome(), { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
    await sleep(2000);

    const menus = await lerMenus(page);
    if (!menus.submenus.length) {
      throw new Error('Menus do portal não encontrados (#jsonModulosSubmenu). Faça login manual com --login-only.');
    }

    if (LISTAR_MENUS) {
      log('Menus disponíveis:');
      menus.submenus.forEach((s) => log(`  - ${s.nm_menu} => ${s.url_src}`));
      return;
    }

    const overrides = {
      pagamento: MENU_URL_PAGAMENTO,
      analise: MENU_URL_ANALISE,
    };

    for (const tipo of TIPOS_DEMONSTRATIVO) {
      const submenu = escolherSubmenu(menus.submenus, tipo, overrides[tipo]);
      if (!submenu) {
        log(`❌ Submenu não encontrado para "${tipo}". Use --listar-menus ou UNIMED_MENU_URL_${tipo.toUpperCase()}.`);
        FALHAS.push(`menu ${tipo}`);
        continue;
      }
      const pastaTipo = pastaDemonstrativo(tipo);
      await garantirPasta(pastaTipo);
      await processarTipo(page, browser, tipo, submenu, pastaTipo);
    }
  } finally {
    if (browser && !LOGIN_ONLY) await browser.close().catch(() => {});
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
  log('🚀 Iniciando automação Unimed — UnimedNet (Credenciados)');
  log(`📁 Base: Arquivos_Dowloads_Clínicas/{clínica}/Unimed/Demonstrativo de …`);
  log(`📅 Meses: ${MESES_ALVO.join(', ')}`);
  log(`📄 Tipos: ${TIPOS_DEMONSTRATIVO.join(', ')}`);
  log(`🖥️ Modo: ${HEADLESS ? 'headless (segundo plano)' : 'janela visível'}`);

  await executarAutomacao();

  log('');
  if (FALHAS.length > 0) {
    log(`⚠️ ${FALHAS.length} falha(s) registrada(s):`);
    FALHAS.forEach((f) => log(`   - ${f}`));
    process.exitCode = 1;
  } else if (!LOGIN_ONLY && !LISTAR_MENUS) {
    log('✅ Automação concluída sem falhas registradas.');
  }
})().catch((err) => {
  log(`❌ Erro não tratado: ${err.message}`);
  console.error(err);
  process.exit(1);
});
