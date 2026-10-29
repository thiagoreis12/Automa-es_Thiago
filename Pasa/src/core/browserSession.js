const { chromium } = require('playwright');
const config = require('../../config/config');

async function launchSession() {
  const headless = config.windowMode !== 'visible';

  const browser = await chromium.launch({
    headless,
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const context = await browser.newContext({
    acceptDownloads: true,
    locale: 'pt-BR',
    viewport: headless ? { width: 1440, height: 900 } : null,
  });

  context.setDefaultTimeout(config.timeouts.action);
  context.setDefaultNavigationTimeout(config.timeouts.navigation);

  const page = await context.newPage();
  return { browser, context, page };
}

async function closeSession({ browser }) {
  await browser.close().catch(() => {});
}

module.exports = { launchSession, closeSession };
