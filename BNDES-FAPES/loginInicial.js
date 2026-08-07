/**
 * Login inicial (uma vez só) — Portal Conecta Saúde (BNDES/FAPES).
 *
 * Usa um PERFIL DE NAVEGADOR PERSISTENTE (./perfil-navegador) — depois que logar aqui
 * uma vez (passando pela verificação em duas etapas, se pedir), as próximas execuções
 * do robô principal reaproveitam esse mesmo perfil (cookies + localStorage) e, se o
 * site "lembrar" o dispositivo, não deve pedir código de novo.
 *
 * Se a verificação em duas etapas aparecer, esse script:
 *  1. Clica em "Receber código de verificação no e-mail"
 *  2. Fica esperando o arquivo `codigo.txt` aparecer nesta pasta (crie esse arquivo
 *     com o código recebido por e-mail assim que ele chegar)
 *  3. Preenche o código e confirma
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '.env') });
const USUARIO_FINAL = process.env.CONECTASAUDE_USUARIO;
const SENHA_FINAL = process.env.CONECTASAUDE_SENHA;
const URL_LOGIN = process.env.CONECTASAUDE_URL || 'https://portalconectasaude.com.br/';

const PASTA_PERFIL = path.join(__dirname, 'perfil-navegador');
const PASTA_DEBUG = path.join(__dirname, 'debug');
const ARQUIVO_CODIGO = path.join(__dirname, 'codigo.txt');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  console.log(`[${hora}] ${msg}`);
}

function garantirPasta(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

async function shot(page, nome) {
  garantirPasta(PASTA_DEBUG);
  await page.screenshot({ path: path.join(PASTA_DEBUG, `${nome}.png`), fullPage: true }).catch(() => {});
  fs.writeFileSync(path.join(PASTA_DEBUG, `${nome}.html`), await page.content(), 'utf8');
  log(`🩺 [shot] ${nome} -> URL: ${page.url()}`);
}

async function aguardarArquivoCodigo(timeoutMs = 15 * 60 * 1000) {
  log('⏳ Aguardando o código de verificação (crie o arquivo codigo.txt com o código recebido por e-mail)...');
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (fs.existsSync(ARQUIVO_CODIGO)) {
      const codigo = fs.readFileSync(ARQUIVO_CODIGO, 'utf8').trim();
      if (codigo) {
        log(`✅ Código encontrado: ${codigo}`);
        return codigo;
      }
    }
    await sleep(3000);
  }
  throw new Error('Tempo esgotado esperando o código de verificação.');
}

(async () => {
  garantirPasta(PASTA_PERFIL);
  garantirPasta(PASTA_DEBUG);

  const browser = await puppeteer.launch({
    headless: false,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    userDataDir: PASTA_PERFIL,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--lang=pt-BR',
      '--start-minimized',
      '--window-position=-32000,-32000',
    ],
    defaultViewport: { width: 1920, height: 1080 },
  });

  const page = (await browser.pages())[0] || (await browser.newPage());
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  );
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });
  page.setDefaultTimeout(60000);

  try {
    log(`🔐 Acessando ${URL_LOGIN} ...`);
    await page.goto(URL_LOGIN, { waitUntil: 'networkidle2', timeout: 60000 });
    await shot(page, '1_pagina_inicial');

    const jaLogado = await page.evaluate(() => !document.querySelector('#Email'));
    if (jaLogado) {
      log('✅ Já parece estar logado (perfil persistido reconhecido) — nada a fazer.');
      await shot(page, '1b_ja_logado');
      await browser.close();
      return;
    }

    await page.waitForSelector('#Email', { timeout: 20000 });
    await page.click('#Email', { clickCount: 3 });
    await page.type('#Email', USUARIO_FINAL, { delay: 30 });
    await page.click('#Senha', { clickCount: 3 });
    await page.type('#Senha', SENHA_FINAL, { delay: 30 });
    await shot(page, '2_credenciais_preenchidas');

    await page.evaluate(() => document.querySelector('#btnLogin')?.click());
    await sleep(3000);
    await shot(page, '3_apos_acessar');

    const estado = await page.evaluate(() => ({
      temEmail: !!document.querySelector('#Email'),
      temEnviarCodigo: !!document.querySelector('#enviarCodigo'),
      corpoTrecho: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 800),
    }));
    log('Estado após Acessar: ' + JSON.stringify(estado, null, 2));

    if (estado.temEnviarCodigo) {
      log('📧 Tela de verificação em duas etapas detectada — clicando para receber código por e-mail...');
      await page.evaluate(() => document.querySelector('#enviarCodigo')?.click());
      await sleep(2500);
      await shot(page, '4_apos_enviar_codigo');

      const codigo = await aguardarArquivoCodigo();

      const campoEncontrado = await page.evaluate((codigo) => {
        const candidatos = [
          ...document.querySelectorAll('input[type="text"], input[type="tel"], input[type="number"], input:not([type])'),
        ].filter((i) => i.offsetParent !== null);
        const alvo =
          candidatos.find((i) => /c[oó]digo|token|verif/i.test(`${i.id} ${i.name} ${i.placeholder || ''}`)) ||
          candidatos[0];
        if (!alvo) return false;
        alvo.focus();
        alvo.value = codigo;
        alvo.dispatchEvent(new Event('input', { bubbles: true }));
        alvo.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, codigo);

      log('Campo de código preenchido: ' + campoEncontrado);
      await shot(page, '5_codigo_preenchido');

      const confirmou = await page.evaluate(() => {
        const botoes = [...document.querySelectorAll('button, input[type="submit"], a')].filter(
          (b) => b.offsetParent !== null
        );
        const alvo = botoes.find((b) =>
          /confirmar|validar|verificar|entrar|acessar|continuar/i.test((b.textContent || b.value || '').trim())
        );
        if (!alvo) return false;
        alvo.click();
        return true;
      });
      log('Clicou em confirmar/validar: ' + confirmou);
      await sleep(3000);
      await shot(page, '6_apos_confirmar_codigo');
    } else {
      log('ℹ️ Não apareceu tela de "enviar código" — talvez já tenha logado direto ou a tela seja diferente.');
    }

    const finalUrl = page.url();
    log(`🏁 URL final: ${finalUrl}`);
    await shot(page, '7_final');

    log('💾 Perfil salvo em: ' + PASTA_PERFIL);
    log('Deixando o navegador aberto por 20s antes de fechar (pra garantir que tudo foi persistido)...');
    await sleep(20000);
  } catch (err) {
    log('❌ ERRO: ' + err.message);
    await shot(page, 'erro').catch(() => {});
  } finally {
    await browser.close().catch(() => {});
  }
})();
