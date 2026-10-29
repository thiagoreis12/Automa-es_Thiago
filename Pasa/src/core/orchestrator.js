const config = require('../../config/config');
const logger = require('../utils/logger');
const browserSession = require('./browserSession');
const login = require('../auth/login');
const select2 = require('./select2');
const selectors = require('../selectors/demonstrativos.selectors');
const pagamento = require('../reports/pagamento');
const analiseConta = require('../reports/analiseConta');

/**
 * Perfil Prestador: o nome vem logo antes de "Perfil: ...".
 * Perfil Secretária/o: o cabeçalho mostra "Prestador:" seguido do nome, e antes de "Perfil:" fica o usuário.
 */
async function nomePrestador(page) {
  const linhas = ((await page.locator('body').innerText().catch(() => '')) || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const rotulo = linhas.findIndex((l) => /^Prestador:$/i.test(l));
  if (rotulo >= 0 && linhas[rotulo + 1]) return linhas[rotulo + 1];
  const i = linhas.findIndex((l) => /^Perfil:/i.test(l));
  return i > 0 ? linhas[i - 1] : '';
}

async function listarConta(page) {
  logger.info(`Prestador: ${(await nomePrestador(page)) || '(não identificado)'}`);

  await page.goto(config.urls.pagamento, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const operadoras = await select2.listOperadoras(page, selectors);
  logger.info(`Operadoras no dropdown: ${operadoras.map((o) => o.text).join(' | ') || '(nenhuma)'}`);
}

async function runAutomacao({ listar = false } = {}) {
  const session = await browserSession.launchSession();

  try {
    await login.login(session.page);
    await session.page.waitForTimeout(1500);
    logger.info(`Prestador logado: ${(await nomePrestador(session.page)) || '(não identificado)'}`);
    if (listar) {
      await listarConta(session.page);
      return;
    }
    const { protocolosPorOperadora, falhas } = await pagamento.run(session.page, session.context);
    falhas.push(...(await analiseConta.run(session.page, session.context, protocolosPorOperadora)));
    if (falhas.length) {
      throw new Error(`${falhas.length} download(s) não concluído(s): ${falhas.join('; ')}`);
    }
  } finally {
    await browserSession.closeSession(session);
  }
}

module.exports = { runAutomacao };
