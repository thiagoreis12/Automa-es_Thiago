const config = require('../../config/config');
const logger = require('../utils/logger');
const selectors = require('../selectors/login.selectors');

async function dismissCookieBanner(page) {
  try {
    const button = page.locator(selectors.cookieAcceptButton);
    await button.waitFor({ state: 'visible', timeout: 8000 });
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

async function garantirHomeComSisAmil(page) {
  if (!page.url().includes('/home')) {
    await page.goto(config.urls.home, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
  }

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

  let hasSis = await page.locator(selectors.acessarSisAmilButton).isVisible().catch(() => false);
  if (!hasSis) {
    await page.goto(config.urls.home, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    hasSis = await page.locator(selectors.acessarSisAmilButton).isVisible().catch(() => false);
  }

  if (!hasSis) {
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

  // O tour cobre a página de login (inclusive o botão Entrar) e precisa ser fechado
  // ANTES de preencher/enviar o formulário.
  await dismissWalkthrough(page);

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

  await page.waitForLoadState('networkidle').catch(() => {});

  await dismissWalkthrough(page);
  await aceitarComunicadoSeNecessario(page);
  await garantirHomeComSisAmil(page);

  logger.info('Abrindo SisAmil em nova aba...');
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
