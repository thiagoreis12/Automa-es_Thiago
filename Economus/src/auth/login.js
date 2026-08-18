const config = require('../../config/config');
const logger = require('../utils/logger');
const selectors = require('../selectors/login.selectors');

async function login(page) {
  if (!config.auth.email || !config.auth.senha) {
    throw new Error('PORTAL_EMAIL/PORTAL_SENHA não configurados no .env');
  }

  logger.info('Acessando Portal Conecta Saúde...');
  await page.goto(config.auth.url, { waitUntil: 'domcontentloaded' });

  await page.locator(selectors.emailInput).waitFor({ state: 'visible', timeout: 20000 });
  await page.locator(selectors.emailInput).fill(config.auth.email);
  await page.locator(selectors.senhaInput).fill(config.auth.senha);
  await page.locator(selectors.submitButton).click();

  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(2000);

  if (!/Dashboard/i.test(page.url())) {
    throw new Error(`Login parece ter falhado - URL inesperada após envio: ${page.url()}`);
  }

  logger.success('Login realizado com sucesso.');
}

module.exports = { login };
