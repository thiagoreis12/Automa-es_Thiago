const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const logger = require('./utils/logger');
const { runWithMonthlyRelogin } = require('./core/monthlySession');

const dateUtils = require('./core/dateUtils');

/** Fim do período padrão Pronto Baby: mês/ano atual (julho → hoje). */
function currentMonthYearBR() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${mm}/${yyyy}`;
}

function applyDefaultDateRange(clinic) {
  if (!clinic.dateRange || clinic.dateRange.mode !== 'range') return clinic;
  const endEnv = (process.env.PRONTO_BABY_END || '').trim();
  const end = endEnv || currentMonthYearBR();
  const start = clinic.dateRange.startMonthYear || '07/2026';
  return {
    ...clinic,
    dateRange: { mode: 'range', startMonthYear: start, endMonthYear: end },
  };
}

const clinicsEnv = process.env.CLINICS_FILE || 'clinics.pronto-baby.local.json';
const CLINICS_FILE = path.isAbsolute(clinicsEnv)
  ? clinicsEnv
  : path.join(__dirname, '..', 'config', clinicsEnv);

function parseExtraArgs() {
  const extras = process.argv.slice(3).map((a) => (a || '').trim());
  let reportType = '';
  let monthOnly = null;

  for (const arg of extras) {
    if (/^\d{2}\/\d{4}$/.test(arg)) {
      monthOnly = arg;
    } else if (arg === 'pagamento' || arg === 'conta') {
      reportType = arg;
    }
  }

  return { reportType, monthOnly };
}

async function runClinic(clinic, reportType, monthOnly) {
  config.configureForClinic(applyDefaultDateRange(clinic));

  if (monthOnly) {
    config.dateRange = dateUtils.rangeForMonth(monthOnly);
    logger.info(`Modo: somente mes ${monthOnly}`);
  }

  if (reportType === 'pagamento') {
    config.reports.contaMedica = false;
    config.reports.pagamento = true;
    logger.info('Modo: somente Demonstrativo de Pagamento');
  } else if (reportType === 'conta') {
    config.reports.contaMedica = true;
    config.reports.pagamento = false;
    logger.info('Modo: somente Demonstrativo de Conta');
  }

  logger.info(`========== ${clinic.name} ==========`);
  logger.info(`Conta: ${config.paths.contaMedicaDir}`);
  logger.info(`Pagamento: ${config.paths.pagamentoDir}`);
  logger.info(`Periodo: ${config.dateRange.startMonthYear} a ${config.dateRange.endMonthYear}`);
  if (config.forceRedownload) {
    logger.info('FORCE_REDOWNLOAD ativo: lotes/pagamentos serao baixados de novo (ignora state).');
  }

  await runWithMonthlyRelogin({ label: clinic.name });
}

async function main() {
  if (!fs.existsSync(CLINICS_FILE)) {
    throw new Error(`Arquivo de clinicas nao encontrado: ${CLINICS_FILE}`);
  }

  const allClinics = JSON.parse(fs.readFileSync(CLINICS_FILE, 'utf-8'));
  // Aceita vários filtros separados por vírgula: "Barra,CPL,C24H,Home"
  const filter = (process.argv[2] || '').trim().toLowerCase();
  const filters = filter.split(',').map((f) => f.trim()).filter(Boolean);
  const { reportType, monthOnly } = parseExtraArgs();
  const clinics = filters.length
    ? allClinics.filter((c) =>
        filters.some(
          (f) =>
            c.name.toLowerCase().includes(f) ||
            (c.unitFolder || '').toLowerCase().includes(f) ||
            c.folderName.toLowerCase().includes(f)
        )
      )
    : allClinics;

  if (clinics.length === 0) {
    throw new Error(`Clinica nao encontrada para filtro: "${process.argv[2]}"`);
  }

  const grupoLabel = path.basename(CLINICS_FILE).replace(/^clinics\.|\.local\.json$/g, '') || 'clinicas';
  logger.info(
    filter
      ? `${grupoLabel}: retomando ${clinics.length} clinica(s) [${clinics.map((c) => c.name).join(', ')}]`
      : `${grupoLabel}: ${clinics.length} clinica(s)`
  );

  for (let i = 0; i < clinics.length; i += 1) {
    const clinic = clinics[i];
    logger.info(`Clinica ${i + 1}/${clinics.length}: ${clinic.name}`);
    try {
      await runClinic(clinic, reportType, monthOnly);
    } catch (err) {
      logger.error(`[${clinic.name}] Falhou: ${err.stack || err.message}`);
    }
    if (i < clinics.length - 1) {
      logger.info('Pausa entre clinicas (30s)...');
      await new Promise((r) => setTimeout(r, 30000));
    }
  }

  logger.success(`${grupoLabel}: execucao de todas as clinicas finalizada.`);
}

main().catch((err) => {
  logger.error(`Erro fatal: ${err.stack || err.message}`);
  process.exit(1);
});
