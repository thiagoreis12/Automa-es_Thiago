const frameUtils = require('../core/frameUtils');
const selectors = require('../selectors/login.selectors');
const logger = require('../utils/logger');

// Os itens do menu (ícone hambúrguer, "Portal Prestador", "Consultas e Relatórios") são
// toggles: clicar de novo em algo que já está expandido de uma navegação anterior RECOLHE em
// vez de expandir. Por isso, em vez de sempre clicar, verificamos se o alvo desejado já está
// visível e só clicamos no toggle quando necessário — corrigindo o estado se clicarmos errado.
async function ensureVisible(sisAmilPage, toggleSelector, targetSelector, maxToggles = 2) {
  for (let i = 0; i < maxToggles; i++) {
    const frame = await frameUtils.findFrameWithSelector(sisAmilPage, targetSelector, 2000).catch(() => null);
    const visible = frame ? await frame.locator(targetSelector).first().isVisible().catch(() => false) : false;
    if (visible) return true;

    await frameUtils.clickInAnyFrame(sisAmilPage, toggleSelector);
    await sisAmilPage.waitForTimeout(600);
  }
  return false;
}

// Deixa o link do relatório (reportLinkSelector) visível e clicável, independentemente do
// estado atual do menu (o próprio módulo do relatório é quem clica nesse link).
async function openReport(sisAmilPage, reportLinkSelector) {
  logger.info('Abrindo menu do SisAmil...');
  await ensureVisible(sisAmilPage, selectors.menuIcon, selectors.portalPrestadorLink);

  logger.info('Expandindo Portal Prestador...');
  await ensureVisible(sisAmilPage, selectors.portalPrestadorLink, selectors.consultasRelatoriosLink);

  logger.info('Expandindo Consultas e Relatórios...');
  await ensureVisible(sisAmilPage, selectors.consultasRelatoriosLink, reportLinkSelector, 4);
  await sisAmilPage.waitForTimeout(800);

  // O link costuma existir no DOM antes de ficar visível no submenu — clique programático.
  const frame = await frameUtils.findFrameWithSelector(sisAmilPage, reportLinkSelector, 20000);
  await frame.locator(reportLinkSelector).first().evaluate((el) => {
    const href = el.getAttribute('href') || '';
    if (/SelecionarMenu/i.test(href)) {
      // eslint-disable-next-line no-eval
      eval(href.replace(/^javascript:/i, ''));
      return;
    }
    el.click();
  });
  await sisAmilPage.waitForTimeout(2000);
}

module.exports = { openReport };
