function parseMonthYear(str) {
  const m = /^(\d{2})\/(\d{4})$/.exec(String(str ?? '').trim());
  const month = m ? Number(m[1]) : 0;
  if (!m || month < 1 || month > 12) {
    throw new Error(`Competência inválida "${str}" — use MM/AAAA com mês de 01 a 12.`);
  }
  return new Date(Number(m[2]), month - 1, 1);
}

function formatMonthYear(date) {
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

// Gera a lista de competências 'MM/AAAA' entre startMonthYear e endMonthYear (inclusive).
// Se nenhum dos dois estiver configurado, baixa só o mês atual.
function listMonthsInRange({ startMonthYear, endMonthYear }) {
  const end = endMonthYear ? parseMonthYear(endMonthYear) : new Date();
  const start = startMonthYear ? parseMonthYear(startMonthYear) : end;
  if (start > end) {
    throw new Error(`Período invertido: ${formatMonthYear(start)} é depois de ${formatMonthYear(end)}.`);
  }

  const months = [];
  let cur = new Date(start.getFullYear(), start.getMonth(), 1);

  while (cur <= end) {
    months.push(formatMonthYear(cur));
    cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
  }
  return months;
}

module.exports = { parseMonthYear, formatMonthYear, listMonthsInRange };
