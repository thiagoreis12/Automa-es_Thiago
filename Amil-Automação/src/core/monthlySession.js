const config = require('../../config/config');
const logger = require('../utils/logger');
const browserSession = require('./browserSession');
const dateUtils = require('./dateUtils');
const { login } = require('../auth/login');
const menu = require('../navigation/menu');
const contaMedica = require('../reports/contaMedica');
const pagamento = require('../reports/pagamento');
const contaMedicaSelectors = require('../selectors/contaMedica.selectors');
const pagamentoSelectors = require('../selectors/pagamento.selectors');

async function runReports(session) {
  const { context, page } = session;
  const sisAmilPage = await login(context, page);

  // Falha na Conta Médica não pode impedir o Pagamento do mesmo mês.
  let contaError = null;
  if (config.reports.contaMedica) {
    try {
      await menu.openReport(sisAmilPage, contaMedicaSelectors.menuItemLink);
      await contaMedica.run(sisAmilPage, context);
    } catch (err) {
      contaError = err;
      logger.error(`[Conta Médica] Falhou, seguindo para Pagamento: ${err.message}`);
    }
  }

  if (config.reports.pagamento) {
    await menu.openReport(sisAmilPage, pagamentoSelectors.menuItemLink);
    await pagamento.run(sisAmilPage);
  }

  if (contaError) throw contaError;
}

async function runSingleSession(label) {
  let session;
  try {
    session = await browserSession.launchSession();
    await runReports(session);
    if (label) logger.success(`[${label}] Concluido.`);
  } finally {
    if (session) await browserSession.closeSession(session);
  }
}

async function runWithMonthlyRelogin({ label } = {}) {
  const fullRange = { ...config.dateRange };
  const months = dateUtils.listMonthsInRange(fullRange);
  const prefix = label ? `[${label}] ` : '';
  const pauseMs = config.pauseBetweenMonthsMs || 15000;

  if (months.length === 0 || fullRange.mode !== 'range') {
    logger.info(`${prefix}Periodo livre (all) — sessao unica.`);
    await runSingleSession(label);
    return;
  }

  if (months.length === 1) {
    logger.info(`${prefix}Um mes (${months[0]}) — sessao unica.`);
    await runSingleSession(label);
    return;
  }

  logger.info(`${prefix}${months.length} meses — relogin apos cada mes (pausa ${pauseMs / 1000}s).`);

  for (let i = 0; i < months.length; i += 1) {
    const month = months[i];
    config.dateRange = dateUtils.rangeForMonth(month);
    logger.info(`${prefix}Mes ${month} — login novo`);

    let session;
    try {
      session = await browserSession.launchSession();
      await runReports(session);
      logger.success(`${prefix}Mes ${month} concluido.`);
    } catch (err) {
      logger.error(`${prefix}Mes ${month} falhou: ${err.stack || err.message}`);
    } finally {
      if (session) await browserSession.closeSession(session);
    }

    if (i < months.length - 1) {
      logger.info(`${prefix}Sessao encerrada — proximo mes em ${pauseMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, pauseMs));
    }
  }

  config.dateRange = fullRange;
  if (label) logger.success(`[${label}] Todos os meses processados.`);
}

module.exports = { runWithMonthlyRelogin, runSingleSession, runReports };
