const { chromium } = require('playwright');
const config = require('../../config/config');

async function launchSession() {
  // headless:true (e até --headless=new) é bloqueado pelo WAF do site ("Acesso Negado"),
  // então usamos sempre o Chrome real instalado, em janela não-headless.
  const args = ['--disable-blink-features=AutomationControlled'];
  if (config.windowMode === 'minimized') {
    args.push('--start-minimized');
    // Fora da area visivel tambem: janela real (nao mexe no headless), so
    // nao aparece na frente do usuario. Mesma tecnica usada no Klini/Leve Saude.
    args.push('--window-position=-32000,-32000');
  }

  const browser = await chromium.launch({ headless: false, channel: 'chrome', args });
  const context = await browser.newContext({ acceptDownloads: true });
  context.setDefaultTimeout(config.timeouts.action);
  context.setDefaultNavigationTimeout(config.timeouts.navigation);
  const page = await context.newPage();
  return { browser, context, page };
}

async function closeSession({ browser }) {
  await browser.close().catch(() => {});
}

module.exports = { launchSession, closeSession };
