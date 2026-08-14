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

// O portal mostra o tour de apresentação várias vezes (login, home, tela de Faturamento,
// filtro de protocolo...). Cada tela chama esta função antes de interagir.
async function dismissWalkthrough(page) {
  try {
    const button = page.locator(selectors.walkthroughFinishButton).first();
    await button.waitFor({ state: 'visible', timeout: 6000 });
    await button.click();
    logger.info('Tour de apresentação fechado.');
    await page.waitForTimeout(400);
  } catch {
    // não apareceu, segue o jogo
  }
}

async function login(page) {
  if (!config.auth.username || !config.auth.password) {
    throw new Error('AMIL_USERNAME/AMIL_PASSWORD não configurados no .env');
  }

  if (!/\/login/i.test(page.url())) {
    logger.info('Acessando página de login da Amil...');
    await page.goto(config.auth.url, { waitUntil: 'domcontentloaded' });
  } else {
    logger.info('Página de login já carregada (probe).');
  }

  await page.locator(selectors.usernameInput).first().waitFor({ state: 'visible', timeout: 20000 });

  await dismissCookieBanner(page);
  await dismissWalkthrough(page);

  logger.info('Preenchendo usuário e senha...');
  const userInput = page.locator(selectors.usernameInput).first();
  const passInput = page.locator(selectors.passwordInput).first();
  await userInput.click({ force: true });
  await userInput.fill(config.auth.username);
  await passInput.click({ force: true });
  await passInput.fill(config.auth.password);

  await page.keyboard.press('Escape').catch(() => {});
  await passInput.blur().catch(() => {});
  await page.locator(selectors.submitButton).first().click({ force: true });

  // O portal tem chamadas de fundo (telemetria/polling) que nunca deixam a rede "idle" de
  // verdade — esperar 'networkidle' aqui trava ~90s até estourar o timeout. Em vez disso,
  // espera um sinal concreto de que o login terminou: saiu de /login OU o tour apareceu.
  await Promise.race([
    page.waitForURL((url) => !/\/login/i.test(url.href), { timeout: 20000 }).catch(() => {}),
    page.locator(selectors.walkthroughFinishButton).first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {}),
  ]);
  await dismissWalkthrough(page);

  logger.success('Login concluído.');
}

module.exports = { login, dismissWalkthrough };
