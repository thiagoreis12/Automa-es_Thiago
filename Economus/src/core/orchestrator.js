const browserSession = require('./browserSession');
const login = require('../auth/login');
const pagamento = require('../reports/pagamento');
const analiseConta = require('../reports/analiseConta');

async function runAutomacao() {
  const session = await browserSession.launchSession();

  try {
    await login.login(session.page);
    const protocolosPorOperadora = await pagamento.run(session.page, session.context);
    await analiseConta.run(session.page, session.context, protocolosPorOperadora);
  } finally {
    await browserSession.closeSession(session);
  }
}

module.exports = { runAutomacao };
