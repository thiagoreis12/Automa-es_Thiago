require('dotenv').config();
const fs = require('fs');
const path = require('path');
const config = require('../../config/config');
const browserSession = require('../core/browserSession');
const { login } = require('../auth/login');

const cfgPath = path.join(__dirname, '../../config/clinics.pronto-baby.local.json');
const clinics = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

function unitOf(name) {
  if (/barra/i.test(name)) return 'Barra';
  if (/cpl/i.test(name)) return 'CPL';
  if (/iep/i.test(name)) return 'IEP';
  return 'PB';
}

(async () => {
  for (const clinic of clinics) {
    const unit = unitOf(clinic.name);
    let session;
    try {
      config.configureForClinic(clinic);
      session = await browserSession.launchSession();
      await login(session.context, session.page);
      console.log(`OK|${unit}|${clinic.username}`);
    } catch (e) {
      console.log(`FAIL|${unit}|${clinic.username}|${e.message || e}`);
    } finally {
      if (session) await browserSession.closeSession(session);
    }
  }
})();
