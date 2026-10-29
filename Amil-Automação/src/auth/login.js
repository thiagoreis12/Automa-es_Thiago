const config = require('../../config/config');
const logger = require('../utils/logger');
const selectors = require('../selectors/login.selectors');

async function dismissCookieBanner(page) {
  try {
    const button = page.locator(selectors.cookieAcceptButton);
    await button.waitFor({ state: 'visible', timeout: 8000 });
    // Espera a página assentar antes de clicar — clicar rápido demais no "Aceitar
    // todos" parece disparar detecção anti-bot do portal (a aba fecha sozinha).
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(2000);
    await button.click();
    logger.info('Banner de cookies aceito.');
  } catch {
    logger.info('Banner de cookies não apareceu (ok).');
  }
}

async function dismissWalkthrough(page) {
  try {
    const button = page.locator(selectors.walkthroughFinishButton).first();
    await button.waitFor({ state: 'visible', timeout: 8000 });
    await button.click();
    logger.info('Tour de apresentação fechado.');
  } catch {
    logger.info('Tour de apresentação não apareceu (ok).');
  }
}

// O site às vezes abre uma aba "isca" que ele mesmo fecha logo depois (comportamento
// anti-bot) — se isso acontecer bem na hora do clique em aceitar cookies, a `page`
// que estávamos usando morre e qualquer ação seguinte falha sem motivo aparente.
// Se a página atual fechou, pega a aba mais recente ainda aberta no mesmo contexto.
async function garantirPaginaAberta(context, page) {
  if (!page.isClosed()) return page;
  logger.warn('Aba atual fechou sozinha (provável aba isca do portal) — trocando para a aba restante...');
  const paginas = context.pages().filter((p) => !p.isClosed());
  if (paginas.length === 0) {
    throw new Error('Todas as abas do navegador fecharam — não há página para continuar o login.');
  }
  return paginas[paginas.length - 1];
}

async function aceitarComunicadoSeNecessario(page) {
  const aceitoBtn = page.getByRole('button', { name: /^Aceito$/i });
  const precisaAceitar =
    /comunicados|institucional/i.test(page.url()) ||
    (await aceitoBtn.isVisible({ timeout: 3000 }).catch(() => false));

  if (!precisaAceitar) return;

  logger.info('Comunicado institucional detectado — aceitando...');
  try {
    const checkbox = page.locator('input[type="checkbox"]').first();
    if (await checkbox.isVisible({ timeout: 5000 }).catch(() => false)) {
      await checkbox.check().catch(() => checkbox.click({ force: true }));
      await page.waitForTimeout(1000);
    }
    if (await aceitoBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await aceitoBtn.click();
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(1500);
      logger.info('Comunicado aceito.');
      return;
    }
  } catch (err) {
    logger.warn(`Nao foi possivel aceitar comunicado: ${err.message}`);
  }

  if (!page.url().includes('/home')) {
    logger.info('Navegando para /home...');
    await page.goto(config.urls.home, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
  }
}

async function garantirHomeComSisAmil(context, page) {
  if (!page.url().includes('/home')) {
    await page.goto(config.urls.home, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
  }

  // Mesma cautela do banner de cookies: espera a página assentar antes de clicar
  // nos popups genéricos (Continuar/Fechar/OK/Entendi) — clicar rápido demais
  // parece disparar a detecção anti-bot do portal (a aba fecha sozinha).
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(2000);
  page = await garantirPaginaAberta(context, page);

  await page.evaluate(() => {
    for (const el of document.querySelectorAll('button, a')) {
      const t = (el.textContent || '').trim();
      if (/^(continuar|fechar|ok|entendi|ir para (a )?home)$/i.test(t)) {
        try {
          el.click();
        } catch {
          /* ignore */
        }
      }
    }
  });
  await page.waitForTimeout(800);
  page = await garantirPaginaAberta(context, page);

  // isVisible() não espera: a home Angular renderiza o botão alguns segundos depois.
  const sisButton = () => page.locator(selectors.acessarSisAmilButton).first();
  let hasSis = await sisButton()
    .waitFor({ state: 'visible', timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  if (!hasSis) {
    await page.goto(config.urls.home, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('load').catch(() => {});
    hasSis = await sisButton()
      .waitFor({ state: 'visible', timeout: 20000 })
      .then(() => true)
      .catch(() => false);
  }

  if (!hasSis) {
    try {
      const path = require('path');
      const fs = require('fs');
      const pastaDebug = path.join(__dirname, '..', '..', 'debug');
      if (!fs.existsSync(pastaDebug)) fs.mkdirSync(pastaDebug, { recursive: true });
      const marca = Date.now();
      await page.screenshot({ path: path.join(pastaDebug, `sem_sisamil_${marca}.png`), fullPage: true }).catch(() => {});
      const texto = await page.locator('body').innerText().catch(() => '');
      fs.writeFileSync(path.join(pastaDebug, `sem_sisamil_${marca}.json`), JSON.stringify({ url: page.url(), texto: texto.slice(0, 2000) }, null, 2));
      logger.warn(`Debug salvo em debug/sem_sisamil_${marca}.png/.json`);
    } catch (_) {
      /* ignore */
    }
    throw new Error('Botão Acessar SisAmil não encontrado após login');
  }
}

async function waitForSisAmilReady(sisAmilPage) {
  // A aba do SisAmil carrega a barra (#divBarraControles / #mostraMenu) antes do conteúdo.
  const ready = sisAmilPage.locator(
    `${selectors.sisAmilBarraControles}, ${selectors.menuIcon}`
  ).first();

  await ready.waitFor({ state: 'attached', timeout: 45000 }).catch(() => {});
  await sisAmilPage.waitForLoadState('domcontentloaded').catch(() => {});

  if (/BLOQUEIO/i.test(sisAmilPage.url())) {
    logger.warn('SisAmil URL com #BLOQUEIO — aguardando conteudo...');
    await sisAmilPage.waitForTimeout(4000);
  }

  const menuVisible = await sisAmilPage
    .locator(selectors.menuIcon)
    .first()
    .isVisible({ timeout: 10000 })
    .catch(() => false);

  if (!menuVisible) {
    logger.warn('Ícone do menu SisAmil ainda não visível — seguindo mesmo assim.');
  }
}

async function login(context, page) {
  if (!config.auth.username || !config.auth.password) {
    throw new Error('AMIL_USERNAME/AMIL_PASSWORD não configurados no .env');
  }

  // browserSession já pode ter aberto a URL no probe; reforçamos o destino.
  if (!/\/login/i.test(page.url())) {
    logger.info('Acessando página de login da AMil...');
    await page.goto(config.auth.url, { waitUntil: 'domcontentloaded' });
  } else {
    logger.info('Página de login já carregada (probe).');
  }

  await page.locator(selectors.usernameInput).first().waitFor({ state: 'visible', timeout: 20000 });

  await dismissCookieBanner(page);
  page = await garantirPaginaAberta(context, page);

  const aindaTemLogin = await page
    .locator(selectors.usernameInput)
    .first()
    .isVisible({ timeout: 5000 })
    .catch(() => false);
  if (!aindaTemLogin) {
    logger.warn('Formulário de login sumiu após trocar de aba — recarregando...');
    await page.goto(config.auth.url, { waitUntil: 'domcontentloaded' });
    await page.locator(selectors.usernameInput).first().waitFor({ state: 'visible', timeout: 20000 });
  }

  // O tour cobre a página de login (inclusive o botão Entrar) e precisa ser fechado
  // ANTES de preencher/enviar o formulário.
  await dismissWalkthrough(page);
  page = await garantirPaginaAberta(context, page);

  logger.info('Preenchendo usuário e senha...');
  const userInput = page.locator(selectors.usernameInput).first();
  const passInput = page.locator(selectors.passwordInput).first();
  await userInput.click({ force: true });
  await userInput.fill(config.auth.username);
  await passInput.click({ force: true });
  await passInput.fill(config.auth.password);

  // Tooltip sobre o botão Entrar enquanto o campo usuário tem foco.
  await page.keyboard.press('Escape').catch(() => {});
  await passInput.blur().catch(() => {});
  await page.locator(selectors.submitButton).first().click({ force: true });

  // 'networkidle' é uma armadilha nesse portal Angular: a rede nunca fica realmente
  // parada (telemetria/polling contínuo), então essa espera trava até o timeout
  // máximo em vez de detectar que o login já foi enviado. Espera algo concreto: a
  // URL sair de /login (mesmo problema já documentado no Amil_Faturamentos).
  await page.waitForURL((url) => !/\/login/i.test(url.pathname || url.toString()), { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);

  await dismissWalkthrough(page);
  await aceitarComunicadoSeNecessario(page);
  await garantirHomeComSisAmil(context, page);

  logger.info('Abrindo SisAmil em nova aba...');
  await page.waitForTimeout(2000);
  const popupPromise = context.waitForEvent('page', { timeout: 45000 }).catch(() => null);
  await page.locator(selectors.acessarSisAmilButton).first().click({ force: true });

  let sisAmilPage = await popupPromise;
  if (!sisAmilPage) {
    await page.waitForTimeout(2500);
    const pages = context.pages();
    sisAmilPage =
      pages.find((p) => p !== page && /sisamil|token\.asp|ace\//i.test(p.url())) ||
      pages.find((p) => p !== page) ||
      page;
  }

  await waitForSisAmilReady(sisAmilPage);

  logger.success('Login concluído e SisAmil aberto.');
  return sisAmilPage;
}

module.exports = { login };
