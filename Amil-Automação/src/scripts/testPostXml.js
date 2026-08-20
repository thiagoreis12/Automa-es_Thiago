/** Testa download XML via POST prs0300f + GET download.asp (sem clique). */
require('dotenv').config();
const path = require('path');
const config = require('../../config/config');
const browserSession = require('../core/browserSession');
const { login } = require('../auth/login');
const menu = require('../navigation/menu');
const frameUtils = require('../core/frameUtils');
const selectors = require('../selectors/contaMedica.selectors');
const { downloadXmlFromLote } = require('../core/xmlDownloadApi');
const logger = require('../utils/logger');

const clinics = require(path.join(__dirname, '../../config/clinics.santa-casa-cruzeiro.local.json'));
config.configureForClinic(clinics[0]);

(async () => {
  let session;
  try {
    session = await browserSession.launchSession();
    const sisAmilPage = await login(session.context, session.page);
    await menu.openReport(sisAmilPage, selectors.menuItemLink);
    const frame = await frameUtils.findFrameWithSelector(sisAmilPage, selectors.operadoraPrincipalSelect);
    const monthLinks = await frameUtils.extractLinksFromFrame(frame, selectors.monthLinkPattern);
    await frameUtils.gotoWithRetry(frame, monthLinks[0].absoluteUrl);
    const lote = (await frameUtils.extractLinksFromFrame(frame, selectors.loteLink))[0];
    logger.info(`Lote: ${lote.absoluteUrl}`);

    const dest = path.join(__dirname, '../../debug', `test_api_lote_${Date.now()}.xml`);
    await downloadXmlFromLote(session.context, lote.absoluteUrl, dest);
    logger.info(`OK: ${dest}`);
  } finally {
    if (session) await browserSession.closeSession(session);
  }
})().catch((e) => {
  logger.error(e.message || String(e));
  process.exit(1);
});
