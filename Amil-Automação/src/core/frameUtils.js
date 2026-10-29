const config = require('../../config/config');

// O SisAmil é um sistema ASP legado que carrega o conteúdo dentro de frames internos.
// Estas funções procuram o elemento em todos os frames da página em vez de assumir um frame fixo.

async function findFrameWithSelector(page, selector, timeout = config.timeouts.action) {
  const deadline = Date.now() + timeout;
  let lastError;

  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      try {
        const count = await frame.locator(selector).count();
        if (count > 0) return frame;
      } catch (err) {
        lastError = err;
      }
    }
    await page.waitForTimeout(200);
  }

  throw new Error(
    `Elemento "${selector}" não encontrado em nenhum frame após ${timeout}ms.` +
      (lastError ? ` Último erro: ${lastError.message}` : '')
  );
}

async function clickInAnyFrame(page, selector, options = {}) {
  const frame = await findFrameWithSelector(page, selector, options.timeout);
  const locator = frame.locator(selector).first();
  try {
    await locator.click({ timeout: 8000, ...options });
  } catch {
    await locator.click({ force: true, ...options });
  }
  return frame;
}

async function readSelectOptions(frame, selector) {
  // Usa .locator('option') a partir do select (não concatena " option" no CSS),
  // senão seletores com vírgula (união) quebram e o <select> inteiro entra na lista.
  return frame
    .locator(selector)
    .first()
    .locator('option')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({ value: node.value, text: (node.textContent || '').trim() }))
    );
}

async function extractLinksFromFrame(frame, selector, attempts = 3) {
  let rawLinks;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      rawLinks = await frame.locator(selector).evaluateAll((nodes) =>
        nodes
          .map((node) => ({ href: node.getAttribute('href'), text: node.textContent.trim() }))
          .filter((link) => link.href && !link.href.startsWith('javascript:'))
      );
      break;
    } catch (err) {
      // Frame ainda recarregando depois de um clique/select do SisAmil.
      if (i === attempts || !/context was destroyed|navigation/i.test(err.message)) throw err;
      await frame.page().waitForTimeout(1500);
      await frame.waitForLoadState('domcontentloaded').catch(() => {});
    }
  }

  const base = frame.url();
  return rawLinks.map((link) => ({ ...link, absoluteUrl: new URL(link.href, base).toString() }));
}

async function extractLinks(page, selector, timeout) {
  const frame = await findFrameWithSelector(page, selector, timeout).catch(() => null);
  if (!frame) return [];
  return extractLinksFromFrame(frame, selector);
}

// O SisAmil às vezes dispara uma navegação própria (ex: refresh de sessão) que colide com a
// nossa e derruba a chamada com "Navigation ... interrupted by another navigation". Rara, mas
// vale uma segunda tentativa em vez de abortar a automação inteira.
async function gotoWithRetry(frame, url, attempts = 2) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await frame.goto(url);
      return;
    } catch (err) {
      if (i === attempts) throw err;
      await frame.page().waitForTimeout(1000);
    }
  }
}

module.exports = {
  findFrameWithSelector,
  clickInAnyFrame,
  readSelectOptions,
  extractLinksFromFrame,
  extractLinks,
  gotoWithRetry,
};
