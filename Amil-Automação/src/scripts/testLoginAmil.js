/** Teste rapido de login Amil (nao baixa relatorios). */
require('dotenv').config();
const config = require('../../config/config');
const browserSession = require('../core/browserSession');
const { login } = require('../auth/login');

const CLINICS = require('../../config/clinics.santa-casa-cruzeiro.local.json');
config.configureForClinic(CLINICS[0]);

(async () => {
  let session;
  try {
    session = await browserSession.launchSession();
    await login(session.context, session.page);
    console.log('\n=== LOGIN AMIL OK ===\n');
  } catch (err) {
    console.error('\n=== LOGIN AMIL FALHOU ===');
    console.error(err.message || err);
    process.exitCode = 1;
  } finally {
    if (session) await browserSession.closeSession(session);
  }
})();
