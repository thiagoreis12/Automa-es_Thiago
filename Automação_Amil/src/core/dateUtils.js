// Aceita tanto "MM/AAAA" (Conta Médica) quanto "DD/MM/AAAA" (Pagamento).
function parseMonthYear(str) {
  const parts = str.split('/').map(Number);
  if (parts.length === 3) {
    const [, month, year] = parts;
    return new Date(year, month - 1, 1);
  }
  const [month, year] = parts;
  return new Date(year, month - 1, 1);
}

function isWithinConfiguredRange(dateStr, dateRangeConfig) {
  if (!dateRangeConfig || dateRangeConfig.mode !== 'range') return true;

  const date = parseMonthYear(dateStr);

  if (dateRangeConfig.startMonthYear) {
    const start = parseMonthYear(dateRangeConfig.startMonthYear);
    if (date < start) return false;
  }

  if (dateRangeConfig.endMonthYear) {
    const end = parseMonthYear(dateRangeConfig.endMonthYear);
    if (date > end) return false;
  }

  return true;
}

function formatMonthYear(date) {
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

function listYearsInRange(dateRangeConfig) {
  if (!dateRangeConfig || dateRangeConfig.mode !== 'range') return [];
  if (!dateRangeConfig.startMonthYear || !dateRangeConfig.endMonthYear) return [];

  const startYear = parseMonthYear(dateRangeConfig.startMonthYear).getFullYear();
  const endYear = parseMonthYear(dateRangeConfig.endMonthYear).getFullYear();
  const years = [];
  for (let year = startYear; year <= endYear; year += 1) {
    years.push(year);
  }
  return years;
}

function clipRangeToYear(dateRangeConfig, year) {
  const start = parseMonthYear(dateRangeConfig.startMonthYear);
  const end = parseMonthYear(dateRangeConfig.endMonthYear);
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 1);

  const clipStart = start > yearStart ? start : yearStart;
  const clipEnd = end < yearEnd ? end : yearEnd;
  if (clipStart > clipEnd) return null;

  return {
    mode: 'range',
    startMonthYear: formatMonthYear(clipStart),
    endMonthYear: formatMonthYear(clipEnd),
  };
}

function listMonthsInRange(dateRangeConfig) {
  if (!dateRangeConfig || dateRangeConfig.mode !== 'range') return [];
  if (!dateRangeConfig.startMonthYear || !dateRangeConfig.endMonthYear) return [];

  const start = parseMonthYear(dateRangeConfig.startMonthYear);
  const end = parseMonthYear(dateRangeConfig.endMonthYear);
  const months = [];
  let cur = new Date(start);

  while (cur <= end) {
    months.push(formatMonthYear(cur));
    cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
  }
  return months;
}

function rangeForMonth(monthYear) {
  return {
    mode: 'range',
    startMonthYear: monthYear,
    endMonthYear: monthYear,
  };
}

module.exports = {
  parseMonthYear,
  formatMonthYear,
  isWithinConfiguredRange,
  listYearsInRange,
  clipRangeToYear,
  listMonthsInRange,
  rangeForMonth,
};
