// Datas do portal Amil (Faturamento) usam formato DD/MM/AAAA e a consulta aceita no
// máximo 31 dias por vez — dividimos o período total em blocos de um mês corrido
// (sempre <= 31 dias) recortados nas pontas pelo período configurado.
function parseBR(str) {
  const [d, m, y] = str.split('/').map(Number);
  return new Date(y, m - 1, d);
}

function formatBR(date) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function listMonthChunks(dataInicialStr, dataFinalStr) {
  const inicio = parseBR(dataInicialStr);
  const fim = parseBR(dataFinalStr);
  const chunks = [];
  let cursor = new Date(inicio.getFullYear(), inicio.getMonth(), 1);

  while (cursor <= fim) {
    const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    const chunkStart = monthStart < inicio ? inicio : monthStart;
    const chunkEnd = monthEnd > fim ? fim : monthEnd;

    chunks.push({
      dataInicial: formatBR(chunkStart),
      dataFinal: formatBR(chunkEnd),
      label: `${String(cursor.getMonth() + 1).padStart(2, '0')}-${cursor.getFullYear()}`,
    });

    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }

  return chunks;
}

module.exports = { parseBR, formatBR, listMonthChunks };
