/**
 * Captura requisições/respostas ao clicar em "Gerar Arquivo .XML" no SisAmil.
 * Uso: node src/scripts/probeXmlDownload.js [clinica]
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const config = require('../../config/config');
const browserSession = require('../core/browserSession');
const { login } = require('../auth/login');
const menu = require('../navigation/menu');
const frameUtils = require('../core/frameUtils');
const selectors = require('../selectors/contaMedica.selectors');
const logger = require('../utils/logger');

const clinicsFile = process.env.CLINICS_FILE || 'clinics.santa-casa-cruzeiro.local.json';
const clinics = require(path.join(__dirname, '../../config', clinicsFile));
const clinicArg = process.argv[2];
const clinic = clinicArg
  ? clinics.find((c) => c.name.toLowerCase().includes(clinicArg.toLowerCase())) || clinics[0]
  : clinics[0];

config.configureForClinic(clinic);

function summarizeResponse(resp) {
  const headers = resp.headers();
  return {
    url: resp.url(),
    status: resp.status(),
    contentType: headers['content-type'] || '',
    contentDisposition: headers['content-disposition'] || '',
    contentLength: headers['content-length'] || '',
  };
}

async function main() {
  let session;
  const captured = { requests: [], responses: [] };

  try {
    session = await browserSession.launchSession();
    const sisAmilPage = await login(session.context, session.page);

    await menu.openReport(sisAmilPage, selectors.menuItemLink);
    const frame = await frameUtils.findFrameWithSelector(sisAmilPage, selectors.operadoraPrincipalSelect);

    const monthLinks = await frameUtils.extractLinksFromFrame(frame, selectors.monthLinkPattern);
    if (!monthLinks.length) throw new Error('Nenhum link de mes encontrado');

    const monthLink = monthLinks[0];
    logger.info(`Mes de teste: ${monthLink.text} -> ${monthLink.absoluteUrl}`);
    await frameUtils.gotoWithRetry(frame, monthLink.absoluteUrl);

    const loteLinks = await frameUtils.extractLinksFromFrame(frame, selectors.loteLink);
    if (!loteLinks.length) throw new Error('Nenhum lote encontrado');

    const lote = loteLinks[0];
    const loteId = new URL(lote.absoluteUrl).searchParams.get('num_grd') || lote.text;
    logger.info(`Lote de teste: ${loteId} -> ${lote.absoluteUrl}`);

    await frameUtils.gotoWithRetry(frame, lote.absoluteUrl);
    await frameUtils.findFrameWithSelector(sisAmilPage, selectors.gerarXmlIcon, 45000);
    await sisAmilPage.waitForTimeout(800);

    const iconMeta = await frameUtils.findFrameWithSelector(sisAmilPage, selectors.gerarXmlIcon).then(async (f) =>
      f.locator(selectors.gerarXmlIcon).first().evaluate((img) => {
        const parent = img.closest('a') || img.parentElement;
        return {
          imgSrc: img.getAttribute('src'),
          imgOnclick: img.getAttribute('onclick'),
          parentTag: parent?.tagName,
          parentHref: parent?.getAttribute?.('href'),
          parentOnclick: parent?.getAttribute?.('onclick'),
          outer: (parent || img).outerHTML.slice(0, 500),
        };
      })
    );
    logger.info(`Icon meta: ${JSON.stringify(iconMeta)}`);

    captured.requests.length = 0;
    captured.responses.length = 0;

    const logAll = (source, reqOrResp, kind) => {
      const url = reqOrResp.url();
      if (!/\.(png|gif|css|js)(\?|$)/i.test(url)) {
        if (kind === 'request') {
          captured.requests.push({ source, method: reqOrResp.method(), url, postData: reqOrResp.postData() });
        } else {
          captured.responses.push({ source, ...summarizeResponse(reqOrResp) });
        }
      }
    };

    const onReq = (source) => (req) => logAll(source, req, 'request');
    const onResp = (source) => (resp) => logAll(source, resp, 'response');

    sisAmilPage.on('request', onReq('main'));
    sisAmilPage.on('response', onResp('main'));

    logger.info('Clicando no icone Gerar XML...');
    const popupPromise = session.context.waitForEvent('page', { timeout: 20000 }).catch(() => null);
    const downloadPromise = sisAmilPage.waitForEvent('download', { timeout: 20000 }).catch(() => null);

    await frameUtils.clickInAnyFrame(sisAmilPage, selectors.gerarXmlIcon, { timeout: 45000 });

    const popup = await popupPromise;
    let popupUrl = null;
    let popupBodyPreview = '';

    if (popup) {
      popup.on('request', onReq('popup'));
      popup.on('response', onResp('popup'));
      await popup.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
      await popup.waitForTimeout(2500).catch(() => {});
      popupUrl = popup.url();
      logger.info(`Popup URL: ${popupUrl}`);
      try {
        popupBodyPreview = (await popup.content()).slice(0, 200);
      } catch {
        popupBodyPreview = '';
      }
    }

    const download = await downloadPromise;
    if (download) {
      logger.info(`Download detectado: ${download.suggestedFilename()}`);
    }

    await sisAmilPage.waitForTimeout(1500).catch(() => {});

    const outDir = path.join(__dirname, '../../debug');
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, `probe_xml_${Date.now()}.json`);
    fs.writeFileSync(
      outFile,
      JSON.stringify(
        {
          clinic: clinic.name,
          loteId,
          loteUrl: lote.absoluteUrl,
          iconMeta,
          popupUrl,
          popupBodyPreview,
          downloadFilename: download ? download.suggestedFilename() : null,
          requests: captured.requests,
          responses: captured.responses,
        },
        null,
        2
      )
    );

    logger.info(`Probe salvo em ${outFile}`);
    logger.info(`Requests: ${captured.requests.length} | Responses: ${captured.responses.length}`);
    for (const r of captured.responses) {
      logger.info(`  RESP ${r.status} ${r.contentType} ${r.url}`);
      if (r.bodyPreview) logger.info(`    preview: ${r.bodyPreview.slice(0, 80)}`);
    }
  } finally {
    if (session) await browserSession.closeSession(session);
  }
}

main().catch((err) => {
  logger.error(err.message || String(err));
  process.exit(1);
});
