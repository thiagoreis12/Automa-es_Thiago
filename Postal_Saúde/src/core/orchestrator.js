const browserSession = require('./browserSession');
const login = require('../auth/login');
const pagamento = require('../reports/pagamento');
const analiseConta = require('../reports/analiseConta');

async function runAutomacao() {
  const session = await browserSession.launchSession();

  try {
    await login.login(session.page);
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
