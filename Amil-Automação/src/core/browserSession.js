const { chromium } = require('playwright');
const config = require('../../config/config');
const logger = require('../utils/logger');

const MODE_CHAIN = {
  headless: ['headless', 'minimized', 'visible'],
  minimized: ['minimized', 'visible'],
  visible: ['visible'],
};

function resolveModeChain(preferred) {
  const key = String(preferred || 'headless').toLowerCase();
  return MODE_CHAIN[key] || MODE_CHAIN.headless;
}

function buildLaunchOptions(mode) {
  const args = ['--disable-blink-features=AutomationControlled'];

  if (mode === 'headless') {
    // Chrome real + headless novo tende a passar melhor que Chromium puro.
    args.push('--headless=new');
    return {
      headless: true,
      channel: 'chrome',
      args,
    };
  }

  if (mode === 'minimized') {
    args.push('--start-minimized');
    // Janela real fora da área visível — não é headless, mas fica em segundo plano.
    args.push('--window-position=-32000,-32000');
  }

  return {
    headless: false,
    channel: 'chrome',
    args,
  };
}

async function createSession(mode) {
  const launchOptions = buildLaunchOptions(mode);
  const browser = await chromium.launch(launchOptions);
  const context = await browser.newContext({
    acceptDownloads: true,
    locale: 'pt-BR',
    viewport: mode === 'headless' ? { width: 1366, height: 768 } : null,
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  });
  context.setDefaultTimeout(config.timeouts.action);
  context.setDefaultNavigationTimeout(config.timeouts.navigation);
  const page = await context.newPage();
  return { browser, context, page, mode };
}

async function isPortalBlocked(page) {
  const bodyText = await page.locator('body').innerText().catch(() => '');
  const title = await page.title().catch(() => '');
  const haystack = `${title}\n${bodyText}`;

  if (/acesso\s*negado|access\s*denied|request\s*unsuccessful|bot\s*detected|attention\s*required/i.test(haystack)) {
    return true;
  }

  let hasLoginForm = await page
    .locator('#login-usuario, input[formcontrolname="username"]')
    .first()
    .isVisible({ timeout: 8000 })
    .catch(() => false);

  if (!hasLoginForm) {
    // Pode ser só o banner de cookies (OneTrust) cobrindo o formulário — não é
    // bloqueio de verdade. Espera a página assentar antes de clicar (clicar rápido
    // demais no "Aceitar todos" parece disparar detecção anti-bot do portal).
    const bannerVisivel = await page
      .locator('#onetrust-accept-btn-handler')
      .isVisible({ timeout: 3000 })
      .catch(() => false);
    if (bannerVisivel) {
      await page.waitForLoadState('load').catch(() => {});
      await page.waitForTimeout(2000);
      await page
        .locator('#onetrust-accept-btn-handler')
        .click({ timeout: 4000 })
        .catch(() => {});
      hasLoginForm = await page
        .locator('#login-usuario, input[formcontrolname="username"]')
        .first()
        .isVisible({ timeout: 5000 })
        .catch(() => false);
    }
  }

  return !hasLoginForm;
}

async function probePortalAccess(page) {
  await page.goto(config.auth.url, { waitUntil: 'domcontentloaded' });
  // Dá tempo real da página carregar antes de julgar "bloqueado" — decidir cedo
  // demais fazia fechar o navegador e trocar de modo sem a página nem ter
  // terminado de carregar (visto ao vivo: parecia "fechar" mas era só impaciência).
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(2000);
  const blocked = await isPortalBlocked(page);
  return !blocked;
}

async function launchSession() {
  const preferred = config.windowMode || 'headless';
  const modes = resolveModeChain(preferred);
  let lastError;

  for (const mode of modes) {
    let session;
    try {
      logger.info(`Abrindo Chrome em modo "${mode}"...`);
      session = await createSession(mode);
      const ok = await probePortalAccess(session.page);
      if (ok) {
        if (mode !== preferred) {
          logger.warn(`Modo "${preferred}" indisponível — fallback ativo: "${mode}".`);
        } else {
          logger.info(`Portal acessível em modo "${mode}".`);
        }
        return session;
      }

      logger.warn(`Modo "${mode}" bloqueado pelo WAF ("Acesso Negado" ou formulário ausente).`);
      await closeSession(session);
      session = null;
    } catch (err) {
      lastError = err;
      logger.warn(`Falha ao iniciar modo "${mode}": ${err.message}`);
      if (session) await closeSession(session);
    }
  }

  throw new Error(
    `Não foi possível abrir o portal em nenhum modo (${modes.join(' → ')}).` +
      (lastError ? ` Último erro: ${lastError.message}` : '')
  );
}

async function closeSession({ browser }) {
  await browser.close().catch(() => {});
}

module.exports = { launchSession, closeSession };
