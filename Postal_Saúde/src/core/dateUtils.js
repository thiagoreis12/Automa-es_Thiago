function parseMonthYear(str) {
  const [month, year] = str.split('/').map(Number);
  return new Date(year, month - 1, 1);
}

function formatMonthYear(date) {
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

// Gera a lista de competências 'MM/AAAA' entre startMonthYear e endMonthYear (inclusive).
// Se nenhum dos dois estiver configurado, baixa só o mês atual.
function listMonthsInRange({ startMonthYear, endMonthYear }) {
  const end = endMonthYear ? parseMonthYear(endMonthYear) : new Date();
  const start = startMonthYear ? parseMonthYear(startMonthYear) : end;

  const months = [];
  let cur = new Date(start.getFullYear(), start.getMonth(), 1);

  while (cur <= end) {
    months.push(formatMonthYear(cur));
    cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
  }
  return months;
}

module.exports = { parseMonthYear, formatMonthYear, listMonthsInRange };
