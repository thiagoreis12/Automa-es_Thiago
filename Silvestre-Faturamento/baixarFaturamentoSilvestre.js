/**
 * Automação Silvestre Faturamento — Portal prestador (silvestresaude.com.br)
 *
 * Fluxo:
 *  1. Site institucional → Acessar Portal → Área do Prestador
 *  2. Login (login + senha + Fazer login)
 *  3. Navega até consulta de XML de faturamento (menu lateral ou URL direta)
 *  4. Tipo XML = LOTE GUIAS (FATURAMENTO), filtra por período (datepicker)
 *  5. Baixa cada arquivo .xml listado (com paginação se houver)
 *
 * Roda headless por padrão; se bloquear, tenta janela minimizada.
 */

const { chromium } = require('playwright');
const { isForceRedownload } = require('../lib/forceRedownload.js');
const fs = require('fs');
const path = require('path');
const {
  LOGIN,
  SENHA,
  URL_BASE,
  PORTAL_URL,
  URL_XML,
  MESES,
  PASTA_DEBUG,
  HEADLESS,
  pastaDemonstrativo,
  detectarClinica,
  PORTAL_CLINICA_KEY,
} = require('./config.js');

const FALHAS = [];
const BAIXADOS = new Set();

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const linha = `[${hora}] ${msg}`;
  console.log(linha);
  try {
    fs.appendFileSync(path.join(__dirname, 'log_silvestre.txt'), linha + '\n');
  } catch (_) {}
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
    const base = path.join(PASTA_DEBUG, `${sanitizeNome(nome)}_${marca}`);
    await page.screenshot({ path: `${base}.png`, fullPage: true, timeout: 15000 }).catch(() => {});
    fs.writeFileSync(`${base}.html`, await page.content(), 'utf8');
    log(`Debug salvo: ${base}.png`);
  } catch (err) {
    log(`Falha ao salvar debug "${nome}": ${err.message}`);
  }
}

function buildLaunchOptions(headless) {
  const args = ['--disable-blink-features=AutomationControlled'];
  if (!headless) {
    return { headless: false, channel: 'chrome', args };
  }
  args.push('--headless=new');
  return { headless: true, channel: 'chrome', args };
}

async function criarContexto(headless) {
  const browser = await chromium.launch(buildLaunchOptions(headless));
  const context = await browser.newContext({
    acceptDownloads: true,
    locale: 'pt-BR',
    viewport: headless ? { width: 1366, height: 768 } : null,
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });
  context.setDefaultTimeout(30000);
  context.setDefaultNavigationTimeout(60000);
  return { browser, context };
}

async function abrirAreaPrestador(context) {
  if (PORTAL_URL) {
    log(`Acessando portal prestador direto: ${PORTAL_URL}`);
    const page = await context.newPage();
    await page.goto(`${PORTAL_URL}/#/login`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    return page;
  }

  const page = await context.newPage();
  await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);

  const menuPortal = page.locator('a:has-text("Acessar Portal")').first();
  await menuPortal.waitFor({ state: 'visible', timeout: 15000 });
  await menuPortal.click();
  await page.waitForTimeout(500);

  const linkPrestador = page.locator('a:has-text("Área do Prestador"), a:has-text("Area do Prestador")').first();
  await linkPrestador.waitFor({ state: 'visible', timeout: 10000 });

  const popupPromise = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
  await linkPrestador.click();
  const popup = await popupPromise;
  const portalPage = popup || page;

  await portalPage.waitForLoadState('domcontentloaded');
  await portalPage.waitForTimeout(2000);
  return portalPage;
}

async function fazerLogin(page) {
  log('Preenchendo credenciais...');
  const campoLogin = page.locator('input[name="login"]').first();
  const campoSenha = page.locator('input[name="password"], input#password').first();

  await campoLogin.waitFor({ state: 'visible', timeout: 30000 });
  await campoLogin.fill(LOGIN);
  await campoSenha.fill(SENHA);

  const botaoLogin = page.locator('span:has-text("Fazer login"), button:has-text("Fazer login")').first();
  await botaoLogin.click();

  await page.waitForFunction(
    () => {
      const body = document.body?.innerText || '';
      return (
        document.querySelector('.navbar-nocollapse') ||
        document.querySelector('[ng-controller="mainCtrl"]') ||
        /sair do sistema/i.test(body)
      );
    },
    { timeout: 60000 }
  );
  log('Login OK.');
}

async function confirmarClinica(page) {
  const clinicaInfo = await detectarClinica(page, PORTAL_CLINICA_KEY);
  log(`Pasta clínica: ${clinicaInfo.name} (fonte: ${clinicaInfo.source})`);
  garantirPasta(pastaDemonstrativo());
}

async function navegarParaConsultaXml(page) {
  const baseUrl = page.url().split('#')[0];
  const rotaEnvios = `${baseUrl}#/prestador/envios`;

  if (URL_XML) {
    log(`Navegando para URL XML configurada: ${URL_XML}`);
    await page.goto(URL_XML, { waitUntil: 'domcontentloaded' });
  } else {
    log(`Navegando para Envios XML: ${rotaEnvios}`);
    await page.goto(rotaEnvios, { waitUntil: 'domcontentloaded' });
  }

  await page.waitForTimeout(2000);
  await page.locator('select#tipoXml, select[name="tipoXml"]').first().waitFor({ state: 'visible', timeout: 20000 });
  log('Tela de consulta XML (Envios XML) carregada.');
}

async function selecionarTipoXml(page) {
  const select = page.locator('select#tipoXml, select[name="tipoXml"]').first();
  await select.waitFor({ state: 'attached', timeout: 15000 });
  await select.selectOption({ label: 'LOTE GUIAS (FATURAMENTO)' }).catch(async () => {
    await select.selectOption({ value: '1' });
  });
  await page.waitForTimeout(500);
}

async function preencherDataAngular(page, inputName, dataBr) {
  const ok = await page.evaluate(({ name, value }) => {
    const input = document.querySelector(`input[name="${name}"]`);
    if (!input) return false;
    const [dia, mes, ano] = value.split('/').map(Number);
    const dt = new Date(ano, mes - 1, dia);

    try {
      const scope = angular.element(input).scope();
      if (scope && scope.filtro) {
        if (name === 'dtInicial') scope.filtro.dtInicial = dt;
        else scope.filtro.dtFinal = dt;
        scope.$apply();
        return true;
      }
    } catch (_) {}

    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, { name: inputName, value: dataBr });

  if (!ok) throw new Error(`Campo de data não encontrado: ${inputName}`);
  await page.waitForTimeout(300);
}

async function filtrarPeriodo(page, dtInicial, dtFinal) {
  log(`Filtrando: ${dtInicial} a ${dtFinal}`);
  await selecionarTipoXml(page);
  await preencherDataAngular(page, 'dtInicial', dtInicial);
  await preencherDataAngular(page, 'dtIncial', dtFinal);

  const botaoFiltrar = page.locator('form[name="filtrosXml"] button[type="submit"]:has-text("Filtrar")').first();
  await botaoFiltrar.click();
  await page.waitForTimeout(2500);
  await page.locator('#enviosTable tbody tr').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
}

async function baixarArquivoViaClique(page, context, rowLocator, nomeArquivo, pastaDestino) {
  const idEnvio = ((await rowLocator.locator('td').first().innerText().catch(() => '')) || '').trim();
  const baseNome = sanitizeNome(nomeArquivo);
  const filename = idEnvio ? `${idEnvio}_${baseNome}` : baseNome;
  const destino = path.join(pastaDestino, filename);

  if (!isForceRedownload() && fs.existsSync(destino)) {
    log(`  ⏭️ Já baixado: ${filename}`);
    BAIXADOS.add(destino);
    return destino;
  }

  const span = rowLocator.locator('span.text.download').first();
  const downloadPromise = page.waitForEvent('download', { timeout: 12000 }).catch(() => null);
  const responsePromise = page
    .waitForResponse(
      (r) => {
        const ct = (r.headers()['content-type'] || '').toLowerCase();
        return r.ok() && (ct.includes('xml') || r.url().toLowerCase().includes('.xml') || r.url().includes('download'));
      },
      { timeout: 12000 }
    )
    .catch(() => null);

  await span.click();

  const download = await downloadPromise;
  if (download) {
    await download.saveAs(destino);
    log(`  XML salvo: ${filename}`);
    BAIXADOS.add(destino);
    return destino;
  }

  const response = await responsePromise;
  if (response) {
    fs.writeFileSync(destino, await response.body());
    log(`  XML salvo (HTTP): ${filename}`);
    BAIXADOS.add(destino);
    return destino;
  }

  const popup = await context.waitForEvent('page', { timeout: 5000 }).catch(() => null);
  if (popup) {
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    const body = await popup.content().catch(() => '');
    if (body.includes('<?xml')) {
      fs.writeFileSync(destino, body, 'utf8');
      log(`  XML salvo (popup): ${filename}`);
      await popup.close().catch(() => {});
      BAIXADOS.add(destino);
      return destino;
    }
    await popup.close().catch(() => {});
  }

  await salvarDebug(page, `download_falhou_${sanitizeNome(filename)}`);
  throw new Error(`Não foi possível baixar: ${nomeArquivo}`);
}

async function baixarXmlsDaPagina(page, context, pastaDestino) {
  const rows = page.locator('#enviosTable tbody tr');
  await page.waitForTimeout(1000);
  const total = await rows.count();
  if (total === 0) {
    log('  Nenhum XML listado nesta página.');
    return 0;
  }

  log(`  ${total} arquivo(s) na página.`);
  let ok = 0;
  for (let i = 0; i < total; i++) {
    const row = rows.nth(i);
    const span = row.locator('span.text.download').first();
    if (!(await span.count())) continue;
    const nome = (await span.getAttribute('title')) || (await span.innerText()).trim();
    if (!nome || !/\.xml$/i.test(nome)) continue;
    try {
      await baixarArquivoViaClique(page, context, row, nome, pastaDestino);
      ok++;
    } catch (err) {
      log(`  ⚠️ Falha em ${nome}: ${err.message}`);
      FALHAS.push({ arquivo: nome, erro: err.message });
    }
    await page.waitForTimeout(600);
  }
  return ok;
}

async function irProximaPagina(page) {
  const proximo = page.locator('#enviosTable_paginate li.next:not(.disabled) a');
  if ((await proximo.count()) === 0) return false;
  await proximo.click();
  await page.waitForTimeout(2000);
  return true;
}

async function baixarMes(page, context, mes, pastaDestino) {
  log(`--- ${mes.label} (${mes.dtInicial} → ${mes.dtFinal}) ---`);
  await filtrarPeriodo(page, mes.dtInicial, mes.dtFinal);

  let pagina = 1;
  let totalBaixados = 0;
  while (true) {
    log(`  Página ${pagina}`);
    totalBaixados += await baixarXmlsDaPagina(page, context, pastaDestino);
    const temMais = await irProximaPagina(page);
    if (!temMais) break;
    pagina++;
    if (pagina > 50) {
      log('  Limite de 50 páginas atingido.');
      break;
    }
  }
  return totalBaixados;
}

async function executar(headless) {
  const { browser, context } = await criarContexto(headless);
  let page;

  try {
    page = await abrirAreaPrestador(context);
    await fazerLogin(page);
    await confirmarClinica(page);
    await navegarParaConsultaXml(page);

    let totalGeral = 0;
    for (const mes of MESES) {
      try {
        totalGeral += await baixarMes(page, context, mes, pastaDemonstrativo());
      } catch (err) {
        log(`Erro no mês ${mes.label}: ${err.message}`);
        FALHAS.push({ mes: mes.label, erro: err.message });
        await salvarDebug(page, `erro_mes_${mes.label}`);
      }
    }

    log(`Concluído: ${totalGeral} download(s), ${FALHAS.length} falha(s).`);
    log(`Pasta: ${pastaDemonstrativo()}`);
    return FALHAS.length === 0;
  } finally {
    await browser.close().catch(() => {});
  }
}

async function main() {
  log('=== Silvestre Faturamento — início ===');
  log(`Período: ${MESES.map((m) => m.label).join(', ')}`);
  log(`Headless: ${HEADLESS}`);

  let ok = await executar(HEADLESS);
  if (!ok && HEADLESS) {
    log('Headless falhou ou teve erros — tentando janela minimizada...');
    ok = await executar(false);
  }

  if (FALHAS.length) {
    log('Falhas:');
    for (const f of FALHAS) log(`  - ${JSON.stringify(f)}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  log(`Erro fatal: ${err.message}`);
  console.error(err);
  process.exit(1);
});
